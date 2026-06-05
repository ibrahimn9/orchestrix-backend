import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersService } from './customers.service';
import { CustomersController } from './customers.controller';
import { GeoController } from './geo.controller';
import { Customer } from './entities/customer.entity';
import { Store } from '../stores/entities/store.entity';
import { Conversation } from '../conversation-engine/entities/conversation.entity';
import { ShopifyModule } from '../shopify/shopify.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Customer, Store, Conversation]),
    forwardRef(() => ShopifyModule),
  ],
  controllers: [CustomersController, GeoController],
  providers: [CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}
