import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

/**
 * Medidas corporales de un día (peso y perímetros). Hay como máximo una por
 * cliente y día del gimnasio: registrar otra vez el mismo día la reemplaza.
 */
@Schema({ collection: 'body_measurements', timestamps: true })
export class BodyMeasurement {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  /** Día local del gimnasio, AAAA-MM-DD */
  @Prop({ required: true })
  day: string;

  @Prop() weightKg?: number;
  @Prop() chestCm?: number;
  @Prop() waistCm?: number;
  @Prop() hipCm?: number;
  /** Brazo contraído, en la parte más ancha */
  @Prop() armCm?: number;
  @Prop() thighCm?: number;
  @Prop() calfCm?: number;

  @Prop({ trim: true, maxlength: 300 }) notes?: string;

  /** Quién la registró: el mismo cliente o alguien de recepción */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  recordedBy: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export type BodyMeasurementDocument = HydratedDocument<BodyMeasurement>;
export const BodyMeasurementSchema =
  SchemaFactory.createForClass(BodyMeasurement);
BodyMeasurementSchema.index({ userId: 1, day: -1 }, { unique: true });
