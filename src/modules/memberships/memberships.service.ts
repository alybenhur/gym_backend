import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AccessPlanType, PlanType } from '../../common/enums';
import { appError } from '../../common/errors';
import { TimeService } from '../../common/time.service';
import { Membership } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import { EntryPack, EntryPackDocument } from './schemas/entry-pack.schema';

@Injectable()
export class MembershipsService {
  private readonly trialDays: number;

  constructor(
    @InjectModel(EntryPack.name) private readonly packs: Model<EntryPack>,
    private readonly users: UsersService,
    private readonly time: TimeService,
    config: ConfigService,
  ) {
    this.trialDays = config.getOrThrow<number>('TRIAL_DAYS');
  }

  /** Membresía inicial de un cliente nuevo: prueba gratis hasta el fin del día N. */
  trialMembership(now = new Date()): Membership {
    if (this.trialDays <= 0) {
      return { trialUsed: false, currentPlanType: null, entriesAvailable: 0 };
    }
    const end = this.time.endOfDay(now, this.trialDays - 1);
    return {
      trialUsed: true,
      trialStartedAt: now,
      trialEndsAt: end,
      accessUntil: end,
      currentPlanType: AccessPlanType.TRIAL,
      entriesAvailable: 0,
    };
  }

  hasTimeAccess(membership: Membership | undefined, now = new Date()): boolean {
    return !!membership?.accessUntil && membership.accessUntil >= now;
  }

  /**
   * Aplica un pago de mensualidad o pase diario al acceso por tiempo del cliente.
   * - Mensualidad: si aún tiene acceso, el mes empieza el día siguiente al vencimiento;
   *   si no, empieza hoy. Cubre meses calendario.
   * - Pase diario: cubre hoy; no se vende si ya tiene acceso hoy.
   * Usa control optimista: si otro pago cambió el acceso al mismo tiempo, se reintenta.
   */
  async applyTimePlan(
    userId: string,
    plan: { type: PlanType; months?: number },
    now = new Date(),
  ): Promise<{ coverageFrom: Date; coverageTo: Date }> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const user = await this.users.findById(userId);
      if (!user) {
        throw appError(
          HttpStatus.NOT_FOUND,
          'USER_NOT_FOUND',
          'Cliente no encontrado',
        );
      }
      const current = user.membership?.accessUntil;
      const active = this.hasTimeAccess(user.membership, now);
      let coverageFrom: Date;
      let coverageTo: Date;
      let planType: AccessPlanType;

      if (plan.type === PlanType.DAY_PASS) {
        if (active) {
          throw appError(
            HttpStatus.CONFLICT,
            'ALREADY_HAS_ACCESS',
            'El cliente ya tiene acceso hoy; no necesita pase diario',
          );
        }
        coverageFrom = this.time.startOfDay(now);
        coverageTo = this.time.endOfDay(now);
        planType = AccessPlanType.DAY_PASS;
      } else {
        coverageFrom = active
          ? new Date(current!.getTime() + 1) // 00:00 del día siguiente
          : this.time.startOfDay(now);
        coverageTo = this.time.monthlyEnd(coverageFrom, plan.months ?? 1);
        planType = AccessPlanType.MONTHLY;
      }

      const updated = await this.users.setAccessIfUnchanged(userId, current, {
        accessUntil: coverageTo,
        currentPlanType: planType,
      });
      if (updated) return { coverageFrom, coverageTo };
    }
    throw appError(
      HttpStatus.CONFLICT,
      'CONCURRENT_UPDATE',
      'Otro pago se registró al mismo tiempo; intenta de nuevo',
    );
  }

  /** Crea un paquete de entradas vigente `validityDays` días contando hoy. */
  async createPack(
    userId: string,
    entries: number,
    validityDays: number,
    now = new Date(),
  ): Promise<EntryPackDocument> {
    const pack = await this.packs.create({
      userId: new Types.ObjectId(userId),
      totalEntries: entries,
      usedEntries: 0,
      expiresAt: this.time.endOfDay(now, validityDays - 1),
    });
    await this.refreshEntriesAvailable(userId, now);
    return pack;
  }

  async linkPackToPayment(packId: Types.ObjectId, paymentId: Types.ObjectId) {
    await this.packs.updateOne({ _id: packId }, { $set: { paymentId } });
  }

  /**
   * Descuenta una entrada del paquete vigente que vence primero.
   * Es atómico: dos escaneos simultáneos no pueden gastar la misma entrada.
   */
  consumeEntry(
    userId: string,
    now = new Date(),
  ): Promise<EntryPackDocument | null> {
    return this.packs
      .findOneAndUpdate(
        {
          userId: new Types.ObjectId(userId),
          expiresAt: { $gt: now },
          $expr: { $lt: ['$usedEntries', '$totalEntries'] },
        },
        { $inc: { usedEntries: 1 } },
        { sort: { expiresAt: 1 }, returnDocument: 'after' },
      )
      .exec();
  }

  async refundEntry(packId: Types.ObjectId): Promise<void> {
    await this.packs.updateOne(
      { _id: packId, usedEntries: { $gt: 0 } },
      { $inc: { usedEntries: -1 } },
    );
  }

  async remainingEntries(userId: string, now = new Date()): Promise<number> {
    const [row] = await this.packs.aggregate<{ remaining: number }>([
      {
        $match: { userId: new Types.ObjectId(userId), expiresAt: { $gt: now } },
      },
      {
        $group: {
          _id: null,
          remaining: { $sum: { $subtract: ['$totalEntries', '$usedEntries'] } },
        },
      },
    ]);
    return Math.max(0, row?.remaining ?? 0);
  }

  /** Recalcula la copia del saldo que se guarda en el usuario (la usa el inicio de la app). */
  async refreshEntriesAvailable(
    userId: string,
    now = new Date(),
  ): Promise<number> {
    const remaining = await this.remainingEntries(userId, now);
    await this.users.setEntriesAvailable(userId, remaining);
    return remaining;
  }
}
