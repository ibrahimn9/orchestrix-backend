import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { MembersService } from './members.service';
import {
  AcceptInvitationDto,
  InviteMemberDto,
  MembersQueryDto,
  ResendInvitationDto,
  UpdateMemberDto,
} from './dto/create-member.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User, UserRole } from '../users/entities/user.entity';

@Controller('members')
@UseGuards(JwtAuthGuard)
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  private checkOwnerRole(user: User) {
    if (user.role !== UserRole.STORE_OWNER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only store owners can manage members');
    }
  }

  @Get()
  findAll(@Query() query: MembersQueryDto, @GetUser() user: User) {
    this.checkOwnerRole(user);
    return this.membersService.findAll(user, query.storeId);
  }

  @Post('invitations')
  invite(@Body() dto: InviteMemberDto, @GetUser() user: User) {
    this.checkOwnerRole(user);
    return this.membersService.invite(user, dto);
  }

  @Post('invitations/:id/resend')
  resend(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ResendInvitationDto, @GetUser() user: User) {
    this.checkOwnerRole(user);
    return this.membersService.resend(user, id, dto.language);
  }

  @Delete('invitations/:id')
  revoke(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    this.checkOwnerRole(user);
    return this.membersService.revoke(user, id);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMemberDto, @GetUser() user: User) {
    this.checkOwnerRole(user);
    return this.membersService.update(user, id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    this.checkOwnerRole(user);
    return this.membersService.remove(user, id);
  }
}

/** Public endpoints used by the invite page (the token is the credential). */
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly membersService: MembersService) {}

  @Get(':token')
  findOne(@Param('token') token: string) {
    return this.membersService.findInvitation(token);
  }

  @Post(':token/accept')
  accept(@Param('token') token: string, @Body() dto: AcceptInvitationDto) {
    return this.membersService.accept(token, dto);
  }
}
