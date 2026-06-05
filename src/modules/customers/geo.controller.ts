import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

// Static reference data — loaded once at startup, never changes
import { wilayasData } from './data/wilayas';
import { communesData } from './data/communes';

@Controller('geo')
@UseGuards(JwtAuthGuard)
export class GeoController {
  @Get('wilayas')
  getWilayas() {
    return wilayasData;
  }

  @Get('communes')
  getCommunes(@Query('wilayaId') wilayaId?: string) {
    if (wilayaId) {
      return communesData.filter(
        (c: any) => String(c.wilaya_id) === String(wilayaId)
      );
    }
    return communesData;
  }
}
