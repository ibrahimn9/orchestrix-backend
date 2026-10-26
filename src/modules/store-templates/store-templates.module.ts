import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { StoreTemplatesService } from './store-templates.service';
import { StoreTemplatesController } from './store-templates.controller';
import { StoreTemplate } from './entities/store-template.entity';
import { StoreTemplatePreset } from './entities/store-template-preset.entity';
import { Store } from '../stores/entities/store.entity';
import { Product } from '../products/entities/product.entity';
import { StockImage } from './images/stock-image.entity';
import { ImageLibraryService } from './images/image-library.service';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([StoreTemplate, StoreTemplatePreset, Store, Product, StockImage]),
  ],
  controllers: [StoreTemplatesController],
  providers: [StoreTemplatesService, ImageLibraryService],
  exports: [StoreTemplatesService],
})
export class StoreTemplatesModule {}
