import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Sends transactional email over SMTP (SMTP_HOST / SMTP_PORT / SMTP_SECURE /
 * SMTP_USER / SMTP_PASS / MAIL_FROM). Without SMTP config nothing is sent and `send`
 * returns false, so callers can fall back (e.g. show the invite link to copy).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly from: string;

  constructor(config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    const port = Number(config.get<string>('SMTP_PORT') || 587);
    const user = config.get<string>('SMTP_USER');
    this.from = config.get<string>('MAIL_FROM') || (user ? `Orfaro <${user}>` : 'Orfaro <no-reply@orfaro.ai>');
    this.transporter = host
      ? nodemailer.createTransport({
          host,
          port,
          // SMTP_SECURE=true for implicit TLS (port 465); 587 upgrades with STARTTLS
          secure: config.get<string>('SMTP_SECURE') ? config.get<string>('SMTP_SECURE') === 'true' : port === 465,
          auth: user ? { user, pass: config.get<string>('SMTP_PASS') } : undefined,
        })
      : null;
    if (!this.transporter) {
      this.logger.warn('SMTP is not configured: emails will not be sent (invite links can still be copied).');
    }
  }

  get enabled() {
    return !!this.transporter;
  }

  async send(message: MailMessage): Promise<boolean> {
    if (!this.transporter) return false;
    try {
      await this.transporter.sendMail({ from: this.from, ...message });
      return true;
    } catch (error) {
      this.logger.error(`Failed to send "${message.subject}" to ${message.to}: ${(error as Error).message}`);
      return false;
    }
  }
}
