import { Controller, Post, Body, Res, Header, Logger } from '@nestjs/common';
import { WhatsappService } from './whatsapp.service';
import { Response } from 'express';
import * as express from 'express';
import * as twilio from 'twilio';

import { ConfigService } from '@nestjs/config';

@Controller('webhook/whatsapp')
export class WhatsappController {
  private readonly logger = new Logger(WhatsappController.name);

  constructor(
    private readonly whatsappService: WhatsappService,
    private readonly configService: ConfigService,
  ) {}

  @Post()
  @Header('Content-Type', 'text/xml')
  async handleWebhook(@Body() body: any, @Res() res: express.Response) {
    const from = body.From;
    const messageBody = body.Body;
    const numMedia = parseInt(body.NumMedia || '0', 10);
    const mediaUrl = numMedia > 0 ? body.MediaUrl0 : undefined;
    const mediaContentType = numMedia > 0 ? body.MediaContentType0 : undefined;

    const twilioNumber = this.configService.get<string>('TWILIO_WHATSAPP_NUMBER');

    if (from === twilioNumber) {
      this.logger.log('Ignoring message coming from our own Twilio number');
      return res.send(new twilio.twiml.MessagingResponse().toString());
    }

    if (!messageBody && numMedia === 0) {
      this.logger.log(`Ignoring non-message webhook from ${from} (Status update or other event)`);
      return res.send(new twilio.twiml.MessagingResponse().toString());
    }

    this.logger.log(`Incoming Twilio message: From=${from}, Body=${messageBody || '[Empty]'}, MediaUrl=${mediaUrl || 'None'}, ContentType=${mediaContentType || 'None'}`);

    await this.whatsappService.handleIncoming(from, messageBody || '', mediaUrl, mediaContentType);

    // Return empty TwiML since we use proactive sending via REST client
    res.setHeader('Content-Type', 'text/xml');
    return res.send('<Response></Response>');
  }
}
