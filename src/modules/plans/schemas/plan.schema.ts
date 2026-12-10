import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { PlanType } from '../../../common/enums';

/** Plan que vende el gimnasio, con el precio que fija el administrador. */
@Schema({ timestamps: true, collection: 'plans' })
export class Plan {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ type: String, enum: PlanType, required: true })
  type: PlanType;

  /** MONTHLY: meses calendario que cubre. */
  @Prop({ type: Number, min: 1, max: 12 })
  months?: number;

  /** ENTRY_PACK: número de entradas. */
  @Prop({ type: Number, min: 1, max: 100 })
  entries?: number;

  /** ENTRY_PACK: días de vigencia contando el día de compra. */
  @Prop({ type: Number, min: 1, max: 365 })
  validityDays?: number;

  /** Precio en pesos, sin decimales. */
  @Prop({ required: true, min: 0 })
  price: number;

  @Prop({ default: 'COP' })
  currency: string;

  @Prop({ default: true })
  active: boolean;

  @Prop({ type: String, trim: true })
  description?: string;

  @Prop({ default: 0 })
  sortOrder: number;
}

export type PlanDocument = HydratedDocument<Plan>;
export const PlanSchema = SchemaFactory.createForClass(Plan);
