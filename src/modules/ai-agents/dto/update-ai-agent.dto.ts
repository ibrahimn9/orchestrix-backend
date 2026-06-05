import { PartialType } from '@nestjs/mapped-types';
import { CreateAiAgentDto } from './create-ai-agent.dto';
import { IsEnum, IsOptional } from 'class-validator';
import { AiAgentStatus } from '../entities/ai-agent.entity';

export class UpdateAiAgentDto extends PartialType(CreateAiAgentDto) {
  @IsEnum(AiAgentStatus)
  @IsOptional()
  status?: AiAgentStatus;
}
