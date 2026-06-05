import { IsBoolean, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString } from 'class-validator';
import { Transform, Type, Expose } from 'class-transformer';

export class CreateVariantDto {
  @Expose()
  @IsObject()
  @IsNotEmpty()
  characteristics: Record<string, any>;

  @Expose()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? undefined : num;
  })
  @IsNumber()
  @IsNotEmpty()
  price: number;

  @Expose()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : num;
  })
  @IsNumber()
  @IsNotEmpty()
  quantity: number;

  @Expose()
  @IsString()
  @IsOptional()
  img?: string;

  @Expose()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  @IsOptional()
  available?: boolean;
}
