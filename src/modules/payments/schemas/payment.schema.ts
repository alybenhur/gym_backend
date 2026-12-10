import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PaymentMethod, PaymentStatus, PlanType } from '../../../common/enums';

/** Copia del plan al momento del pago: si luego cambia el precio, el pago no cambia. */
export interface PlanSnapshot {
  name: string;
  type: PlanType;
  months?: number;
  entries?: number;
  validityDays?: number;
  price: number;
  currency: string;
}

@Schema({ timestamps: true, collection: 'payments' })
export class Payment {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Plan', required: true })
  planId: Types.ObjectId;

  @Prop({ type: Object, required: true })
  planSnapshot: PlanSnapshot;

  @Prop({ required: true, min: 0 })
  amount: number;

  @Prop({ default: 'COP' })
  currency: string;

  @Prop({ type: String, enum: PaymentMethod, required: true })
  method: PaymentMethod;

  @Prop({ type: String, enum: PaymentStatus, default: PaymentStatus.APPROVED })
  status: PaymentStatus;

  /** Número de la transferencia o del voucher, si aplica. */
  @Prop({ type: String, trim: true })
  reference?: string;

  /** Día local del gimnasio en que se recibió (AAAA-MM-DD), para el cierre de caja. */
  @Prop({ required: true })
  date: string;

  /** Periodo que cubre (mensualidad o pase diario). */
  @Prop({ type: Date })
  coverageFrom?: Date;

  @Prop({ type: Date })
  coverageTo?: Date;

  /** Paquete creado con este pago. */
  @Prop({ type: Types.ObjectId, ref: 'EntryPack' })
  entryPackId?: Types.ObjectId;

  /** Persona de recepción o administrador que recibió el pago. */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  registeredBy: Types.ObjectId;

  createdAt?: Date;
}

export type PaymentDocument = HydratedDocument<Payment>;
export const PaymentSchema = SchemaFactory.createForClass(Payment);
PaymentSchema.index({ date: 1, createdAt: -1 });
PaymentSchema.index({ userId: 1, createdAt: -1 });
