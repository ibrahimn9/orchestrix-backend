import { IsObject, IsOptional, IsUUID } from 'class-validator';

export class GenerateAiTemplateDto {
  // Store the template is being generated for (lets the AI use real store data).
  @IsOptional()
  @IsUUID()
  storeId?: string;

  // { sector, description, ambiance, color?, audience }
  @IsObject()
  answers: any;
}
