import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Query,
  UseInterceptors,
  ClassSerializerInterceptor,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from './guards/admin.guard';
import { AdminConfigService } from './admin-config.service';
import { UsersService } from '../users/users.service';
import { StoresService } from '../stores/stores.service';
import { OrdersService } from '../orders/orders.service';
import { User, UserRole } from '../users/entities/user.entity';
import { ConversationEngineService } from '../conversation-engine/conversation-engine.service';
import { Inject, forwardRef } from '@nestjs/common';

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(
    private readonly adminConfigService: AdminConfigService,
    private readonly usersService: UsersService,
    private readonly storesService: StoresService,
    private readonly ordersService: OrdersService,
    @Inject(forwardRef(() => ConversationEngineService))
    private readonly conversationEngineService: ConversationEngineService,
  ) {}

  @Get('graph/definition')
  getGraphDefinition() {
    return {
      nodes: [
        { id: 'initialization', label: 'Initialization', type: 'entry', description: 'Loads product catalog and resets state' },
        { id: 'greeting', label: 'Greeting', type: 'response', description: 'Generates welcome response' },
        { id: 'intent_routing', label: 'Intent Routing', type: 'routing', description: 'Classifies customer goal via LLM tool call' },
        { id: 'new_order', label: 'New Order', type: 'collection', description: 'Handles product selection and cart' },
        { id: 'customer_details', label: 'Customer Details', type: 'collection', description: 'Collects name and phone' },
        { id: 'delivery_selection', label: 'Delivery Selection', type: 'collection', description: 'Handles wilaya and commune' },
        { id: 'order_review', label: 'Order Review', type: 'confirmation', description: 'Presents order summary and confirms' },
        { id: 'manage_order', label: 'Manage Order', type: 'collection', description: 'Handles order status changes' },
        { id: 'info_query', label: 'Info Query', type: 'response', description: 'Answers store info questions' },
        { id: 'farewell', label: 'Farewell', type: 'terminal', description: 'Ends the conversation gracefully' }
      ],
      edges: [
        { from: 'START', to: 'initialization' },
        { from: 'initialization', to: 'intent_routing' },
        { from: 'initialization', to: 'new_order', label: 'imageSearch' },
        { from: 'greeting', to: 'intent_routing' },
        { from: 'intent_routing', to: 'new_order' },
        { from: 'intent_routing', to: 'manage_order' },
        { from: 'intent_routing', to: 'info_query' },
        { from: 'intent_routing', to: 'farewell' },
        { from: 'new_order', to: 'customer_details' },
        { from: 'customer_details', to: 'delivery_selection' },
        { from: 'delivery_selection', to: 'order_review' },
        { from: 'order_review', to: 'END' },
        { from: 'manage_order', to: 'END' },
        { from: 'info_query', to: 'END' },
        { from: 'farewell', to: 'END' }
      ]
    };
  }

  @Get('prompts')
  async getAllPrompts() {
    const promptsRecord = await this.adminConfigService.getAllPrompts();
    return Object.entries(promptsRecord).map(([key, value]) => ({ key, value }));
  }

  @Patch('prompts/:nodeKey')
  async updatePrompt(
    @Param('nodeKey') nodeKey: string,
    @Body('value') value: string,
  ) {
    return this.adminConfigService.setConfig(`node_prompt:${nodeKey}`, value);
  }

  @Delete('prompts/:nodeKey')
  async deletePrompt(@Param('nodeKey') nodeKey: string) {
    // Implementation for reset to default could involve removing the DB entry
  }

  @Get('llm/config')
  getLlmConfig() {
    return this.adminConfigService.getLlmConfig();
  }

  @Put('llm/config')
  async updateLlmConfig(@Body() config: any) {
    await this.adminConfigService.setConfig('llm_config', JSON.stringify(config));
    await this.conversationEngineService.refreshLlm();
    return { success: true };
  }

  @Get('users')
  async listUsers(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 10,
    @Query('role') role?: UserRole,
    @Query('search') search?: string,
  ) {
    return this.usersService.findAllPaginated(page, limit, role, search);
  }

  @Patch('users/:id/block')
  async blockUser(
    @Param('id') id: string,
    @Body('isBlocked') isBlocked: boolean,
    @Body('reason') reason?: string,
    @Body('until') until?: string,
  ) {
    const blockedUntil = until ? new Date(until) : undefined;
    return this.usersService.blockUser(id, isBlocked, reason, blockedUntil);
  }

  @Get('stores')
  @UseInterceptors(ClassSerializerInterceptor) // strips Shopify tokens from store entities
  async listStores(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 10,
    @Query('ownerId') ownerId?: string,
    @Query('orderBy') orderBy: 'revenue' | 'createdAt' = 'createdAt',
    @Query('orderDir') orderDir: 'ASC' | 'DESC' = 'DESC',
  ) {
    return this.storesService.findAllAdmin(page, limit, ownerId, orderBy, orderDir);
  }

  @Get('stores/:id')
  @UseInterceptors(ClassSerializerInterceptor) // strips Shopify tokens from store entities
  async getStoreDetail(@Param('id') id: string) {
    const store = await this.storesService.findOne(id);
    const orders = await this.ordersService.findAllAdmin(); // This is inefficient, we should filter in service
    const filteredOrders = orders.filter(o => o.store?.id === id);
    
    // Fetch conversations for this store
    const conversations = await this.conversationEngineService.findConversationsByStore(id);

    return {
      store,
      orders: filteredOrders,
      conversations,
      stats: {
        totalOrders: filteredOrders.length,
        totalRevenue: filteredOrders.reduce((acc, o) => acc + Number(o.totalAmount), 0),
        activeConversations: conversations.length,
      }
    };
  }

  @Get('dashboard')
  async getAdminStats() {
    const sellers = await this.usersService.findAll();
    const { data: stores } = await this.storesService.findAllAdmin(1, 1000); // Get all for stats
    const orders = await this.ordersService.findAllAdmin();
    
    const today = new Date();
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      return d;
    }).reverse();

    const orderGrowthData = last7Days.map(date => {
      const dayStart = new Date(date.setHours(0, 0, 0, 0));
      const dayEnd = new Date(date.setHours(23, 59, 59, 999));
      const value = orders.filter(o => o.createdAt >= dayStart && o.createdAt <= dayEnd).length;
      return { name: date.toLocaleDateString('en-US', { weekday: 'short' }), value };
    });

    const chartData = last7Days.map(date => {
      const dayStart = new Date(date.setHours(0, 0, 0, 0));
      const dayEnd = new Date(date.setHours(23, 59, 59, 999));
      const value = sellers.filter(u => u.createdAt >= dayStart && u.createdAt <= dayEnd).length;
      // Since active users might not be just created users, we could simulate or use recent orders as a proxy for activity
      // For a better metric, let's use the number of unique customers placing orders that day + active sellers
      const activeCustomers = new Set(
        orders.filter(o => o.createdAt >= dayStart && o.createdAt <= dayEnd).map(o => o.customerId)
      ).size;
      return { name: date.toLocaleDateString('en-US', { weekday: 'short' }), value: value + activeCustomers };
    });

    return {
      totalSellers: sellers.filter((u: User) => u.role === UserRole.STORE_OWNER).length,
      totalStores: stores.length,
      totalOrders: orders.length,
      chartData,
      orderGrowthData,
    };
  }
}
