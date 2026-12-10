import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  PaymentMethod,
  PaymentStatus,
  PlanType,
  UserStatus,
} from '../../common/enums';
import { appError } from '../../common/errors';
import { TimeService } from '../../common/time.service';
import { AuthUser } from '../../common/types';
import { MembershipsService } from '../memberships/memberships.service';
import { PlansService } from '../plans/plans.service';
import { toUserResponse } from '../users/dto/user-response.dto';
import { UserDocument } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import {
  CreatePaymentDto,
  DailyPaymentsDto,
  PaymentDto,
  PaymentPersonDto,
  PaymentResultDto,
} from './dto/payment.dto';
import { Payment, PaymentDocument } from './schemas/payment.schema';

const person = (u?: UserDocument): PaymentPersonDto | undefined =>
  u && { id: u._id.toString(), firstName: u.firstName, lastName: u.lastName };

@Injectable()
export class PaymentsService {
  constructor(
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    private readonly plans: PlansService,
    private readonly memberships: MembershipsService,
    private readonly users: UsersService,
    private readonly time: TimeService,
  ) {}

  /**
   * Pago recibido en caja: queda aprobado de inmediato y activa el acceso.
   * Mensualidad y pase diario mueven la fecha de acceso; un paquete crea entradas.
   */
  async create(
    dto: CreatePaymentDto,
    staff: AuthUser,
  ): Promise<PaymentResultDto> {
    const user = await this.users.findById(dto.userId);
    if (!user) {
      throw appError(
        HttpStatus.NOT_FOUND,
        'USER_NOT_FOUND',
        'Cliente no encontrado',
      );
    }
    if (user.status === UserStatus.BLOCKED) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'ACCOUNT_BLOCKED',
        'La cuenta del cliente está bloqueada',
      );
    }
    const plan = await this.plans.findById(dto.planId);
    if (!plan.active) {
      throw appError(
        HttpStatus.BAD_REQUEST,
        'PLAN_INACTIVE',
        'Ese plan no está a la venta',
      );
    }

    const now = new Date();
    let coverage: { coverageFrom?: Date; coverageTo?: Date } = {};
    let entryPackId: Types.ObjectId | undefined;
    if (plan.type === PlanType.ENTRY_PACK) {
      const pack = await this.memberships.createPack(
        dto.userId,
        plan.entries ?? 1,
        plan.validityDays ?? 30,
        now,
      );
      entryPackId = pack._id;
    } else {
      coverage = await this.memberships.applyTimePlan(dto.userId, plan, now);
    }

    const payment = await this.payments.create({
      userId: user._id,
      planId: plan._id,
      planSnapshot: {
        name: plan.name,
        type: plan.type,
        months: plan.months,
        entries: plan.entries,
        validityDays: plan.validityDays,
        price: plan.price,
        currency: plan.currency,
      },
      amount: plan.price,
      currency: plan.currency,
      method: dto.method,
      status: PaymentStatus.APPROVED,
      reference: dto.reference || undefined,
      date: this.time.dateKey(now),
      ...coverage,
      entryPackId,
      registeredBy: new Types.ObjectId(staff.id),
    });
    if (entryPackId)
      await this.memberships.linkPackToPayment(entryPackId, payment._id);

    const updated = (await this.users.findById(dto.userId)) ?? user;
    return {
      payment: this.toDto(payment, user),
      user: toUserResponse(updated),
    };
  }

  /** Cierre de caja: pagos del día con totales por medio de pago. */
  async listByDate(date?: string): Promise<DailyPaymentsDto> {
    const day = date ?? this.time.dateKey();
    const rows = await this.payments
      .find({ date: day })
      .sort({ createdAt: -1 })
      .exec();
    const ids = rows.flatMap((r) => [
      r.userId.toString(),
      r.registeredBy.toString(),
    ]);
    const people = await this.users.findManyByIds([...new Set(ids)]);
    const byId = new Map(people.map((p) => [p._id.toString(), p]));

    const byMethod = {
      [PaymentMethod.CASH]: 0,
      [PaymentMethod.TRANSFER]: 0,
      [PaymentMethod.CARD]: 0,
    };
    let total = 0;
    for (const r of rows) {
      if (r.status !== PaymentStatus.APPROVED) continue;
      byMethod[r.method] += r.amount;
      total += r.amount;
    }
    return {
      date: day,
      total,
      count: rows.length,
      byMethod,
      items: rows.map((r) =>
        this.toDto(
          r,
          byId.get(r.userId.toString()),
          byId.get(r.registeredBy.toString()),
        ),
      ),
    };
  }

  async listMine(userId: string): Promise<PaymentDto[]> {
    const rows = await this.payments
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(50)
      .exec();
    return rows.map((r) => this.toDto(r));
  }

  private toDto(
    p: PaymentDocument,
    user?: UserDocument,
    registeredBy?: UserDocument,
  ): PaymentDto {
    return {
      id: p._id.toString(),
      date: p.date,
      createdAt: p.createdAt,
      amount: p.amount,
      currency: p.currency,
      method: p.method,
      status: p.status,
      reference: p.reference,
      planName: p.planSnapshot.name,
      planType: p.planSnapshot.type,
      coverageFrom: p.coverageFrom,
      coverageTo: p.coverageTo,
      entries: p.planSnapshot.entries,
      user: person(user),
      registeredBy: person(registeredBy),
    };
  }
}
