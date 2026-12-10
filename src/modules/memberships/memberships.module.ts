import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UsersModule } from '../users/users.module';
import { ActiveMembershipGuard } from './active-membership.guard';
import { MembershipsService } from './memberships.service';
import { EntryPack, EntryPackSchema } from './schemas/entry-pack.schema';

@Module({
  imports: [
    UsersModule,
    MongooseModule.forFeature([
      { name: EntryPack.name, schema: EntryPackSchema },
    ]),
  ],
  providers: [MembershipsService, ActiveMembershipGuard],
  exports: [MembershipsService, ActiveMembershipGuard],
})
export class MembershipsModule {}
