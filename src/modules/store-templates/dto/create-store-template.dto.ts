import { IsEnum, IsOptional, IsString, IsObject, IsBoolean } from 'class-validator';
import { TemplateType } from '../entities/store-template.entity';

export class CreateStoreTemplateDto {
  @IsEnum(TemplateType)
  type: TemplateType;

  @IsString()
  @IsOptional()
  templateId?: string;

  @IsObject()
  config: any;

  @IsObject()
  @IsOptional()
  aiAnswers?: any;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
