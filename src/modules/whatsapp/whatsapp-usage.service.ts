import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WhatsappUsage } from './entities/whatsapp-usage.entity';

@Injectable()
export class WhatsappUsageService {
  private readonly logger = new Logger(WhatsappUsageService.name);
  private readonly DAILY_LIMIT = 70;

  constructor(
    @InjectRepository(WhatsappUsage)
    private readonly usageRepository: Repository<WhatsappUsage>,
  ) {}

  async checkAndIncrement(phoneNumber: string): Promise<{ allowed: boolean; remaining: number; isFirstTimeExceeded: boolean }> {
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
    
    let usage = await this.usageRepository.findOne({ where: { phoneNumber } });

    if (!usage) {
      // First time user
      usage = this.usageRepository.create({
        phoneNumber,
        messageCount: 1,
        lastMessageDate: today,
      });
      await this.usageRepository.save(usage);
      return { allowed: true, remaining: this.DAILY_LIMIT - 1, isFirstTimeExceeded: false };
    }

    if (usage.lastMessageDate !== today) {
      // New day, reset counter
      usage.messageCount = 1;
      usage.lastMessageDate = today;
      await this.usageRepository.save(usage);
      return { allowed: true, remaining: this.DAILY_LIMIT - 1, isFirstTimeExceeded: false };
    }

    if (usage.messageCount >= this.DAILY_LIMIT) {
      // Limit reached or exceeded
      const isFirstTime = usage.messageCount === this.DAILY_LIMIT;
      
      if (isFirstTime) {
        // Mark as "notified" by incrementing past the limit
        usage.messageCount += 1;
        await this.usageRepository.save(usage);
        this.logger.warn(`User ${phoneNumber} hit daily limit of ${this.DAILY_LIMIT}. Notifying once.`);
        return { allowed: false, remaining: 0, isFirstTimeExceeded: true };
      }

      // Silent block for subsequent messages
      return { allowed: false, remaining: 0, isFirstTimeExceeded: false };
    }

    // Increment counter
    usage.messageCount += 1;
    await this.usageRepository.save(usage);
    
    return { allowed: true, remaining: this.DAILY_LIMIT - usage.messageCount, isFirstTimeExceeded: false };
  }
}
