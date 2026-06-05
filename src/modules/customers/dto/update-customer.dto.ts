import { PartialType } from '@nestjs/mapped-types';
import { CreateCustomerDto } from './create-customer.dto';
import { IsInt, IsNumber, IsOptional, Min } from 'class-validator';

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {}

export class UpdateCustomerStatsDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  totalOrders?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalSpent?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  totalReturns?: number;
}
