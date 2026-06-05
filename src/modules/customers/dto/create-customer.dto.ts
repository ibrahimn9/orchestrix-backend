import { IsNotEmpty, IsNumber, IsOptional, IsString, IsPhoneNumber, ValidateNested, IsInt } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateAddressDto {
  @IsInt()
  @IsNotEmpty()
  wilayaId: number;

  @IsString()
  @IsNotEmpty()
  wilayaName: string;

  @IsInt()
  @IsNotEmpty()
  communeId: number;

  @IsString()
  @IsNotEmpty()
  communeName: string;

  @IsString()
  @IsOptional()
  street?: string;
}

export class CreateCustomerDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CreateAddressDto)
  address?: CreateAddressDto;

  @IsString()
  @IsNotEmpty()
  storeId: string;
}
