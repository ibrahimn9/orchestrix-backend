import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class SaveThemeDto {
  // Full config from the visual editor (validated with the theme schema).
  @IsObject()
  config: any;

  @IsOptional()
  @IsIn(['en', 'fr', 'ar'])
  defaultLanguage?: 'en' | 'fr' | 'ar';

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name?: string;
}
