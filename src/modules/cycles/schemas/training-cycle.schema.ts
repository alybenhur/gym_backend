import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Goal, Level } from '../../../common/enums';

/**
 * Ciclo de entrenamiento: un periodo (normalmente de 6 a 8 semanas) en el que
 * el cliente sigue unas rutinas. Al final se mide qué tanto progresó, para
 * comparar unas rutinas con otras.
 */
@Schema({ collection: 'training_cycles', timestamps: true })
export class TrainingCycle {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 60 })
  name: string;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Routine' }], default: [] })
  routineIds: Types.ObjectId[];

  /** Nombres al iniciar (por si luego se borran las rutinas) */
  @Prop({ type: [String], default: [] })
  routineNames: string[];

  /** Día local del gimnasio, AAAA-MM-DD */
  @Prop({ required: true })
  startDay: string;

  @Prop({ required: true, min: 4, max: 12 })
  weeks: number;

  /** Día en que se cerró; sin valor mientras está activo */
  @Prop()
  closedDay?: string;

  @Prop({ type: String, enum: Level })
  level?: Level;

  @Prop({ type: String, enum: Goal })
  goal?: Goal;

  @Prop({ trim: true, maxlength: 300 })
  notes?: string;

  /** Sugerencias que el cliente ya aplicó (para no repetirlas) */
  @Prop({ type: [String], default: [] })
  appliedSuggestions: string[];

  createdAt?: Date;
  updatedAt?: Date;
}

export type TrainingCycleDocument = HydratedDocument<TrainingCycle>;
export const TrainingCycleSchema = SchemaFactory.createForClass(TrainingCycle);
TrainingCycleSchema.index({ userId: 1, startDay: -1 });
