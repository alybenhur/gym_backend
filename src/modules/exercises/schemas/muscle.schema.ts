import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { MuscleGroup } from '../../../common/enums';
import { slugify } from '../../../common/utils';

/** Músculo con su información para el cliente. */
@Schema({ timestamps: true, collection: 'muscles' })
export class Muscle {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, unique: true })
  slug: string;

  @Prop({ type: String, enum: MuscleGroup, required: true })
  group: MuscleGroup;

  @Prop({ type: String, trim: true })
  description?: string;

  /** Qué movimientos realiza. */
  @Prop({ type: [String], default: [] })
  functions: string[];

  @Prop({ type: String })
  imageUrl?: string;
}

export type MuscleDocument = HydratedDocument<Muscle>;
export const MuscleSchema = SchemaFactory.createForClass(Muscle);
MuscleSchema.pre('validate', function (this: MuscleDocument) {
  if (!this.slug) this.slug = slugify(this.name ?? '');
});
