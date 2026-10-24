import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ProductStatus } from '../entities/product.entity';

export const MAX_PRICE = 9_999_999;
export const MAX_QUANTITY = 1_000_000;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ProductOptionDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value))
  values: string[];
}

export class ProductVariantDto {
  /** Existing variant id (keeps stock history, order links and Shopify ids) */
  @IsOptional()
  @IsUUID()
  id?: string;

  /** Option values keyed by option name; {} for a simple product */
  @IsObject()
  characteristics: Record<string, string>;

  // decimal(10,2) column: keep well below its limit
  @IsNumber()
  @Min(0)
  @Max(MAX_PRICE)
  price: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(MAX_PRICE)
  compareAtPrice?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(MAX_PRICE)
  costPrice?: number | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64)
  sku?: string | null;

  @IsInt()
  @Min(0)
  @Max(MAX_QUANTITY)
  quantity: number;

  /**
   * The stock the seller saw when opening the editor. When sent, the server
   * applies only the seller's change (quantity - quantityBase) to the current
   * stock, so orders placed meanwhile aren't overwritten.
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  quantityBase?: number;

  @IsOptional()
  @IsString()
  img?: string;
}

/** JSON body sent in the multipart `payload` field (new images come as files). */
export class ProductPayloadDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(ProductStatus)
  status: ProductStatus;

  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @IsBoolean()
  trackInventory: boolean;

  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => ProductOptionDto)
  options: ProductOptionDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ProductVariantDto)
  variants: ProductVariantDto[];

  /** Already-uploaded images to keep, in display order */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  images?: string[];
}

export class CreateProductPayloadDto extends ProductPayloadDto {
  @IsUUID()
  storeId: string;
}

export class ProductQueryDto {
  @IsUUID()
  storeId: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  /** 'low' = tracked and at or below 5 units, 'out' = tracked and sold out */
  @IsOptional()
  @IsEnum(['low', 'out'])
  stock?: 'low' | 'out';
}

export class CategoryDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name: string;
}

export class CreateCategoryDto extends CategoryDto {
  @IsUUID()
  storeId: string;
}
