import { IsString, IsIn, IsUUID, IsObject } from 'class-validator';

export class ActivateManualTemplateDto {
  @IsUUID()
  storeId: string;

  // The config the seller built in the visual editor.
  @IsObject()
  config: any;

  @IsString()
  @IsIn(['en', 'fr', 'ar'])
  defaultLanguage: 'en' | 'fr' | 'ar';
}
