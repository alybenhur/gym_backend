import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'node:crypto';
import { UserStatus } from '../../common/enums';
import { appError } from '../../common/errors';
import { AccessTokenPayload, RefreshTokenPayload } from '../../common/types';
import { MembershipsService } from '../memberships/memberships.service';
import { toUserResponse } from '../users/dto/user-response.dto';
import { UserDocument } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import { AuthResponseDto, LoginDto, RegisterDto } from './dto/auth.dto';

/** Los refresh tokens son aleatorios y largos: basta con SHA-256 para guardarlos. */
const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessTtl: number;
  private readonly refreshTtl: number;

  constructor(
    private readonly users: UsersService,
    private readonly memberships: MembershipsService,
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    this.accessSecret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.refreshSecret = config.getOrThrow<string>('JWT_REFRESH_SECRET');
    this.accessTtl = config.getOrThrow<number>('JWT_ACCESS_TTL_SECONDS');
    this.refreshTtl = config.getOrThrow<number>('JWT_REFRESH_TTL_SECONDS');
  }

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const conflict = await this.users.findConflict(dto.email, dto.phone);
    if (conflict === 'EMAIL') {
      throw appError(
        HttpStatus.CONFLICT,
        'EMAIL_IN_USE',
        'El correo ya está registrado',
      );
    }
    if (conflict === 'PHONE') {
      throw appError(
        HttpStatus.CONFLICT,
        'PHONE_IN_USE',
        'El teléfono ya está registrado',
      );
    }
    const user = await this.users.create({
      email: dto.email,
      passwordHash: await argon2.hash(dto.password),
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
      termsAcceptedAt: new Date(),
      // Cada cliente nuevo arranca con la prueba gratis (TRIAL_DAYS días).
      membership: this.memberships.trialMembership(),
    });
    return this.startSession(user);
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const user = await this.users.findByEmail(dto.email, true);
    const valid =
      user && (await argon2.verify(user.passwordHash, dto.password));
    if (!user || !valid) {
      throw appError(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Correo o contraseña incorrectos',
      );
    }
    this.assertActive(user);
    return this.startSession(user);
  }

  /** Entrega tokens nuevos e invalida el refresh token usado (rotación). */
  async refresh(refreshToken: string): Promise<AuthResponseDto> {
    const payload = await this.verifyRefresh(refreshToken);
    const user = payload && (await this.users.findById(payload.sub));
    if (!payload || !user) throw this.invalidRefresh();
    this.assertActive(user);

    const tokens = await this.signTokens(user);
    const rotated = await this.users.rotateSession(
      payload.sub,
      hashToken(refreshToken),
      hashToken(tokens.refreshToken),
      this.refreshExpiry(),
    );
    if (!rotated) {
      // Token válido pero ya usado o cerrado: posible robo. Se cierran todas las sesiones.
      await this.users.clearSessions(payload.sub);
      throw appError(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_REUSED',
        'La sesión ya no es válida, inicia sesión de nuevo',
      );
    }
    return { ...tokens, user: toUserResponse(user) };
  }

  /** Cierra la sesión del dispositivo dueño de este refresh token. */
  async logout(refreshToken: string): Promise<void> {
    const payload = await this.verifyRefresh(refreshToken, true);
    if (payload) {
      await this.users.removeSession(payload.sub, hashToken(refreshToken));
    }
  }

  private async startSession(user: UserDocument): Promise<AuthResponseDto> {
    const tokens = await this.signTokens(user);
    await this.users.addSession(
      user._id.toString(),
      hashToken(tokens.refreshToken),
      this.refreshExpiry(),
    );
    return { ...tokens, user: toUserResponse(user) };
  }

  private async signTokens(user: UserDocument) {
    const sub = user._id.toString();
    const access: AccessTokenPayload = { sub, role: user.role, type: 'access' };
    const refresh: RefreshTokenPayload = {
      sub,
      type: 'refresh',
      jti: randomUUID(),
    };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(access, {
        secret: this.accessSecret,
        expiresIn: this.accessTtl,
      }),
      this.jwt.signAsync(refresh, {
        secret: this.refreshSecret,
        expiresIn: this.refreshTtl,
      }),
    ]);
    return { accessToken, refreshToken, expiresIn: this.accessTtl };
  }

  private async verifyRefresh(
    token: string,
    ignoreExpiration = false,
  ): Promise<RefreshTokenPayload | null> {
    try {
      const payload = await this.jwt.verifyAsync<RefreshTokenPayload>(token, {
        secret: this.refreshSecret,
        ignoreExpiration,
      });
      return payload.type === 'refresh' ? payload : null;
    } catch {
      return null;
    }
  }

  private refreshExpiry(): Date {
    return new Date(Date.now() + this.refreshTtl * 1000);
  }

  private assertActive(user: UserDocument): void {
    if (user.status === UserStatus.BLOCKED) {
      throw appError(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_BLOCKED',
        'Tu cuenta está bloqueada, comunícate con el gimnasio',
      );
    }
  }

  private invalidRefresh() {
    return appError(
      HttpStatus.UNAUTHORIZED,
      'INVALID_REFRESH_TOKEN',
      'La sesión expiró, inicia sesión de nuevo',
    );
  }
}
