import {
  IsEnum,
  IsUUID,
  IsOptional,
  IsString,
  IsNumber,
  IsInt,
  IsArray,
  ValidateNested,
  Min,
  ArrayMinSize,
  IsNotEmpty,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DeliveryType } from '../entities/order.entity';

export class PublicOrderItemDto {
  @IsUUID()
  productId: string;

  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsInt()
  @Min(1)
  quantity: number;

  // Informational only: prices are always recomputed on the server
  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;
}

export class CreatePublicOrderDto {
  @IsUUID()
  storeId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PublicOrderItemDto)
  items: PublicOrderItemDto[];

  // Informational only: the total is always recomputed on the server
  @IsOptional()
  @IsNumber()
  @Min(0)
  total?: number;

  @IsNotEmpty()
  orderData: {
    customerName: string;
    customerPhone: string;
    deliveryLocation: {
      wilayaId: number;
      wilayaName: string;
      communeId: number;
      communeName: string;
      street?: string;
      additionalInfo?: string;
    };
    deliveryType: 'a_domicile' | 'au_bureau';
  };

  @IsOptional()
  @IsString()
  source?: string;
}
