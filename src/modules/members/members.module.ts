import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MembersService } from './members.service';
import { InvitationsController, MembersController } from './members.controller';
import { User } from '../users/entities/user.entity';
import { Store } from '../stores/entities/store.entity';
import { StoreInvitation } from './entities/store-invitation.entity';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [TypeOrmModule.forFeature([User, Store, StoreInvitation]), AuthModule],
  controllers: [MembersController, InvitationsController],
  providers: [MembersService],
})
export class MembersModule {}
