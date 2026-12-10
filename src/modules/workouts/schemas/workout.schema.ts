import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

@Schema({ _id: false })
export class WorkoutSet {
  @Prop() reps?: number;
  @Prop() weightKg?: number;
  @Prop() durationSec?: number;
  @Prop({ default: false }) done: boolean;
}
const WorkoutSetSchema = SchemaFactory.createForClass(WorkoutSet);

@Schema({ _id: false })
export class WorkoutEntry {
  @Prop({ type: Types.ObjectId, ref: 'Exercise', required: true })
  exerciseId: Types.ObjectId;

  /** Nombre al momento de entrenar (el catálogo puede cambiar después) */
  @Prop({ required: true })
  exerciseName: string;

  @Prop({ type: [WorkoutSetSchema], default: [] })
  sets: WorkoutSet[];
}
const WorkoutEntrySchema = SchemaFactory.createForClass(WorkoutEntry);

/** Una sesión de entrenamiento terminada. */
@Schema({ collection: 'workout_logs', timestamps: true })
export class Workout {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Routine', index: true })
  routineId?: Types.ObjectId;

  @Prop() routineName?: string;

  @Prop({ type: Date, required: true }) startedAt: Date;
  @Prop({ type: Date, required: true }) finishedAt: Date;
  @Prop({ required: true }) durationMin: number;

  /** Esfuerzo percibido de 1 (muy fácil) a 10 (máximo) */
  @Prop({ min: 1, max: 10 }) perceivedEffort?: number;

  @Prop({ type: [WorkoutEntrySchema], default: [] })
  entries: WorkoutEntry[];

  @Prop({ required: true }) completedSets: number;
  @Prop({ required: true }) totalSets: number;

  @Prop({ trim: true, maxlength: 300 }) notes?: string;

  createdAt?: Date;
}

export type WorkoutDocument = HydratedDocument<Workout>;
export const WorkoutSchema = SchemaFactory.createForClass(Workout);
WorkoutSchema.index({ userId: 1, finishedAt: -1 });
