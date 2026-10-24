import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';

export class StatusConfigDto {
  // Client-side ids are ignored: configs are always recreated for the store.
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @IsNotEmpty()
  key: string;

  @IsString()
  @IsNotEmpty()
  labelEn: string;

  @IsString()
  @IsNotEmpty()
  labelFr: string;

  @IsString()
  @IsNotEmpty()
  labelAr: string;

  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{3,8}$/)
  color?: string;

  @IsOptional()
  @IsBoolean()
  isProblem?: boolean;

  @IsOptional()
  @IsBoolean()
  canTransitionFromAnywhere?: boolean;
}

export class CancellationBoundaryDto {
  // null clears the boundary (use default logic)
  @IsOptional()
  @IsInt()
  @Min(0)
  position: number | null;
}
