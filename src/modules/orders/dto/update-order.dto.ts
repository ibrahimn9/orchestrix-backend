import { IsEnum, IsOptional, IsString, IsArray, ValidateNested, IsNumber, Min, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';
import { OrderStatus, DeliveryType } from '../entities/order.entity';

export class UpdateOrderStatusDto {
  @IsString()
  status: string;

  @IsOptional()
  @IsString()
  cancellationReason?: string;

  @IsOptional()
  @IsString()
  returnReason?: string;
}

export class ReturnOrderItemDto {
  @IsUUID()
  orderItemId: string;

  @IsNumber()
  @Min(1)
  quantity: number; // How many units to return for this line
}

export class ReturnOrderDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReturnOrderItemDto)
  items?: ReturnOrderItemDto[];

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  refundAmount?: number;
}

export class UpdateOrderDto {
  @IsOptional()
  @IsEnum(DeliveryType)
  deliveryType?: DeliveryType;

  @IsOptional()
  deliveryLocation?: {
    wilayaId?: number;
    wilayaName?: string;
    communeId?: number;
    communeName?: string;
    street?: string;
    additionalInfo?: string;
  };

  @IsOptional()
  @IsNumber()
  @Min(0)
  deliveryFee?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;
}
