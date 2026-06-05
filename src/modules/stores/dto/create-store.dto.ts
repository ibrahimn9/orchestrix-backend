import {
  IsString,
  IsOptional,
  IsNumber,
  IsArray,
  IsNotEmpty,
  Min,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';

// Plain class used only for typing reference (no validation nesting)
export class WilayaDeliveryConfigDto {
  wilayaId: number;
  wilayaName: string;
  homePriceDA: number;
  officePriceDA: number;
}

export class CreateStoreDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  location?: string;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  revenue?: number;

  @IsString()
  @IsOptional()
  workingTime?: string;

  @IsArray()
  @IsOptional()
  categories?: string[];

  // Parse JSON string from FormData → stored as raw JSONB, no nested whitelist issue
  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      try { return JSON.parse(value); } catch { return []; }
    }
    return value ?? [];
  })
  supportedWilayas?: WilayaDeliveryConfigDto[];

  // Parse JSON string from FormData
  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      try { return JSON.parse(value); } catch { return []; }
    }
    return value ?? [];
  })
  @IsArray()
  @IsString({ each: true })
  deliveryCompanies?: string[];
}
