import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorefrontEventsService } from './storefront-events.service';
import { StorefrontEventsController } from './storefront-events.controller';
import { StorefrontEvent } from './entities/storefront-event.entity';
import { Store } from '../stores/entities/store.entity';
import { Product } from '../products/entities/product.entity';
import { Order } from '../orders/entities/order.entity';

@Module({
  imports: [TypeOrmModule.forFeature([StorefrontEvent, Store, Product, Order])],
  controllers: [StorefrontEventsController],
  providers: [StorefrontEventsService],
})
export class StorefrontEventsModule {}
