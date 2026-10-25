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
import { CreateCustomerDto, CustomerQueryDto, UpdateCustomerDto } from './dto/create-customer.dto';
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
  findAll(@GetUser() user: User, @Query() query: CustomerQueryDto) {
    return this.customersService.findAll(user, query);
  }

  @Get('stats/:storeId')
  getStoreStats(@Param('storeId', ParseUUIDPipe) storeId: string, @GetUser() user: User) {
    return this.customersService.getStoreStats(storeId, user);
  }

  @Get('tags/:storeId')
  findTags(@Param('storeId', ParseUUIDPipe) storeId: string, @GetUser() user: User) {
    return this.customersService.findTags(storeId, user);
  }

  /** Customer page: customer + order-based stats (delivery rate, etc.) */
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.customersService.findOneWithStats(id, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateCustomerDto: UpdateCustomerDto,
    @GetUser() user: User,
  ) {
    return this.customersService.update(id, updateCustomerDto, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.customersService.remove(id, user);
  }
}
