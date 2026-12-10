import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  AccessPlanType,
  CheckInMethod,
  CheckInSource,
  UserStatus,
} from '../../common/enums';
import { appError, isDuplicateKeyError } from '../../common/errors';
import { TimeService } from '../../common/time.service';
import { AuthUser, CheckInTokenPayload } from '../../common/types';
import { MembershipsService } from '../memberships/memberships.service';
import { UserDocument } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import {
  CheckInItemDto,
  CheckInListDto,
  CheckInResultCode,
  CheckInResultDto,
  CheckInUserDto,
  QrTokenResponseDto,
} from './dto/check-in.dto';
import { CheckIn, CheckInDocument } from './schemas/check-in.schema';

const MESSAGES: Record<CheckInResultCode, string> = {
  [CheckInResultCode.ALLOWED]: 'Ingreso registrado',
  [CheckInResultCode.ALREADY_CHECKED_IN]: 'Ya registró su ingreso hoy',
  [CheckInResultCode.NO_ACCESS]: 'Sin plan activo ni entradas disponibles',
  [CheckInResultCode.ACCOUNT_BLOCKED]: 'Cuenta bloqueada',
};

const PLAN_TO_SOURCE: Record<AccessPlanType, CheckInSource> = {
  [AccessPlanType.TRIAL]: CheckInSource.TRIAL,
  [AccessPlanType.MONTHLY]: CheckInSource.MONTHLY,
  [AccessPlanType.DAY_PASS]: CheckInSource.DAY_PASS,
};

const toUser = (u: UserDocument): CheckInUserDto => ({
  id: u._id.toString(),
  firstName: u.firstName,
  lastName: u.lastName,
  phone: u.phone,
  avatarUrl: u.avatarUrl,
});

@Injectable()
export class CheckInsService {
  private readonly tokenSecret: string;
  private readonly tokenTtl: number;

  constructor(
    @InjectModel(CheckIn.name) private readonly checkIns: Model<CheckIn>,
    private readonly users: UsersService,
    private readonly memberships: MembershipsService,
    private readonly time: TimeService,
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    this.tokenSecret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.tokenTtl = config.getOrThrow<number>('CHECKIN_TOKEN_TTL_SECONDS');
  }

  /** Token corto que el cliente muestra como QR en recepción. */
  async createQrToken(user: AuthUser): Promise<QrTokenResponseDto> {
    const payload: CheckInTokenPayload = { sub: user.id, type: 'checkin' };
    const token = await this.jwt.signAsync(payload, {
      secret: this.tokenSecret,
      expiresIn: this.tokenTtl,
    });
    return { token, expiresIn: this.tokenTtl };
  }

  async scan(token: string, staff: AuthUser): Promise<CheckInResultDto> {
    let payload: CheckInTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<CheckInTokenPayload>(token, {
        secret: this.tokenSecret,
      });
    } catch {
      throw this.invalidQr();
    }
    if (payload.type !== 'checkin') throw this.invalidQr();
    return this.register(payload.sub, staff, CheckInMethod.QR);
  }

  manual(userId: string, staff: AuthUser): Promise<CheckInResultDto> {
    return this.register(userId, staff, CheckInMethod.MANUAL);
  }

  /**
   * Decide si la persona entra y, si es así, registra el ingreso del día:
   * 1. Si ya entró hoy, se permite sin cobrar de nuevo.
   * 2. Si tiene acceso por tiempo (prueba, mes o pase diario), se usa ese.
   * 3. Si no, se descuenta una entrada del paquete que vence primero.
   */
  private async register(
    userId: string,
    staff: AuthUser,
    method: CheckInMethod,
  ): Promise<CheckInResultDto> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'USER_NOT_FOUND',
        'Cliente no encontrado',
      );
    }
    const now = new Date();
    const date = this.time.dateKey(now);

    if (user.status === UserStatus.BLOCKED) {
      return this.result(user, CheckInResultCode.ACCOUNT_BLOCKED, now);
    }

    const existing = await this.checkIns
      .findOne({ userId: user._id, date })
      .exec();
    if (existing) {
      return this.result(
        user,
        CheckInResultCode.ALREADY_CHECKED_IN,
        now,
        existing,
      );
    }

    const base = {
      userId: user._id,
      date,
      checkedInAt: now,
      method,
      scannedBy: new Types.ObjectId(staff.id),
    };

    if (this.memberships.hasTimeAccess(user.membership, now)) {
      const plan = user.membership.currentPlanType ?? AccessPlanType.TRIAL;
      try {
        const created = await this.checkIns.create({
          ...base,
          source: PLAN_TO_SOURCE[plan],
        });
        return this.result(user, CheckInResultCode.ALLOWED, now, created);
      } catch (error) {
        return this.handleRace(error, user, date, now);
      }
    }

    const pack = await this.memberships.consumeEntry(userId, now);
    if (!pack) return this.result(user, CheckInResultCode.NO_ACCESS, now);
    try {
      const created = await this.checkIns.create({
        ...base,
        source: CheckInSource.ENTRY_PACK,
        entryPackId: pack._id,
      });
      await this.memberships.refreshEntriesAvailable(userId, now);
      return this.result(user, CheckInResultCode.ALLOWED, now, created);
    } catch (error) {
      // Otro escaneo simultáneo ya registró el día: se devuelve la entrada.
      if (isDuplicateKeyError(error))
        await this.memberships.refundEntry(pack._id);
      return this.handleRace(error, user, date, now);
    }
  }

  async listByDate(date?: string): Promise<CheckInListDto> {
    const day = date ?? this.time.dateKey();
    const rows = await this.checkIns
      .find({ date: day })
      .sort({ checkedInAt: -1 })
      .exec();
    const people = await this.users.findManyByIds(
      rows.map((r) => r.userId.toString()),
    );
    const byId = new Map(people.map((p) => [p._id.toString(), toUser(p)]));
    return {
      date: day,
      total: rows.length,
      items: rows.map((r) => this.toItem(r, byId.get(r.userId.toString()))),
    };
  }

  async listMine(userId: string): Promise<CheckInItemDto[]> {
    const rows = await this.checkIns
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ checkedInAt: -1 })
      .limit(60)
      .exec();
    return rows.map((r) => this.toItem(r));
  }

  private async handleRace(
    error: unknown,
    user: UserDocument,
    date: string,
    now: Date,
  ): Promise<CheckInResultDto> {
    if (!isDuplicateKeyError(error)) throw error;
    const existing = await this.checkIns
      .findOne({ userId: user._id, date })
      .exec();
    return this.result(
      user,
      CheckInResultCode.ALREADY_CHECKED_IN,
      now,
      existing,
    );
  }

  private async result(
    user: UserDocument,
    code: CheckInResultCode,
    now: Date,
    checkIn?: CheckInDocument | null,
  ): Promise<CheckInResultDto> {
    const accessUntil = this.memberships.hasTimeAccess(user.membership, now)
      ? user.membership.accessUntil
      : undefined;
    return {
      allowed:
        code === CheckInResultCode.ALLOWED ||
        code === CheckInResultCode.ALREADY_CHECKED_IN,
      code,
      message: MESSAGES[code],
      user: toUser(user),
      source: checkIn?.source,
      checkedInAt: checkIn?.checkedInAt,
      accessUntil,
      entriesRemaining: await this.memberships.remainingEntries(
        user._id.toString(),
        now,
      ),
    };
  }

  private toItem(row: CheckInDocument, user?: CheckInUserDto): CheckInItemDto {
    return {
      id: row._id.toString(),
      date: row.date,
      checkedInAt: row.checkedInAt,
      source: row.source,
      method: row.method,
      user,
    };
  }

  private invalidQr() {
    return appError(
      HttpStatus.BAD_REQUEST,
      'INVALID_QR',
      'Código QR inválido o vencido. Pide al cliente que lo actualice.',
    );
  }
}
