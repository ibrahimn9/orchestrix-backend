import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminConfig } from './entities/admin-config.entity';
import { AdminConfigService } from './admin-config.service';
import { AdminController } from './admin.controller';
import { UsersModule } from '../users/users.module';
import { StoresModule } from '../stores/stores.module';
import { OrdersModule } from '../orders/orders.module';
import { ConversationEngineModule } from '../conversation-engine/conversation-engine.module';
import { forwardRef } from '@nestjs/common';

@Global() // Make AdminConfigService available everywhere
@Module({
  imports: [
    TypeOrmModule.forFeature([AdminConfig]),
    UsersModule,
    StoresModule,
    OrdersModule,
    forwardRef(() => ConversationEngineModule),
  ],
  providers: [AdminConfigService],
  controllers: [AdminController],
  exports: [AdminConfigService],
})
export class AdminModule {}
