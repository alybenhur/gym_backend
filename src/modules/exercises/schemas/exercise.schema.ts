import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  Difficulty,
  Equipment,
  ExerciseCategory,
  ExerciseMode,
  Injury,
  MuscleGroup,
} from '../../../common/enums';
import { normalizeText, slugify } from '../../../common/utils';

/** Animación en bucle alojada en Cloudinary. */
@Schema({ _id: false })
export class ExerciseAnimation {
  @Prop({ required: true })
  publicId: string;

  @Prop({ type: Number })
  durationSec?: number;
}
export const ExerciseAnimationSchema =
  SchemaFactory.createForClass(ExerciseAnimation);

@Schema({ timestamps: true, collection: 'exercises' })
export class Exercise {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, unique: true })
  slug: string;

  /** Nombre en minúsculas y sin tildes, para buscar ("jalon" encuentra "Jalón"). */
  @Prop({ required: true })
  searchText: string;

  /** Categoría del catálogo: la de su músculo principal. */
  @Prop({ type: String, enum: MuscleGroup, required: true })
  muscleGroup: MuscleGroup;

  @Prop({ type: String, trim: true })
  description?: string;

  @Prop({ type: [String], default: [] })
  instructions: string[];

  @Prop({ type: [String], default: [] })
  commonMistakes: string[];

  @Prop({ type: [String], default: [] })
  tips: string[];

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Muscle' }], default: [] })
  primaryMuscles: Types.ObjectId[];

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Muscle' }], default: [] })
  secondaryMuscles: Types.ObjectId[];

  @Prop({ type: [String], enum: Equipment, default: [] })
  equipment: Equipment[];

  @Prop({ type: String, enum: Difficulty, default: Difficulty.BEGINNER })
  difficulty: Difficulty;

  @Prop({ type: String, enum: ExerciseMode, default: ExerciseMode.REPS })
  mode: ExerciseMode;

  @Prop({
    type: String,
    enum: ExerciseCategory,
    default: ExerciseCategory.COMPOUND,
  })
  category: ExerciseCategory;

  /** Lesiones con las que no se recomienda (se avisa al armar la rutina). */
  @Prop({ type: [String], enum: Injury, default: [] })
  contraindications: Injury[];

  @Prop({ type: ExerciseAnimationSchema })
  animation?: ExerciseAnimation;

  @Prop({ default: true })
  active: boolean;
}

export type ExerciseDocument = HydratedDocument<Exercise>;
export const ExerciseSchema = SchemaFactory.createForClass(Exercise);
ExerciseSchema.index({ muscleGroup: 1, name: 1 });
// El slug y el texto de búsqueda se derivan del nombre.
ExerciseSchema.pre('validate', function (this: ExerciseDocument) {
  if (!this.slug) this.slug = slugify(this.name ?? '');
  this.searchText = normalizeText(this.name ?? '');
});
