import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserStatus } from '../../common/enums';
import { appError } from '../../common/errors';
import { AccessTokenPayload, AuthUser } from '../../common/types';
import { UsersService } from '../users/users.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly users: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  /**
   * Se consulta el usuario en cada petición para que un bloqueo o un cambio
   * de rol se apliquen de inmediato, sin esperar a que venza el token.
   */
  async validate(payload: AccessTokenPayload): Promise<AuthUser | false> {
    if (payload.type !== 'access') return false;
    const user = await this.users.findById(payload.sub);
    if (!user) return false;
    if (user.status === UserStatus.BLOCKED) {
      throw appError(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_BLOCKED',
        'Tu cuenta está bloqueada, comunícate con el gimnasio',
      );
    }
    return { id: user._id.toString(), email: user.email, role: user.role };
  }
}
