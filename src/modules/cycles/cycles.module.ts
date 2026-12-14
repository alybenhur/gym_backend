import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  BodyMeasurement,
  BodyMeasurementSchema,
} from '../measurements/schemas/body-measurement.schema';
import { Exercise, ExerciseSchema } from '../exercises/schemas/exercise.schema';
import { Muscle, MuscleSchema } from '../exercises/schemas/muscle.schema';
import { MembershipsModule } from '../memberships/memberships.module';
import { RoutinesModule } from '../routines/routines.module';
import { Routine, RoutineSchema } from '../routines/schemas/routine.schema';
import { UsersModule } from '../users/users.module';
import { Workout, WorkoutSchema } from '../workouts/schemas/workout.schema';
import { WorkoutsModule } from '../workouts/workouts.module';
import { CyclesController } from './cycles.controller';
import { CyclesService } from './cycles.service';
import {
  TrainingCycle,
  TrainingCycleSchema,
} from './schemas/training-cycle.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: TrainingCycle.name, schema: TrainingCycleSchema },
      { name: Routine.name, schema: RoutineSchema },
      { name: Workout.name, schema: WorkoutSchema },
      { name: BodyMeasurement.name, schema: BodyMeasurementSchema },
      { name: Exercise.name, schema: ExerciseSchema },
      { name: Muscle.name, schema: MuscleSchema },
    ]),
    RoutinesModule,
    WorkoutsModule,
    MembershipsModule,
    // La guardia de membresía se instancia aquí y necesita UsersService.
    UsersModule,
  ],
  controllers: [CyclesController],
  providers: [CyclesService],
})
export class CyclesModule {}
