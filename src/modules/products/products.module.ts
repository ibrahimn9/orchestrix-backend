import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProductsService } from './products.service';
import { ProductImportService } from './product-import.service';
import { ProductsController } from './products.controller';
import { Product } from './entities/product.entity';
import { ProductCategory } from './entities/product-category.entity';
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
      ProductVariant, 
      Store,
      User
    ])
  ],
  controllers: [ProductsController],
  providers: [ProductsService, ProductImportService],
  exports: [ProductsService],
})
export class ProductsModule {}
