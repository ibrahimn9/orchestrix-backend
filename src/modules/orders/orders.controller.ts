import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Query,
  ParseUUIDPipe,
  UseInterceptors,
  ClassSerializerInterceptor,
} from '@nestjs/common';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { CreatePublicOrderDto } from './dto/create-public-order.dto';
import { UpdateOrderDto, UpdateOrderStatusDto, ReturnOrderDto } from './dto/update-order.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';
import { OrderStatus } from './entities/order.entity';

@Controller('orders')
@UseInterceptors(ClassSerializerInterceptor)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  // ============ PUBLIC ENDPOINTS (No Auth Required) ============

  // POST /orders/public — Create order from storefront (no auth)
  @Post('public')
  createPublicOrder(@Body() dto: CreatePublicOrderDto) {
    return this.ordersService.createPublicOrder(dto);
  }

  // ============ PROTECTED ENDPOINTS (Auth Required) ============

  // POST /orders — Create a new order
  @Post()
  @UseGuards(JwtAuthGuard)
  create(@Body() dto: CreateOrderDto, @GetUser() user: User) {
    return this.ordersService.create(dto, user);
  }

  // GET /orders — List all orders
  @Get()
  @UseGuards(JwtAuthGuard)
  findAll(
    @GetUser() user: User,
    @Query('storeId') storeId?: string,
    @Query('status') status?: OrderStatus,
    @Query('customerId') customerId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ordersService.findAll(
      user, 
      storeId, 
      status, 
      customerId,
      page ? Number(page) : 1,
      limit ? Number(limit) : 10
    );
  }

  // GET /orders/stats/:storeId
  @Get('stats/:storeId')
  @UseGuards(JwtAuthGuard)
  getStoreStats(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @GetUser() user: User,
  ) {
    return this.ordersService.getStoreStats(storeId, user);
  }

  // GET /orders/delivery-fee?storeId=&wilayaId=&deliveryType=
  // Returns the computed delivery fee for a given store/wilaya/type combination
  @Get('delivery-fee')
  @UseGuards(JwtAuthGuard)
  getDeliveryFee(
    @Query('storeId') storeId: string,
    @Query('wilayaId') wilayaId: string,
    @Query('deliveryType') deliveryType: string,
    @GetUser() user: User,
  ) {
    return this.ordersService.previewDeliveryFee(storeId, Number(wilayaId), deliveryType as any, user);
  }

  // GET /orders/customer/:customerId — All orders for a customer
  @Get('customer/:customerId')
  @UseGuards(JwtAuthGuard)
  getCustomerOrders(
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @GetUser() user: User,
  ) {
    return this.ordersService.getCustomerOrders(customerId, user);
  }

  // GET /orders/:id
  @Get(':id')
  @UseGuards(JwtAuthGuard)
  findOne(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.ordersService.findOne(id, user);
  }

  // PATCH /orders/:id — Update delivery info / notes (non-terminal orders)
  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderDto,
    @GetUser() user: User,
  ) {
    return this.ordersService.update(id, dto, user);
  }

  // PATCH /orders/:id/status — Transition order status
  @Patch(':id/status')
  @UseGuards(JwtAuthGuard)
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderStatusDto,
    @GetUser() user: User,
  ) {
    return this.ordersService.updateStatus(id, dto, user);
  }

  // POST /orders/:id/return — Process partial or full return
  @Post(':id/return')
  @UseGuards(JwtAuthGuard)
  processReturn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReturnOrderDto,
    @GetUser() user: User,
  ) {
    return this.ordersService.processReturn(id, dto, user);
  }

  // DELETE /orders/:id — Cancel (shorthand)
  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('reason') reason: string,
    @GetUser() user: User,
  ) {
    return this.ordersService.cancel(id, reason, user);
  }
}
