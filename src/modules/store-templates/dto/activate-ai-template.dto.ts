import { IsString, IsIn, IsUUID, IsObject, IsOptional } from 'class-validator';

export class ActivateAiTemplateDto {
  @IsUUID()
  storeId: string;

  // The AI-generated config the seller approved in the preview.
  @IsObject()
  config: any;

  // Original onboarding answers, saved alongside the config.
  @IsOptional()
  @IsObject()
  aiAnswers?: any;

  @IsString()
  @IsIn(['en', 'fr', 'ar'])
  defaultLanguage: 'en' | 'fr' | 'ar';
}
