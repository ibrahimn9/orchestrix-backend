import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProductsService } from './products.service';
import { ProductsController } from './products.controller';
import { Product } from './entities/product.entity';
import { ProductCategory } from './entities/product-category.entity';
import { Rayon } from './entities/rayon.entity';
import { ProductVariant } from './entities/product-variant.entity';
import { Store } from '../stores/entities/store.entity';
import { User } from '../users/entities/user.entity';
import { ConfigModule } from '@nestjs/config';
import { ShopifyModule } from '../shopify/shopify.module';

@Module({
  imports: [
    ConfigModule,
    forwardRef(() => ShopifyModule),
    TypeOrmModule.forFeature([
      Product, 
      ProductCategory, 
      Rayon, 
      ProductVariant, 
      Store,
      User
    ])
  ],
  controllers: [ProductsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
