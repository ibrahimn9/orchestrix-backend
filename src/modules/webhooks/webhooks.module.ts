import { Module } from '@nestjs/common';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';
import { ConversationEngineModule } from '../conversation-engine/conversation-engine.module';
import { AiAgentsModule } from '../ai-agents/ai-agents.module';

@Module({
  imports: [ConversationEngineModule, AiAgentsModule],
  controllers: [WebhooksController],
  providers: [WebhooksService],
  exports: [WebhooksService],
})
export class WebhooksModule {}
