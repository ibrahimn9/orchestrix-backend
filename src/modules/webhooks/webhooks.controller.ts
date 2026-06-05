import { Controller, Get, Post, Body, Query, Res, HttpCode, ForbiddenException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WebhooksService } from './webhooks.service';
import * as express from 'express';

@Controller('webhook')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly webhooksService: WebhooksService,
  ) {}

  @Get('whatsapp')
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: express.Response,
  ) {
    const verifyToken = this.configService.get<string>('WEBHOOK_TOKEN');
    
    this.logger.log(`Received verification request: mode=${mode}, token=${token}, challenge=${challenge}`);

    if (mode === 'subscribe' && token === verifyToken) {
      this.logger.log('Webhook verified successfully');
      // Meta expects the challenge returned as a plain integer, not JSON
      return res.status(200).send(challenge);
    }
    
    this.logger.error('Webhook verification failed: token mismatch');
    return res.status(403).send('Verification failed');
  }

  @Post('whatsapp')
  @HttpCode(200)
  async handleWebhook(@Body() body: any) {
    this.logger.log(`Received webhook POST: ${JSON.stringify(body).substring(0, 500)}`);
    
    // Basic validation to ensure it's a WhatsApp event
    if (body.object === 'whatsapp_business_account') {
      // Process asynchronously - respond to Meta immediately
      this.webhooksService.handleWebhook(body).catch(err => {
        this.logger.error(`Error processing webhook: ${err.message}`);
      });
      return { status: 'received' };
    }
    
    this.logger.warn(`Ignored webhook with object: ${body.object}`);
    return { status: 'ignored' };
  }
}
