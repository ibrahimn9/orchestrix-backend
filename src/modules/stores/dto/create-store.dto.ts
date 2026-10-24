import { IsString, IsOptional, IsArray, IsNotEmpty } from 'class-validator';
import { Transform } from 'class-transformer';

// Plain class used only for typing reference (no validation nesting)
export class WilayaDeliveryConfigDto {
  wilayaId: number;
  wilayaName: string;
  homePriceDA: number;
  officePriceDA: number;
}

// FormData sends arrays as JSON strings. Parse them; on invalid JSON keep the
// raw string so @IsArray rejects it instead of silently wiping the data.
export const parseJsonArray = ({ value }: { value: unknown }) => {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
};

export const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateStoreDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name: string;

  @Transform(trimString)
  @IsString()
  @IsOptional()
  location?: string;

  // `revenue` is intentionally not accepted: it is maintained by the orders module.

  @IsString()
  @IsOptional()
  workingTime?: string;

  @IsOptional()
  @Transform(parseJsonArray)
  @IsArray()
  @IsString({ each: true })
  categories?: string[];

  // Stored as raw JSONB; item shape is checked in StoresService.
  @IsOptional()
  @Transform(parseJsonArray)
  @IsArray()
  supportedWilayas?: WilayaDeliveryConfigDto[];

  @IsOptional()
  @Transform(parseJsonArray)
  @IsArray()
  @IsString({ each: true })
  deliveryCompanies?: string[];
}
