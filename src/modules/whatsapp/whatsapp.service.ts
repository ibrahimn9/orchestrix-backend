import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConversationEngineService } from '../conversation-engine/conversation-engine.service';
import { AiAgentsService } from '../ai-agents/ai-agents.service';
import { TwilioService } from './twilio.service';
import { TtsService } from '../tts/tts.service';
import { WhatsappUsageService } from './whatsapp-usage.service';
import { HumanMessage } from '@langchain/core/messages';
import { ChatOpenAI } from '@langchain/openai';
import OpenAI from 'openai';
import axios from 'axios';
import * as https from 'https';

// Force IPv4 — IPv6 to Twilio's CloudFront CDN times out from Algeria
const ipv4Agent = new https.Agent({ family: 4 });

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);
  private history = new Map<string, string[]>();

  constructor(
    private readonly configService: ConfigService,
    private readonly conversationService: ConversationEngineService,
    private readonly aiAgentsService: AiAgentsService,
    private readonly twilioService: TwilioService,
    private readonly ttsService: TtsService,
    private readonly whatsappUsageService: WhatsappUsageService,
  ) { }

  private async downloadAndBase64Image(url: string): Promise<string> {
    const accountSid = this.configService.get('TWILIO_ACCOUNT_SID');
    const authToken = this.configService.get('TWILIO_AUTH_TOKEN');

    this.logger.log(`Downloading media from Twilio: ${url}`);

    try {
      const response = await axios.get(url, {
        auth: { username: accountSid, password: authToken },
        responseType: 'arraybuffer',
        timeout: 30000,
        maxRedirects: 5,
        httpsAgent: ipv4Agent,
      });

      const buffer = Buffer.from(response.data);
      return buffer.toString('base64');
    } catch (error) {
      this.logger.error('Error downloading image from Twilio', error);
      throw error;
    }
  }

  private async analyzeImageWithVision(base64Image: string): Promise<string> {
    const visionModel = new ChatOpenAI({
      apiKey: this.configService.get('OPENAI_API_KEY'),
      model: 'gpt-4o-mini',
      temperature: 0,
    });

    const prompt = "Analyze this product image and return ONLY a single search query string with the product name, brand, color and key details. No formatting, no labels, just the raw search query. Example output: Red Nike Air Max 270 white sole";

    try {
      this.logger.log('Sending image to gpt-4o-mini vision...');
      const message = new HumanMessage({
        content: [
          { type: 'text', text: prompt },
          {
            type: 'image_url',
            image_url: { url: `data:image/jpeg;base64,${base64Image}` }
          },
        ],
      });

      const response = await visionModel.invoke([message]);
      let result = typeof response.content === 'string' ? response.content : '';

      // Cleanup any labels that might still be included (e.g., "Search Query String: ...")
      result = result.replace(/^(Search Query String:|Search Query:|Query:)\s*/i, '').trim();
      result = result.replace(/^["']|["']$/g, ''); // Remove quotes if present

      this.logger.log(`Vision analysis result (cleaned): ${result}`);
      return result;
    } catch (error) {
      this.logger.error('Error analyzing image with vision', error);
      throw error;
    }
  }

  private async transcribeAudio(url: string): Promise<string> {
    const accountSid = this.configService.get('TWILIO_ACCOUNT_SID');
    const authToken = this.configService.get('TWILIO_AUTH_TOKEN');

    this.logger.log(`Downloading audio from Twilio: ${url}`);

    const response = await axios.get(url, {
      auth: { username: accountSid, password: authToken },
      responseType: 'arraybuffer',
      timeout: 30000,
      maxRedirects: 5,
      httpsAgent: ipv4Agent,
    });

    const buffer = Buffer.from(response.data);

    // Create a File object from the buffer — required by OpenAI SDK
    const file = new File([new Uint8Array(buffer)], 'audio.ogg', { type: 'audio/ogg' });

    const openai = new OpenAI({ apiKey: this.configService.get('OPENAI_API_KEY') });

    this.logger.log('Sending audio to Whisper for transcription...');
    const transcription = await openai.audio.transcriptions.create({
      file,
      model: 'whisper-1',
    });

    this.logger.log(`Whisper transcription result: ${transcription.text}`);
    return transcription.text;
  }

  async handleIncoming(from: string, body: string, mediaUrl?: string, mediaContentType?: string) {
    this.logger.log(`Received message from ${from}: ${body || '[Image]'}`);

    // Standardize the 'from' number (remove 'whatsapp:' prefix for session lookup if needed)
    const userId = from.replace('whatsapp:', '');

    // For Twilio Sandbox, we use a fixed store/agent for now as it's a shared number
    // In production, you'd map the Twilio number to a specific store
    const twilioNumber = this.configService.get<string>('TWILIO_WHATSAPP_NUMBER');

    if (!twilioNumber) {
      this.logger.error('TWILIO_WHATSAPP_NUMBER is not defined in environment variables');
      return "I'm sorry, the service is not correctly configured.";
    }

    // Find agent by Twilio number (or use default for sandbox)
    const agent = await this.aiAgentsService.findByWhatsappNumber(twilioNumber.replace('whatsapp:', ''));

    if (!agent) {
      this.logger.error(`No AI Agent found for Twilio number: ${twilioNumber}`);
    }

    const storeId = agent?.storeId || 'default-store';

    // Check daily limit for real WhatsApp users
    const usageCheck = await this.whatsappUsageService.checkAndIncrement(from);
    
    if (!usageCheck.allowed) {
      if (usageCheck.isFirstTimeExceeded) {
        const limitMessage = agent?.language === 'arabic' 
          ? "لقد تجاوزت الحد اليومي للرسائل. يرجى العودة غداً للتواصل معنا. شكراً لتفهمك!"
          : agent?.language === 'french'
            ? "Vous avez dépassé la limite quotidienne de messages. Veuillez revenir demain pour nous contacter. Merci de votre compréhension !"
            : "You have exceeded the daily message limit. Please return tomorrow to contact us. Thank you for your understanding!";
        
        await this.twilioService.sendOutbound(from, limitMessage);
        return limitMessage;
      }
      
      // Silent ignore for subsequent messages after limit hit
      return "Limit exceeded (silent)";
    }

    // Update local history
    if (!this.history.has(userId)) {
      this.history.set(userId, []);
    }
    const userHistory = this.history.get(userId)!;

    let processedMessage = body;
    let isImage = false;
    let isVoice = false;
    let imageQuery: string | undefined;

    // Clean up old audio files older than 30 mins to save space
    this.ttsService.cleanOldAudioFiles(30);

    if (mediaUrl) {
      const contentType = mediaContentType || '';
      this.logger.log(`[MEDIA] url=${mediaUrl} contentType="${contentType || 'MISSING'}"`);

      try {
        if (contentType.includes('audio') || contentType.includes('ogg')) {
          this.logger.log(`[MEDIA] Branch: AUDIO`);
          processedMessage = await this.transcribeAudio(mediaUrl);
          const combinedMessage = body ? `${body}\n(Voice Transcription: ${processedMessage})` : processedMessage;
          isVoice = true;
          isImage = false;
          userHistory.push(`User: ${combinedMessage}`);
          processedMessage = combinedMessage;
        } else {
          // Default to image for anything else (image or missing content type)
          this.logger.log(`[MEDIA] Branch: IMAGE (contentType="${contentType || 'defaulted'}")`);
          const base64 = await this.downloadAndBase64Image(mediaUrl);
          const visionDescription = await this.analyzeImageWithVision(base64);
          const combinedMessage = body ? `${body}\n[Image description: ${visionDescription}]` : visionDescription;
          isImage = true;
          userHistory.push(`User: ${combinedMessage}`);
          processedMessage = combinedMessage;
          imageQuery = visionDescription;
        }
      } catch (error) {
        this.logger.error('[MEDIA] Failed to process media', error);
        if (!body) return "I'm sorry, I couldn't process your message. Please try again.";
      }
    } else {
      userHistory.push(`User: ${body}`);
    }

    try {
      const result = await this.conversationService.processMessage({
        sessionId: `twilio_${userId}`,
        message: processedMessage,
        storeId: storeId,
        isImageSearch: isImage,
        imageQuery: imageQuery,
        forcePhase: isImage ? 'initialization' : undefined,
      });

      userHistory.push(`AI: ${result.responseText}`);

      // Proactive sending logic
      const responseText = result.responseText;
      const imageUrls: string[] = [];
      const publicBaseUrl = this.configService.get('PUBLIC_BASE_URL');

      const cleanedLines = responseText.split('\n').filter(line => {
        if (line.startsWith('IMAGES:')) {
          line.replace('IMAGES:', '').split(',').forEach(path => {
            const trimmedPath = path.trim();
            if (trimmedPath) {
              if (trimmedPath.startsWith('http')) {
                imageUrls.push(trimmedPath);
              } else {
                imageUrls.push(`${publicBaseUrl}${trimmedPath}`);
              }
            }
          });
          return false; // remove from text
        }
        return true;
      });
      const cleanText = cleanedLines.join('\n').trim();

      // Voice configuration
      const voiceEnabled = agent?.voiceEnabled || false;
      const voiceId = agent?.voiceId || 'nova';
      const shouldSendVoice = isVoice && voiceEnabled && cleanText;

      // Send text ONLY if we are NOT sending a voice response
      if (cleanText && !shouldSendVoice) {
        await this.twilioService.sendOutbound(from, cleanText);
      }

      // Then send images separately (may fail on ngrok free tier)
      for (const imageUrl of imageUrls) {
        try {
          await this.twilioService.sendOutbound(from, '', [imageUrl]);
        } catch (imgError) {
          this.logger.warn(`Failed to send image: ${imageUrl}`, imgError);
        }
      }

      // Send voice note if enabled
      if (shouldSendVoice) {
        try {
          this.logger.log(`[TTS] Generating voice response with voice="${voiceId}"`);
          const audioPath = await this.ttsService.generateSpeech(cleanText, voiceId);
          const audioUrl = `${this.configService.get('PUBLIC_BASE_URL')}${audioPath}`;
          this.logger.log(`[TTS] Sending audio to customer: ${audioUrl}`);
          await this.twilioService.sendOutbound(from, '', [audioUrl]);
        } catch (error) {
          this.logger.error('[TTS] Failed to generate/send voice response', error);
          // Fallback: send text if voice generation fails so the customer isn't ignored
          await this.twilioService.sendOutbound(from, cleanText);
        }
      }

      return responseText;
    } catch (error) {
      this.logger.error('Error processing message through LangGraph', error);
      return "I'm sorry, I'm having trouble processing your request right now.";
    }
  }

  async sendOutbound(to: string, body: string) {
    return this.twilioService.sendOutbound(to, body);
  }
}
