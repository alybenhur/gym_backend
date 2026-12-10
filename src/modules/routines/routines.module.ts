import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExercisesModule } from '../exercises/exercises.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { PrescriptionModule } from '../prescription/prescription.module';
import { UsersModule } from '../users/users.module';
import { RoutinesController } from './routines.controller';
import { RoutinesService } from './routines.service';
import { Routine, RoutineSchema } from './schemas/routine.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Routine.name, schema: RoutineSchema }]),
    PrescriptionModule,
    ExercisesModule,
    MembershipsModule,
    // La guardia de membresía se instancia aquí y necesita UsersService.
    UsersModule,
  ],
  controllers: [RoutinesController],
  providers: [RoutinesService],
})
export class RoutinesModule {}
