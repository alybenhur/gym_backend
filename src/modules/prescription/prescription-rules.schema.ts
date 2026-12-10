import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import type { PrescriptionRules } from './prescription.rules';

/** Un solo documento (`_id: 'default'`) con las reglas vigentes del motor. */
@Schema({ collection: 'prescription_rules', timestamps: true })
export class PrescriptionRulesDoc {
  @Prop({ type: String })
  _id: string;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  rules: PrescriptionRules;

  @Prop({ type: MongooseSchema.Types.ObjectId })
  updatedBy?: Types.ObjectId;

  updatedAt?: Date;
}

export type PrescriptionRulesDocument = HydratedDocument<PrescriptionRulesDoc>;
export const PrescriptionRulesSchema =
  SchemaFactory.createForClass(PrescriptionRulesDoc);
