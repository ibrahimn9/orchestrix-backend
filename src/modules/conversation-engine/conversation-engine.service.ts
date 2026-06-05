import {
  Injectable,
  Logger,
  OnModuleInit,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatOpenAI } from '@langchain/openai';
import { HumanMessage, BaseMessage } from '@langchain/core/messages';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { buildConversationGraph } from './graph/conversation.graph';
import { OrdersService } from '../orders/orders.service';
import { CustomersService } from '../customers/customers.service';
import { ProductsService } from '../products/products.service';
import { StoresService } from '../stores/stores.service';
import { AiAgentsService } from '../ai-agents/ai-agents.service';
import { ShopifyService } from '../shopify/shopify.service';
import { initTracing, buildTraceConfig } from './tracing';
import { ConversationContext } from './graph/context';
import { Conversation } from './entities/conversation.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { AdminConfigService } from '../admin/admin-config.service';

@Injectable()
export class ConversationEngineService implements OnModuleInit {
  private readonly logger = new Logger(ConversationEngineService.name);
  private graph = buildConversationGraph();
  private llm: ChatOpenAI;

  constructor(
    private readonly configService: ConfigService,
    private readonly ordersService: OrdersService,
    private readonly customersService: CustomersService,
    private readonly productsService: ProductsService,
    private readonly storesService: StoresService,
    private readonly aiAgentsService: AiAgentsService,
    private readonly shopifyService: ShopifyService,
    @InjectRepository(Conversation)
    private readonly conversationRepository: Repository<Conversation>,
    private readonly adminConfigService: AdminConfigService,
  ) {}

  async onModuleInit() {
    initTracing();
    await this.refreshLlm();
  }

  async refreshLlm() {
    const config = await this.adminConfigService.getLlmConfig();
    this.logger.log(`Refreshing LLM with provider: ${config.provider}, model: ${config.model}`);
    
    if (config.provider === 'ollama') {
      this.llm = new ChatOpenAI({
        apiKey: 'ollama',
        model: config.model,
        temperature: 0,
        configuration: {
          baseURL: config.baseURL || 'http://localhost:11434/v1',
        },
      });
    } else {
      this.llm = new ChatOpenAI({
        apiKey: this.configService.get('OPENAI_API_KEY'),
        model: config.model || 'gpt-4o-mini',
        temperature: 0,
      });
    }
  }

  // this.llm = new ChatOpenAI({
  //     apiKey: this.configService.get('GROQ_API_KEY'),
  //     model: 'llama-3.3-70b-versatile',
  //     temperature: 0,
  //     configuration: {
  //       baseURL: 'https://api.groq.com/openai/v1',
  //     },
  //   });
  
  // this.llm = new ChatOpenAI({
  //     apiKey: 'ollama',
  //     model: 'ssfdre38/gemma4-turbo',
  //     temperature: 0,
  //     configuration: {
  //       baseURL: 'http://31.97.178.219:11434/v1',
  //     },
  //   });


  private debugLog(message: string, data?: any) {
    if (this.configService.get('NODE_ENV') === 'development') {
      this.logger.log(
        `[CHAT_DEBUG] ${message}${data ? ': ' + JSON.stringify(data, null, 2) : ''}`,
      );
    }
  }

  async processMessage(dto: {
    message: string;
    sessionId: string;
    storeId: string;
    isImageSearch?: boolean;
    imageQuery?: string;
    forcePhase?: string;
  }): Promise<{ responseText: string; phase: string; sessionId: string }> {
    const { message, sessionId, storeId, isImageSearch, imageQuery, forcePhase } = dto;

    this.debugLog(`Incoming message (session: ${sessionId})`, { message });

    // Load dependencies
    const store = await this.storesService.findOne(storeId);
    const agent = await this.aiAgentsService.findByStore(storeId, store.owner);

    if (!agent) {
      throw new Error(`AI Agent not found for store ${storeId}`);
    }

    // Fetch all prompt overrides
    const promptOverrides = await this.adminConfigService.getAllPrompts();

    const configurable: ConversationContext = {
      llm: this.llm,
      store,
      agent,
      ordersService: this.ordersService,
      customersService: this.customersService,
      productsService: this.productsService,
      shopifyService: this.shopifyService,
      sessionId,
      storeId,
      debugLog: (msg, data) => this.debugLog(msg, data),
      isImageSearch,
      imageQuery,
      promptOverrides,
    };

    // Build tracing config
    const traceConfig = buildTraceConfig({
      sessionId,
      storeId,
      phase: 'active', // Will be updated by state
    });

    try {
      const result = await this.graph.invoke(
        {
          messages: message ? [new HumanMessage(message)] : [],
          currentPhase: forcePhase || (isImageSearch ? 'initialization' : undefined),
        } as any,
        {
          configurable: {
            ...configurable,
            thread_id: sessionId,
          },
          recursionLimit: 50,
          // ...traceConfig
        },
      );

      this.debugLog(`Graph result (session: ${sessionId})`, {
        phase: result.currentPhase,
        responseText: result.responseText,
        cartCount: result.cart?.length || 0,
        cartItems:
          result.cart?.map((item) => ({
            productId: item.productId,
            qty: item.quantity,
          })) || [],
        customerId: result.customerId,
        hasCart: !!result.cart,
        cartType: typeof result.cart,
      });

      // Save conversation state asynchronously (don't block response)
      this.saveConversation(sessionId, storeId, result).catch((err) =>
        this.logger.error(`Async save failed: ${err.message}`),
      );

      return {
        responseText: result.responseText,
        phase: result.currentPhase,
        sessionId: sessionId,
      };
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error(`Graph execution error: ${err.message}`, err.stack);
      return {
        responseText:
          "I'm sorry, I encountered an internal error. Please try again later.",
        phase: 'error',
        sessionId,
      };
    }
  }

  private async saveConversation(
    sessionId: string,
    storeId: string,
    state: any,
  ) {
    try {
      this.debugLog(`Saving state for session: ${sessionId}`, {
        phase: state.currentPhase,
        msgCount: state.messages?.length,
      });
      const messages = state.messages.map((m: BaseMessage) => ({
        role: m._getType(),
        content: m.content,
        timestamp: new Date().toISOString(),
      }));

      let conversation = await this.conversationRepository.findOne({
        where: { sessionId, storeId },
      });

      let isNewOrder = false;
      if (!conversation) {
        conversation = this.conversationRepository.create({
          sessionId,
          storeId,
          messages,
        });
        // New unique conversation session - Non-blocking
        this.aiAgentsService
          .recordStats(storeId, { conversations: 1 })
          .catch((e) =>
            this.logger.error(
              `Failed to record conversation stat: ${e.message}`,
            ),
          );
      } else {
        // Check if an order was just added
        if (state.createdOrderId && !conversation.orderId) {
          isNewOrder = true;
        }
        conversation.messages = messages;
      }

      if (state.customerId) conversation.customerId = state.customerId;
      if (state.createdOrderId) conversation.orderId = state.createdOrderId;

      const savedConv = await this.conversationRepository.save(conversation);

      if (isNewOrder) {
        this.aiAgentsService
          .recordStats(storeId, { orders: 1 })
          .catch((e) =>
            this.logger.error(`Failed to record order stat: ${e.message}`),
          );
      }

      // If we have an order, link it back (as requested: "order will have conversation id")
      if (savedConv.orderId) {
        const store = await this.storesService.findOne(storeId);
        await this.ordersService.update(
          savedConv.orderId,
          {
            conversationId: savedConv.id,
          } as any,
          store.owner,
        );
      }
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      this.logger.error(`Failed to save conversation: ${err.message}`);
    }
  }

  async findAll(
    user: User, 
    storeId?: string,
    page?: number,
    limit?: number,
  ): Promise<{ items: Conversation[]; total: number; page: number; limit: number } | Conversation[]> {
    const query = this.conversationRepository
      .createQueryBuilder('conv')
      .leftJoinAndSelect('conv.customer', 'customer')
      .leftJoinAndSelect('conv.order', 'order')
      .leftJoinAndSelect('conv.store', 'store')
      .leftJoin('store.owner', 'owner')
      .orderBy('conv.updatedAt', 'DESC');

    // Apply storeId filter if provided
    if (storeId) {
      query.andWhere('conv.storeId = :storeId', { storeId });
    }

    // Apply RBAC filters
    if (user.role === UserRole.STORE_OWNER) {
      query.andWhere('owner.id = :ownerId', { ownerId: user.id });
    } else if (user.role === UserRole.OPERATOR) {
      const opStore = await this.storesService.findByOperator(user);
      if (opStore) {
        query.andWhere('conv.storeId = :storeId', { storeId: opStore.id });
      } else {
        return (page !== undefined && limit !== undefined)
          ? { items: [], total: 0, page, limit }
          : [];
      }
    }

    if (page === undefined || limit === undefined) {
      return query.getMany();
    }

    const total = await query.getCount();
    const items = await query
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return { items, total, page, limit };
  }

  async getConversation(id: string, user: User) {
    const conversation = await this.conversationRepository.findOne({
      where: { id },
      relations: ['store', 'store.owner'],
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    if (
      user.role === UserRole.STORE_OWNER &&
      conversation.store.owner.id !== user.id
    ) {
      throw new ForbiddenException(
        'You do not have access to this conversation',
      );
    }

    return conversation;
  }

  async findConversationsByStore(storeId: string) {
    return this.conversationRepository.find({
      where: { storeId },
      relations: ['customer', 'order'],
      order: { updatedAt: 'DESC' },
    });
  }
}
