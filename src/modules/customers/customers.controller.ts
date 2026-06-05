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
import { CustomersService } from './customers.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto, UpdateCustomerStatsDto } from './dto/update-customer.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';

@Controller('customers')
@UseGuards(JwtAuthGuard)
@UseInterceptors(ClassSerializerInterceptor)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Post()
  create(@Body() createCustomerDto: CreateCustomerDto, @GetUser() user: User) {
    return this.customersService.create(createCustomerDto, user);
  }

  @Get()
  findAll(
    @GetUser() user: User, 
    @Query('storeId') storeId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('wilayaId') wilayaId?: string,
    @Query('communeId') communeId?: string,
    @Query('sortBy') sortBy?: 'orders' | 'returns' | 'spent' | 'createdAt',
    @Query('sortOrder') sortOrder?: 'ASC' | 'DESC',
    @Query('searchTerm') searchTerm?: string,
  ) {
    return this.customersService.findAll(
      user, 
      storeId,
      page ? Number(page) : 1,
      limit ? Number(limit) : 10,
      wilayaId ? Number(wilayaId) : undefined,
      communeId ? Number(communeId) : undefined,
      sortBy,
      sortOrder,
      searchTerm
    );
  }

  @Get('stats/:storeId')
  getStoreStats(@Param('storeId', ParseUUIDPipe) storeId: string, @GetUser() user: User) {
    return this.customersService.getStoreStats(storeId, user);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.customersService.findOne(id, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateCustomerDto: UpdateCustomerDto,
    @GetUser() user: User,
  ) {
    return this.customersService.update(id, updateCustomerDto, user);
  }

  @Patch(':id/stats')
  updateStats(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() statsDto: UpdateCustomerStatsDto,
    @GetUser() user: User,
  ) {
    return this.customersService.updateStats(id, statsDto, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.customersService.remove(id, user);
  }
}
