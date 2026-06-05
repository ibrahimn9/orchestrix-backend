import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { Order } from '../orders/entities/order.entity';
import { Customer } from '../customers/entities/customer.entity';
import { Product } from '../products/entities/product.entity';
import { AiAgent } from '../ai-agents/entities/ai-agent.entity';
import { Store } from '../stores/entities/store.entity';
import { Conversation } from '../conversation-engine/entities/conversation.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      Customer,
      Product,
      AiAgent,
      Store,
      Conversation,
    ]),
  ],
  providers: [DashboardService],
  controllers: [DashboardController],
})
export class DashboardModule {}
