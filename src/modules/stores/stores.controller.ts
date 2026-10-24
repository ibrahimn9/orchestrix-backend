import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseUUIDPipe,
  ParseArrayPipe,
  BadRequestException,
  ClassSerializerInterceptor,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { StoresService } from './stores.service';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import {
  CancellationBoundaryDto,
  StatusConfigDto,
} from './dto/status-config.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../admin/guards/admin.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';
import { CleanupUploadOnErrorInterceptor } from '../../utils/upload.utils';

const storeImageUpload = FileInterceptor('image', {
  storage: diskStorage({
    destination: './uploads/stores',
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      cb(null, `${uniqueSuffix}${extname(file.originalname)}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.originalname.match(/\.(jpg|jpeg|png|gif|jfif|webp)$/i)) {
      return cb(
        new BadRequestException('Only image files are allowed!'),
        false,
      );
    }
    cb(null, true);
  },
});

@Controller('stores')
@UseGuards(JwtAuthGuard)
@UseInterceptors(ClassSerializerInterceptor)
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Post()
  @UseInterceptors(storeImageUpload, CleanupUploadOnErrorInterceptor)
  create(
    @Body() createStoreDto: CreateStoreDto,
    @GetUser() user: User,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const imagePath = file ? `/uploads/stores/${file.filename}` : undefined;
    return this.storesService.create(createStoreDto, user, imagePath);
  }

  @Get()
  findAll(@GetUser() user: User) {
    return this.storesService.findAll(user);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.storesService.findOneForUser(id, user);
  }

  @Get(':id/status-configs')
  async getStatusConfigs(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: User,
  ) {
    await this.storesService.findOneForUser(id, user);
    return this.storesService.getStatusConfigs(id);
  }

  @Post(':id/status-configs')
  updateStatusConfigs(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ParseArrayPipe({ items: StatusConfigDto, whitelist: true }))
    configs: StatusConfigDto[],
    @GetUser() user: User,
  ) {
    return this.storesService.updateStatusConfigs(id, configs, user);
  }

  @Post(':id/status-configs/reset')
  resetStatusConfigs(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: User,
  ) {
    return this.storesService.resetStatusConfigs(id, user);
  }

  @Patch(':id/cancellation-boundary')
  updateCancellationBoundary(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { position }: CancellationBoundaryDto,
    @GetUser() user: User,
  ) {
    return this.storesService.updateCancellationBoundary(
      id,
      position ?? null,
      user,
    );
  }

  @Patch(':id')
  @UseInterceptors(storeImageUpload, CleanupUploadOnErrorInterceptor)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateStoreDto: UpdateStoreDto,
    @GetUser() user: User,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const imagePath = file ? `/uploads/stores/${file.filename}` : undefined;
    return this.storesService.update(id, updateStoreDto, user, imagePath);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.storesService.remove(id, user);
  }

  @Post('seed')
  @UseGuards(AdminGuard)
  seed() {
    return this.storesService.seedDefaults();
  }
}
