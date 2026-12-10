import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { CheckInMethod, CheckInSource } from '../../../common/enums';

/** Ingreso de un cliente al gimnasio. Máximo uno por persona y día. */
@Schema({ timestamps: true, collection: 'check_ins' })
export class CheckIn {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  /** Día local del gimnasio (AAAA-MM-DD). */
  @Prop({ required: true })
  date: string;

  @Prop({ required: true })
  checkedInAt: Date;

  @Prop({ type: String, enum: CheckInSource, required: true })
  source: CheckInSource;

  @Prop({ type: Types.ObjectId, ref: 'EntryPack' })
  entryPackId?: Types.ObjectId;

  @Prop({ type: String, enum: CheckInMethod, required: true })
  method: CheckInMethod;

  /** Persona de recepción o administrador que registró el ingreso. */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  scannedBy: Types.ObjectId;
}

export type CheckInDocument = HydratedDocument<CheckIn>;
export const CheckInSchema = SchemaFactory.createForClass(CheckIn);
// Un solo ingreso cobrado por día: protege contra dobles escaneos simultáneos.
CheckInSchema.index({ userId: 1, date: 1 }, { unique: true });
CheckInSchema.index({ date: 1, checkedInAt: -1 });
