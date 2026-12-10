import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Goal, Level } from '../../../common/enums';

/** Ajuste manual del cliente sobre lo que calculó el motor. */
@Schema({ _id: false })
export class RoutineOverride {
  @Prop({ type: Number, min: 1, max: 10 })
  sets?: number;

  @Prop({ type: [Number], default: undefined })
  repsRange?: [number, number];

  @Prop({ type: Number, min: 5, max: 7200 })
  durationSec?: number;

  @Prop({ type: Number, min: 0, max: 600 })
  restSec?: number;
}
const RoutineOverrideSchema = SchemaFactory.createForClass(RoutineOverride);

/** Resultado del motor para un ejercicio, guardado tal como se calculó. */
@Schema({ _id: false })
export class ItemPrescription {
  @Prop({ required: true })
  sets: number;

  @Prop({ type: [Number], default: undefined })
  repsRange?: [number, number];

  @Prop()
  durationSec?: number;

  @Prop({ required: true })
  restSec: number;

  @Prop({ type: [Number], required: true })
  tempo: [number, number, number];

  @Prop({ required: true })
  estimatedSec: number;

  @Prop({ type: [String], default: [] })
  warnings: string[];

  @Prop({ default: false })
  blocked: boolean;

  @Prop({ default: false })
  customized: boolean;
}
const ItemPrescriptionSchema = SchemaFactory.createForClass(ItemPrescription);

@Schema({ _id: false })
export class RoutineItem {
  @Prop({ type: Types.ObjectId, ref: 'Exercise', required: true })
  exerciseId: Types.ObjectId;

  @Prop({ type: RoutineOverrideSchema })
  override?: RoutineOverride;

  @Prop({ type: ItemPrescriptionSchema, required: true })
  prescription: ItemPrescription;
}
const RoutineItemSchema = SchemaFactory.createForClass(RoutineItem);

@Schema({ _id: false })
export class ProfileSnapshotDoc {
  @Prop() age: number;
  @Prop() bmi: number;
  @Prop({ type: String, enum: Level }) level: Level;
  @Prop({ type: String, enum: Goal }) goal: Goal;
  @Prop() minutesPerSession: number;
}
const ProfileSnapshotSchema = SchemaFactory.createForClass(ProfileSnapshotDoc);

@Schema({ collection: 'routines', timestamps: true })
export class Routine {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 60 })
  name: string;

  /** 1 = lunes … 7 = domingo */
  @Prop({ type: [Number], default: [] })
  daysOfWeek: number[];

  @Prop({ trim: true, maxlength: 300 })
  notes?: string;

  @Prop({ type: [RoutineItemSchema], default: [] })
  items: RoutineItem[];

  @Prop({ required: true }) warmupMin: number;
  @Prop({ required: true }) estimatedTotalMin: number;
  @Prop({ required: true }) availableMin: number;
  @Prop({ required: true }) fitsTime: boolean;
  @Prop({ type: [String], default: [] }) adjustments: string[];

  @Prop({ type: ProfileSnapshotSchema, required: true })
  profileSnapshot: ProfileSnapshotDoc;

  /** Cuándo se calculó la prescripción por última vez */
  @Prop({ type: Date, required: true })
  generatedAt: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export type RoutineDocument = HydratedDocument<Routine>;
export const RoutineSchema = SchemaFactory.createForClass(Routine);
