import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { DiscountType } from '../entities/product.entity';

export class CreateProductDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @Transform(({ value }) => Number(value))
  @IsNumber()
  @IsNotEmpty()
  @Min(0.01)
  price: number;

  @IsUUID()
  @IsNotEmpty()
  storeId: string;

  @Transform(({ value }) => (value === 'none' || value === '' || !value) ? undefined : value)
  @IsUUID()
  @IsNotEmpty()
  categoryId: string;

  @IsOptional()
  @Transform(({ value }) => (value === 'none' || value === '' || !value) ? undefined : value)
  @IsUUID()
  rayonId?: string;

  @IsOptional()
  images?: string[];

  @IsOptional()
  @Transform(({ value }) => value ? Number(value) : 0)
  @IsNumber()
  @Min(0)
  discount?: number;

  @IsOptional()
  @IsEnum(DiscountType)
  discountType?: DiscountType;

  @IsOptional()
  @IsString()
  discountExpiration?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  offer?: boolean;

  @IsOptional()
  variants?: any[];
}
