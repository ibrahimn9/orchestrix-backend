import { IsString, IsOptional, IsNumber, IsArray } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { WilayaDeliveryConfigDto } from './create-store.dto';

export class UpdateStoreDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  location?: string;

  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  revenue?: number;

  @IsString()
  @IsOptional()
  workingTime?: string;

  @IsArray()
  @IsOptional()
  categories?: string[];

  // Parse JSON string → bypass whitelist-stripping on nested DTOs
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
