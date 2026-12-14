import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MembershipsModule } from '../memberships/memberships.module';
import { UsersModule } from '../users/users.module';
import { MeasurementsController } from './measurements.controller';
import { MeasurementsService } from './measurements.service';
import {
  BodyMeasurement,
  BodyMeasurementSchema,
} from './schemas/body-measurement.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: BodyMeasurement.name, schema: BodyMeasurementSchema },
    ]),
    MembershipsModule,
    // La guardia de membresía se instancia aquí y necesita UsersService.
    UsersModule,
  ],
  controllers: [MeasurementsController],
  providers: [MeasurementsService],
})
export class MeasurementsModule {}
