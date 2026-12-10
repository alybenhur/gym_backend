import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Exercise, ExerciseSchema } from '../exercises/schemas/exercise.schema';
import { MembershipsModule } from '../memberships/memberships.module';
import { UsersModule } from '../users/users.module';
import { PrescriptionController } from './prescription.controller';
import { PrescriptionService } from './prescription.service';
import {
  PrescriptionRulesDoc,
  PrescriptionRulesSchema,
} from './prescription-rules.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PrescriptionRulesDoc.name, schema: PrescriptionRulesSchema },
      { name: Exercise.name, schema: ExerciseSchema },
    ]),
    UsersModule,
    MembershipsModule,
  ],
  controllers: [PrescriptionController],
  providers: [PrescriptionService],
  exports: [PrescriptionService],
})
export class PrescriptionModule {}
