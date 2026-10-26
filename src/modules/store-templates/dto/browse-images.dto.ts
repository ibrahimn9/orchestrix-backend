import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { IMAGE_SECTORS } from '../ai/template-image-library';
import type { ImageRole, ImageSector } from '../ai/template-image-library';

export class BrowseImagesDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @IsIn(IMAGE_SECTORS)
  sector?: ImageSector;

  @IsOptional()
  @IsIn(['hero', 'banner', 'editorial', 'about'])
  role?: ImageRole;
}
