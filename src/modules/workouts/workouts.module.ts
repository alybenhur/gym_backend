import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExercisesModule } from '../exercises/exercises.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { Routine, RoutineSchema } from '../routines/schemas/routine.schema';
import { UsersModule } from '../users/users.module';
import { Workout, WorkoutSchema } from './schemas/workout.schema';
import { WorkoutsController } from './workouts.controller';
import { WorkoutsService } from './workouts.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Workout.name, schema: WorkoutSchema },
      { name: Routine.name, schema: RoutineSchema },
    ]),
    ExercisesModule,
    MembershipsModule,
    // La guardia de membresía se instancia aquí y necesita UsersService.
    UsersModule,
  ],
  controllers: [WorkoutsController],
  providers: [WorkoutsService],
  exports: [WorkoutsService],
})
export class WorkoutsModule {}
