import { IsString, IsOptional, IsArray, IsNotEmpty } from 'class-validator';
import { Transform } from 'class-transformer';
import {
  WilayaDeliveryConfigDto,
  parseJsonArray,
  trimString,
} from './create-store.dto';

export class UpdateStoreDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  name?: string;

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
