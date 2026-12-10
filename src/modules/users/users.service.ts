import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter } from 'mongoose';
import { AccessPlanType, Role, UserStatus } from '../../common/enums';
import { appError, isDuplicateKeyError } from '../../common/errors';
import { definedOnly } from '../../common/utils';
import {
  AdminUpdateUserDto,
  ListUsersQueryDto,
  UpdateMeDto,
  UpdateProfileDto,
} from './dto/update-user.dto';
import { User, UserDocument } from './schemas/user.schema';

/** Sesiones simultáneas por usuario (teléfono, tablet, web...). */
const MAX_SESSIONS = 5;

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Edad permitida para entrenar con la app (los menores de 14 van con su entrenador). */
export const MIN_AGE = 14;
export const MAX_AGE = 100;

function assertReasonableAge(birthDate: string): void {
  const birth = new Date(`${birthDate}T12:00:00Z`);
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < birth.getUTCMonth() ||
    (now.getUTCMonth() === birth.getUTCMonth() &&
      now.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age--;
  if (Number.isNaN(age) || age < MIN_AGE || age > MAX_AGE) {
    throw appError(
      HttpStatus.BAD_REQUEST,
      'INVALID_BIRTH_DATE',
      `La edad debe estar entre ${MIN_AGE} y ${MAX_AGE} años`,
    );
  }
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
  ) {}

  async create(data: Partial<User>): Promise<UserDocument> {
    try {
      return await this.userModel.create(data);
    } catch (error) {
      throw this.mapDuplicate(error);
    }
  }

  findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  findByEmail(email: string, withPassword = false) {
    const query = this.userModel.findOne({ email: email.trim().toLowerCase() });
    if (withPassword) query.select('+passwordHash');
    return query.exec();
  }

  /** Devuelve qué dato ya está en uso, o null si ambos están libres. */
  async findConflict(
    email: string,
    phone?: string,
  ): Promise<'EMAIL' | 'PHONE' | null> {
    if (await this.userModel.exists({ email: email.trim().toLowerCase() })) {
      return 'EMAIL';
    }
    if (phone && (await this.userModel.exists({ phone }))) return 'PHONE';
    return null;
  }

  async addSession(userId: string, hash: string, expiresAt: Date) {
    await this.userModel.updateOne(
      { _id: userId },
      {
        $push: {
          sessions: {
            $each: [{ hash, expiresAt, createdAt: new Date() }],
            $slice: -MAX_SESSIONS,
          },
        },
      },
    );
  }

  /** Reemplaza una sesión vigente por otra. false si la sesión no existe. */
  async rotateSession(
    userId: string,
    oldHash: string,
    newHash: string,
    expiresAt: Date,
  ): Promise<boolean> {
    const result = await this.userModel.updateOne(
      {
        _id: userId,
        sessions: {
          $elemMatch: { hash: oldHash, expiresAt: { $gt: new Date() } },
        },
      },
      {
        $set: { 'sessions.$.hash': newHash, 'sessions.$.expiresAt': expiresAt },
      },
    );
    return result.modifiedCount === 1;
  }

  async removeSession(userId: string, hash: string) {
    await this.userModel.updateOne(
      { _id: userId },
      { $pull: { sessions: { hash } } },
    );
  }

  /**
   * Cambia el acceso por tiempo solo si nadie lo modificó desde que se leyó
   * (`expected`). Devuelve false si hubo un cambio concurrente.
   */
  async setAccessIfUnchanged(
    userId: string,
    expected: Date | undefined,
    set: { accessUntil: Date; currentPlanType: AccessPlanType },
  ): Promise<boolean> {
    const result = await this.userModel.updateOne(
      { _id: userId, 'membership.accessUntil': expected ?? null },
      {
        $set: {
          'membership.accessUntil': set.accessUntil,
          'membership.currentPlanType': set.currentPlanType,
        },
      },
    );
    return result.modifiedCount === 1;
  }

  async setEntriesAvailable(userId: string, entries: number) {
    await this.userModel.updateOne(
      { _id: userId },
      { $set: { 'membership.entriesAvailable': entries } },
    );
  }

  /** Busca varios usuarios por id (para armar listados). */
  findManyByIds(ids: string[]): Promise<UserDocument[]> {
    return this.userModel.find({ _id: { $in: ids } }).exec();
  }

  async clearSessions(userId: string) {
    await this.userModel.updateOne({ _id: userId }, { $set: { sessions: [] } });
  }

  async updateMe(id: string, dto: UpdateMeDto): Promise<UserDocument> {
    return this.updateOrFail(id, { $set: definedOnly(dto) });
  }

  /** Actualiza solo los campos enviados, sin borrar el resto del perfil. */
  async updateProfile(
    id: string,
    dto: UpdateProfileDto,
  ): Promise<UserDocument> {
    if (dto.birthDate !== undefined) assertReasonableAge(dto.birthDate);
    const set: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined) set[`profile.${key}`] = value;
    }
    return this.updateOrFail(id, { $set: set });
  }

  async adminUpdate(
    id: string,
    dto: AdminUpdateUserDto,
  ): Promise<UserDocument> {
    const update: Record<string, unknown> = { $set: definedOnly(dto) };
    // Al bloquear una cuenta se cierran todas sus sesiones.
    if (dto.status === UserStatus.BLOCKED) {
      update.$set = { ...definedOnly(dto), sessions: [] };
    }
    return this.updateOrFail(id, update);
  }

  async list(query: ListUsersQueryDto) {
    const filter: QueryFilter<User> = {};
    const and: QueryFilter<User>[] = [];
    if (query.role) filter.role = query.role;
    if (query.staff) filter.role = { $in: [Role.RECEPTION, Role.ADMIN] };
    if (query.status) filter.status = query.status;
    if (query.q) {
      const rx = new RegExp(escapeRegex(query.q), 'i');
      and.push({
        $or: [
          { firstName: rx },
          { lastName: rx },
          { email: rx },
          { phone: rx },
        ],
      });
    }
    // Con acceso: por tiempo vigente o con entradas disponibles.
    const now = new Date();
    if (query.access === 'ACTIVE') {
      and.push({
        $or: [
          { 'membership.accessUntil': { $gte: now } },
          { 'membership.entriesAvailable': { $gt: 0 } },
        ],
      });
    } else if (query.access === 'NONE') {
      and.push({
        $or: [
          { 'membership.accessUntil': null },
          { 'membership.accessUntil': { $lt: now } },
        ],
      });
      and.push({ 'membership.entriesAvailable': { $not: { $gt: 0 } } });
    }
    if (and.length) filter.$and = and;
    const [items, total] = await Promise.all([
      this.userModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .exec(),
      this.userModel.countDocuments(filter),
    ]);
    return { items, total, page: query.page, limit: query.limit };
  }

  private async updateOrFail(
    id: string,
    update: Record<string, unknown>,
  ): Promise<UserDocument> {
    try {
      const user = await this.userModel
        .findByIdAndUpdate(id, update, {
          returnDocument: 'after',
          runValidators: true,
        })
        .exec();
      if (!user) {
        throw appError(
          HttpStatus.NOT_FOUND,
          'USER_NOT_FOUND',
          'Usuario no encontrado',
        );
      }
      return user;
    } catch (error) {
      throw this.mapDuplicate(error);
    }
  }

  private mapDuplicate(error: unknown): unknown {
    if (isDuplicateKeyError(error)) {
      return appError(
        HttpStatus.CONFLICT,
        'USER_EXISTS',
        'Ya existe un usuario con ese correo o teléfono',
      );
    }
    return error;
  }
}
