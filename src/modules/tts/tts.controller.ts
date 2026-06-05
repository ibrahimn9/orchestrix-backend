import { Controller, Get, Query, Res } from '@nestjs/common';
import * as express from 'express';
import { TtsService } from './tts.service';
import OpenAI from 'openai';

@Controller('tts')
export class TtsController {
  constructor(private readonly ttsService: TtsService) {}

  @Get('preview')
  async previewVoice(
    @Query('voice') voice: string = 'nova',
    @Res() res: express.Response
  ) {
    // Fixed preview text in English for clear voice testing
    const previewText = `Hello! I am your AI assistant. How can I help you today?`;

    try {
      const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
      const mp3 = await openai.audio.speech.create({
        model: 'tts-1',
        voice: voice as any,
        input: previewText,
      });

      const buffer = Buffer.from(await mp3.arrayBuffer());
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', buffer.length);
      res.send(buffer);
    } catch (error) {
      res.status(500).json({ error: 'Failed to generate voice preview' });
    }
  }
}
