import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);

  constructor(private readonly configService: ConfigService) {}

  async generateSpeech(text: string, voiceId: string = 'nova'): Promise<string> {
    const openai = new OpenAI({ apiKey: this.configService.get('OPENAI_API_KEY') });

    // Generate unique filename
    const hash = crypto.randomBytes(8).toString('hex');
    const filename = `voice_${hash}.mp3`;
    const audioDir = path.join(process.cwd(), 'uploads', 'audio');
    const filePath = path.join(audioDir, filename);

    // Create directory if not exists
    if (!fs.existsSync(audioDir)) {
      fs.mkdirSync(audioDir, { recursive: true });
    }

    this.logger.log(`Generating TTS audio: voice=${voiceId} textLength=${text.length}`);

    try {
      const mp3 = await openai.audio.speech.create({
        model: 'tts-1',
        voice: voiceId as any,
        input: text,
      });

      const buffer = Buffer.from(await mp3.arrayBuffer());
      fs.writeFileSync(filePath, buffer);

      this.logger.log(`TTS audio saved: ${filename}`);

      // Return the public path
      return `/uploads/audio/${filename}`;
    } catch (error) {
      this.logger.error(`Error generating TTS: ${error.message}`);
      throw error;
    }
  }

  // Clean up old audio files (call this periodically to save disk space)
  cleanOldAudioFiles(maxAgeMinutes: number = 30): void {
    const audioDir = path.join(process.cwd(), 'uploads', 'audio');
    if (!fs.existsSync(audioDir)) return;

    try {
      const files = fs.readdirSync(audioDir);
      const now = Date.now();

      files.forEach(file => {
        const filePath = path.join(audioDir, file);
        const stats = fs.statSync(filePath);
        const ageMinutes = (now - stats.mtimeMs) / 1000 / 60;
        if (ageMinutes > maxAgeMinutes) {
          fs.unlinkSync(filePath);
          this.logger.log(`Deleted old audio file: ${file}`);
        }
      });
    } catch (error) {
      this.logger.error(`Error cleaning old audio files: ${error.message}`);
    }
  }
}
