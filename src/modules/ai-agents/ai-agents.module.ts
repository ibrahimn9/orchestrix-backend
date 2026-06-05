import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiAgentsService } from './ai-agents.service';
import { AiAgentsController } from './ai-agents.controller';
import { AiAgent } from './entities/ai-agent.entity';
import { Store } from '../stores/entities/store.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AiAgent, Store])],
  controllers: [AiAgentsController],
  providers: [AiAgentsService],
  exports: [AiAgentsService]
})
export class AiAgentsModule {}
