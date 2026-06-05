import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';
import { TwilioModule } from './twilio.module';
import { ConversationEngineModule } from '../conversation-engine/conversation-engine.module';
import { AiAgentsModule } from '../ai-agents/ai-agents.module';
import { TtsModule } from '../tts/tts.module';
import { WhatsappUsage } from './entities/whatsapp-usage.entity';
import { WhatsappUsageService } from './whatsapp-usage.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([WhatsappUsage]),
    ConversationEngineModule, 
    AiAgentsModule, 
    TwilioModule, 
    TtsModule
  ],
  controllers: [WhatsappController],
  providers: [WhatsappService, WhatsappUsageService],
  exports: [WhatsappService, TwilioModule],
})
export class WhatsappModule {}
