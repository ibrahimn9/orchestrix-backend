import { Controller, Post, Body, Get, Query, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ConversationEngineService } from './conversation-engine.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';

@Controller('conversation')
@UseGuards(JwtAuthGuard)
export class ConversationEngineController {
  constructor(private readonly conversationService: ConversationEngineService) {}

  @Post('message')
  async sendMessage(
    @Body() dto: {
      message: string;
      sessionId: string;
      storeId: string;
    }
  ) {
    return this.conversationService.processMessage(dto);
  }

  @Get()
  findAll(
    @GetUser() user: User, 
    @Query('storeId') storeId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.conversationService.findAll(
      user, 
      storeId,
      page ? Number(page) : 1,
      limit ? Number(limit) : 10
    );
  }

  @Get(':id')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: User,
  ) {
    return this.conversationService.getConversation(id, user);
  }
}
