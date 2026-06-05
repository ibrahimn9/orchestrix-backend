import { IsString, IsIn, IsUUID } from 'class-validator';

export class ActivateTemplateDto {
  @IsUUID()
  storeId: string;

  @IsString()
  presetId: string;

  @IsIn(['en', 'fr', 'ar'])
  defaultLanguage: 'en' | 'fr' | 'ar';
}
