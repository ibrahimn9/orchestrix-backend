import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StoresService } from './stores.service';
import { StoresController } from './stores.controller';
import { Store } from './entities/store.entity';
import { Category } from './entities/category.entity';
import { OrderStatusConfig } from './entities/order-status-config.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Store, Category, OrderStatusConfig])],
  controllers: [StoresController],
  providers: [StoresService],
  exports: [StoresService],
})
export class StoresModule {}
