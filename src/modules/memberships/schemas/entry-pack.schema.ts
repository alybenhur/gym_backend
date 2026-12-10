import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

/** Paquete de entradas comprado: se descuenta una por cada día de ingreso. */
@Schema({ timestamps: true, collection: 'entry_packs' })
export class EntryPack {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Payment' })
  paymentId?: Types.ObjectId;

  @Prop({ required: true, min: 1 })
  totalEntries: number;

  @Prop({ default: 0, min: 0 })
  usedEntries: number;

  /** Fin del día de vencimiento, hora del gimnasio. */
  @Prop({ required: true })
  expiresAt: Date;
}

export type EntryPackDocument = HydratedDocument<EntryPack>;
export const EntryPackSchema = SchemaFactory.createForClass(EntryPack);
EntryPackSchema.index({ userId: 1, expiresAt: 1 });
