import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Twilio } from 'twilio';

@Injectable()
export class TwilioService {
  private readonly logger = new Logger(TwilioService.name);
  private client: Twilio;

  constructor(private readonly configService: ConfigService) {
    const accountSid = this.configService.get('TWILIO_ACCOUNT_SID');
    const authToken = this.configService.get('TWILIO_AUTH_TOKEN');
    this.client = new Twilio(accountSid, authToken);
  }

  async sendOutbound(to: string, body: string, mediaUrl?: string[]) {
    const from = this.configService.get('TWILIO_WHATSAPP_NUMBER');
    try {
      const message = await this.client.messages.create({
        body,
        from,
        to: to.startsWith('whatsapp:') ? to : `whatsapp:${to}`,
        mediaUrl,
      });
      this.logger.log(`Message sent to ${to}: ${message.sid}${mediaUrl ? ` (with media: ${mediaUrl.join(', ')})` : ''}`);
      return message;
    } catch (error) {
      this.logger.error(`Error sending outbound message to ${to}`, error);
      throw error;
    }
  }
}
