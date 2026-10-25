import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : value);

/** Names are filled in by the server from the official wilaya/commune lists */
export class CreateAddressDto {
  @IsInt()
  @Min(1)
  @Max(69)
  wilayaId: number;

  @IsInt()
  @Min(1)
  communeId: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(255)
  street?: string;
}

class CustomerFieldsDto {
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsEmail()
  @MaxLength(255)
  email?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => CreateAddressDto)
  address?: CreateAddressDto | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Transform(({ value }) =>
    Array.isArray(value) ? [...new Set(value.map((t) => String(t).trim()).filter(Boolean))] : value,
  )
  tags?: string[];

  @IsOptional()
  @IsBoolean()
  isBlocked?: boolean;
}

export class CreateCustomerDto extends CustomerFieldsDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  /** Validated as an Algerian number in the service, stored as 213XXXXXXXXX */
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsUUID()
  storeId: string;
}

/** The store can't be changed after creation */
export class UpdateCustomerDto extends CustomerFieldsDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  phone?: string;
}

export enum CustomerSegment {
  REPEAT = 'repeat',     // 2+ orders
  RETURNS = 'returns',   // at least one return
  BLOCKED = 'blocked',
}

export enum CustomerSort {
  CREATED = 'createdAt',
  ORDERS = 'orders',
  SPENT = 'spent',
  RETURNS = 'returns',
  LAST_ORDER = 'lastOrder',
  NAME = 'name',
}

export class CustomerQueryDto {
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
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  wilayaId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  communeId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  tag?: string;

  @IsOptional()
  @IsEnum(CustomerSegment)
  segment?: CustomerSegment;

  @IsOptional()
  @IsEnum(CustomerSort)
  sortBy?: CustomerSort = CustomerSort.CREATED;

  @IsOptional()
  @IsEnum(['ASC', 'DESC'])
  sortOrder?: 'ASC' | 'DESC' = 'DESC';
}
