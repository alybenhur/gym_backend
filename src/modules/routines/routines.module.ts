import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExercisesModule } from '../exercises/exercises.module';
import { Exercise, ExerciseSchema } from '../exercises/schemas/exercise.schema';
import { Muscle, MuscleSchema } from '../exercises/schemas/muscle.schema';
import { MembershipsModule } from '../memberships/memberships.module';
import { PrescriptionModule } from '../prescription/prescription.module';
import { UsersModule } from '../users/users.module';
import { RoutinesController } from './routines.controller';
import { RoutinesService } from './routines.service';
import { Routine, RoutineSchema } from './schemas/routine.schema';
import { RoutineTemplatesController } from './templates/routine-templates.controller';
import { RoutineTemplatesService } from './templates/routine-templates.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Routine.name, schema: RoutineSchema },
      { name: Exercise.name, schema: ExerciseSchema },
      { name: Muscle.name, schema: MuscleSchema },
    ]),
    PrescriptionModule,
    ExercisesModule,
    MembershipsModule,
    // La guardia de membresía se instancia aquí y necesita UsersService.
    UsersModule,
  ],
  controllers: [RoutinesController, RoutineTemplatesController],
  providers: [RoutinesService, RoutineTemplatesService],
  exports: [RoutinesService],
})
export class RoutinesModule {}
