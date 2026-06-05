import { IsString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { AiAgentLanguage, AiAgentTone } from '../entities/ai-agent.entity';

export class CreateAiAgentDto {
  @IsString()
  name: string;

  @IsUUID()
  storeId: string;

  @IsEnum(AiAgentLanguage)
  @IsOptional()
  language?: AiAgentLanguage;

  @IsString()
  @IsOptional()
  firstMessage?: string;

  @IsEnum(AiAgentTone)
  @IsOptional()
  tone?: AiAgentTone;

  @IsString()
  @IsOptional()
  whatsappNumber?: string;

  @IsOptional()
  voiceEnabled?: boolean;

  @IsString()
  @IsOptional()
  voiceId?: string;
}
