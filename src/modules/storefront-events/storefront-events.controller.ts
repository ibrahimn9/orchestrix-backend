import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StorefrontEventsService } from './storefront-events.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';
import { RecordVisitDto, RecordProductViewDto } from './dto/record-event.dto';

@Controller('storefront-events')
export class StorefrontEventsController {
  constructor(private readonly service: StorefrontEventsService) {}

  // ── Public tracking (no auth — fired by the storefront) ───────────────────

  @Post('visit')
  recordVisit(@Body() dto: RecordVisitDto) {
    return this.service.recordVisit(dto.storeId);
  }

  @Post('product-view')
  recordProductView(@Body() dto: RecordProductViewDto) {
    return this.service.recordProductView(dto.storeId, dto.productId);
  }

  // ── Authenticated analytics ────────────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @Get('analytics')
  getAnalytics(
    @GetUser() user: User,
    @Query('storeId') storeId: string,
    @Query('days') days?: string,
  ) {
    return this.service.getAnalytics(user.id, storeId, Number(days) || 30);
  }
}
