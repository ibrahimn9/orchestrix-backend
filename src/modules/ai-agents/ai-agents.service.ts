import { Injectable, NotFoundException, ForbiddenException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateAiAgentDto } from './dto/create-ai-agent.dto';
import { UpdateAiAgentDto } from './dto/update-ai-agent.dto';
import { AiAgent } from './entities/ai-agent.entity';
import { Store } from '../stores/entities/store.entity';
import { User, UserRole } from '../users/entities/user.entity';

@Injectable()
export class AiAgentsService {
  constructor(
    @InjectRepository(AiAgent)
    private aiAgentsRepository: Repository<AiAgent>,
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
  ) { }

  private async checkStoreAccess(storeId: string, user: User) {
    const store = await this.storesRepository.findOne({
      where: { id: storeId },
      relations: ['owner', 'operators']
    });

    if (!store) {
      throw new NotFoundException('Store not found');
    }

    if (user.role === UserRole.STORE_OWNER && store.owner.id !== user.id) {
      throw new ForbiddenException('You do not own this store');
    }

    if (user.role === UserRole.OPERATOR) {
      const isOperator = store.operators.some(op => op.id === user.id);
      if (!isOperator) {
        throw new ForbiddenException('You are not assigned to this store');
      }
    }

    return store;
  }

  async create(createAiAgentDto: CreateAiAgentDto, user: User) {
    const store = await this.checkStoreAccess(createAiAgentDto.storeId, user);

    // Check if store already has an AI agent
    const existingAgent = await this.aiAgentsRepository.findOne({
      where: { store: { id: store.id } }
    });

    if (existingAgent) {
      throw new ConflictException('This store already has an AI Agent assigned');
    }

    const aiAgent = this.aiAgentsRepository.create({
      ...createAiAgentDto,
      store
    });

    return await this.aiAgentsRepository.save(aiAgent);
  }

  async findByStore(storeId: string, user: User) {
    await this.checkStoreAccess(storeId, user);

    const aiAgent = await this.aiAgentsRepository.findOne({
      where: { store: { id: storeId } },
      relations: ['store']
    });

    if (!aiAgent) {
      throw new NotFoundException('AI Agent not found for this store');
    }

    return aiAgent;
  }

  async update(id: string, updateAiAgentDto: UpdateAiAgentDto, user: User) {
    const aiAgent = await this.aiAgentsRepository.findOne({
      where: { id },
      relations: ['store']
    });

    if (!aiAgent) {
      throw new NotFoundException('AI Agent not found');
    }

    await this.checkStoreAccess(aiAgent.store.id, user);

    Object.assign(aiAgent, updateAiAgentDto);
    return await this.aiAgentsRepository.save(aiAgent);
  }

  async remove(id: string, user: User) {
    const aiAgent = await this.aiAgentsRepository.findOne({
      where: { id },
      relations: ['store']
    });

    if (!aiAgent) {
      throw new NotFoundException('AI Agent not found');
    }

    await this.checkStoreAccess(aiAgent.store.id, user);

    return await this.aiAgentsRepository.remove(aiAgent);
  }

  async recordStats(storeId: string, delta: { conversations?: number; orders?: number }) {
    const aiAgent = await this.aiAgentsRepository.findOne({
      where: { store: { id: storeId } }
    });

    if (!aiAgent) return;

    if (delta.conversations) aiAgent.totalConversations += delta.conversations;
    if (delta.orders) aiAgent.totalOrdersGenerated += delta.orders;

    if (aiAgent.totalConversations > 0) {
      aiAgent.successRate = Number(((aiAgent.totalOrdersGenerated / aiAgent.totalConversations) * 100).toFixed(2));
    }

    await this.aiAgentsRepository.save(aiAgent);
  }

  async findByWhatsappNumber(whatsappNumber: string) {
    // We try to match with and without the '+' prefix as a safety measure
    const cleanNumber = whatsappNumber.startsWith('+') ? whatsappNumber : `+${whatsappNumber}`;
    const rawNumber = whatsappNumber.startsWith('+') ? whatsappNumber.substring(1) : whatsappNumber;

    return await this.aiAgentsRepository.findOne({
      where: [
        { whatsappNumber: cleanNumber },
        { whatsappNumber: rawNumber }
      ],
      relations: ['store', 'store.owner']
    });
  }
}

