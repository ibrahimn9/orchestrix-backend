import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { AiAgentsService } from './ai-agents.service';
import { CreateAiAgentDto } from './dto/create-ai-agent.dto';
import { UpdateAiAgentDto } from './dto/update-ai-agent.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';

@Controller('ai-agents')
@UseGuards(JwtAuthGuard)
export class AiAgentsController {
  constructor(private readonly aiAgentsService: AiAgentsService) {}

  @Post()
  create(@Body() createAiAgentDto: CreateAiAgentDto, @GetUser() user: User) {
    return this.aiAgentsService.create(createAiAgentDto, user);
  }

  @Get('store/:storeId')
  findByStore(@Param('storeId', ParseUUIDPipe) storeId: string, @GetUser() user: User) {
    return this.aiAgentsService.findByStore(storeId, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string, 
    @Body() updateAiAgentDto: UpdateAiAgentDto,
    @GetUser() user: User
  ) {
    return this.aiAgentsService.update(id, updateAiAgentDto, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.aiAgentsService.remove(id, user);
  }
}
