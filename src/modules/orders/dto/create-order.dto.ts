import {
  IsInt,
  IsEnum,
  IsUUID,
  IsOptional,
  IsString,
  IsNumber,
  IsArray,
  ValidateNested,
  Min,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DeliveryType } from '../entities/order.entity';

export class CreateOrderItemDto {
  @IsUUID()
  productId: string;

  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsInt()
  @Min(1)
  quantity: number;
}

export class CreateOrderDto {
  @IsUUID()
  storeId: string;

  @IsOptional()
  @IsUUID()
  customerId?: string; // Optional — walk-in orders allowed

  @IsEnum(DeliveryType)
  deliveryType: DeliveryType;

  @IsOptional()
  deliveryLocation?: {
    wilayaId?: number;
    wilayaName?: string;
    communeId?: number;
    communeName?: string;
    street?: string;
    additionalInfo?: string;
  };

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  deliveryFee?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}
