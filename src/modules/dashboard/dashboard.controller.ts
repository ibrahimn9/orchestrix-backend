import { Controller, Get, Query, UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';

@Controller('dashboard')
@UseGuards(JwtAuthGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('summary')
  async getSummary(
    @Query('storeId', ParseUUIDPipe) storeId: string,
    @GetUser() user: User,
  ) {
    return this.dashboardService.getSummary(storeId, user);
  }
}
