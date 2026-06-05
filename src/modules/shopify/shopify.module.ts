import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ShopifyService } from './shopify.service';
import { ShopifyController } from './shopify.controller';
import { Store } from '../stores/entities/store.entity';
import { StoresModule } from '../stores/stores.module';
import { ProductsModule } from '../products/products.module';
import { CustomersModule } from '../customers/customers.module';
import { OrdersModule } from '../orders/orders.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Store]),
    StoresModule,
    forwardRef(() => ProductsModule),
    forwardRef(() => CustomersModule),
    forwardRef(() => OrdersModule),
  ],
  providers: [ShopifyService],
  controllers: [ShopifyController],
  exports: [ShopifyService],
})
export class ShopifyModule {}
