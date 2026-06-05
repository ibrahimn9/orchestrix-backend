import { 
  Controller, 
  Get, 
  Post, 
  Body, 
  Patch, 
  Param, 
  Delete, 
  UseGuards,
  ParseUUIDPipe,
  UseInterceptors,
  ClassSerializerInterceptor
} from '@nestjs/common';
import { MembersService } from './members.service';
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User, UserRole } from '../users/entities/user.entity';
import { ForbiddenException } from '@nestjs/common';

@Controller('members')
@UseGuards(JwtAuthGuard)
@UseInterceptors(ClassSerializerInterceptor)
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  private checkOwnerRole(user: User) {
    if (user.role !== UserRole.STORE_OWNER) {
      throw new ForbiddenException('Only store owners can manage members');
    }
  }

  @Post()
  create(@Body() createMemberDto: CreateMemberDto, @GetUser() user: User) {
    this.checkOwnerRole(user);
    return this.membersService.create(createMemberDto, user);
  }

  @Get()
  findAll(@GetUser() user: User) {
    this.checkOwnerRole(user);
    return this.membersService.findAll(user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string, 
    @Body() updateMemberDto: UpdateMemberDto, 
    @GetUser() user: User
  ) {
    this.checkOwnerRole(user);
    return this.membersService.update(id, updateMemberDto, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    this.checkOwnerRole(user);
    return this.membersService.remove(id, user);
  }
}
