import { Module } from '@nestjs/common';
import { ConversationEngineService } from './conversation-engine.service';
import { ConversationEngineController } from './conversation-engine.controller';
import { ShopifyModule } from '../shopify/shopify.module';
import { OrdersModule } from '../orders/orders.module';
import { CustomersModule } from '../customers/customers.module';
import { ProductsModule } from '../products/products.module';
import { StoresModule } from '../stores/stores.module';
import { AiAgentsModule } from '../ai-agents/ai-agents.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Conversation } from './entities/conversation.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Conversation]),
    OrdersModule,
    CustomersModule,
    ProductsModule,
    StoresModule,
    AiAgentsModule,
    ShopifyModule,
  ],
  providers: [ConversationEngineService],
  controllers: [ConversationEngineController],
  exports: [ConversationEngineService],
})
export class ConversationEngineModule {}
