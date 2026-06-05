import { IsUUID } from 'class-validator';

export class RecordVisitDto {
  @IsUUID()
  storeId: string;
}

export class RecordProductViewDto {
  @IsUUID()
  storeId: string;

  @IsUUID()
  productId: string;
}
