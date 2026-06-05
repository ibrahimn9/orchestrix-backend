import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConversationEngineService } from '../conversation-engine/conversation-engine.service';
import { AiAgentsService } from '../ai-agents/ai-agents.service';

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly conversationService: ConversationEngineService,
    private readonly aiAgentsService: AiAgentsService,
  ) {}

  async handleWebhook(body: any) {
    const entry = body.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;

    this.logger.log(`Webhook value field: ${value?.field || 'unknown'}`);
    this.logger.log(`Metadata: ${JSON.stringify(value?.metadata)}`);
    this.logger.log(`Messages count: ${value?.messages?.length || 0}`);
    this.logger.log(`Statuses count: ${value?.statuses?.length || 0}`);
    
    if (!value?.messages) {
      this.logger.log('No messages in webhook payload (might be a status update)');
      return { status: 'no_messages' };
    }

    for (const message of value.messages) {
      const customerNumber = message.from;
      const businessNumber = value.metadata?.display_phone_number;
      const messageText = message.text?.body;

      this.logger.log(`Message type: ${message.type}, from: ${customerNumber}, business: ${businessNumber}`);

      if (!messageText) {
        this.logger.warn(`Received non-text message (type: ${message.type}) from ${customerNumber}`);
        continue;
      }

      this.logger.log(`WhatsApp: ${customerNumber} -> ${businessNumber}: "${messageText}"`);

      // 1. Find the agent/store associated with this business number
      const agent = await this.aiAgentsService.findByWhatsappNumber(businessNumber);
      
      if (!agent) {
        this.logger.error(`No AI Agent found for WhatsApp number: ${businessNumber}`);
        continue;
      }

      this.logger.log(`Matched agent "${agent.name}" for store ${agent.storeId}`);

      // 2. Process message with LangGraph
      // We use customerNumber as sessionId to persist state across messages
      const result = await this.conversationService.processMessage({
        message: messageText,
        sessionId: `wa_${customerNumber}`,
        storeId: agent.storeId
      });

      this.logger.log(`AI response (phase: ${result.phase}): "${result.responseText.substring(0, 100)}..."`);

      // 3. Send response back to WhatsApp
      await this.sendWhatsAppMessage(customerNumber, result.responseText);
    }

    return { status: 'success' };
  }

  private async sendWhatsAppMessage(to: string, text: string) {
    const accessToken = this.configService.get('ACCESS_TOKEN');
    const phoneNumberId = this.configService.get('PHONE_NUMBER_ID');
    const url = `https://graph.facebook.com/v25.0/${phoneNumberId}/messages`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: to,
          type: 'text',
          text: { body: text },
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        this.logger.error('Failed to send WhatsApp message', data);
      } else {
        this.logger.log(`Successfully sent response to ${to}`);
      }
    } catch (error) {
      this.logger.error('Error calling WhatsApp API', error);
    }
  }
}
