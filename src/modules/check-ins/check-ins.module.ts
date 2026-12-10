import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { MembershipsModule } from '../memberships/memberships.module';
import { UsersModule } from '../users/users.module';
import { CheckInsController } from './check-ins.controller';
import { CheckInsService } from './check-ins.service';
import { CheckIn, CheckInSchema } from './schemas/check-in.schema';

@Module({
  imports: [
    UsersModule,
    MembershipsModule,
    JwtModule.register({}),
    MongooseModule.forFeature([{ name: CheckIn.name, schema: CheckInSchema }]),
  ],
  controllers: [CheckInsController],
  providers: [CheckInsService],
})
export class CheckInsModule {}
