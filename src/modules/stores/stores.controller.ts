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
  ClassSerializerInterceptor
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { StoresService } from './stores.service';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';

@Controller('stores')
@UseGuards(JwtAuthGuard)
@UseInterceptors(ClassSerializerInterceptor)
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Post()
  @UseInterceptors(FileInterceptor('image', {
    storage: diskStorage({
      destination: './uploads/stores',
      filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, `${uniqueSuffix}${extname(file.originalname)}`);
      },
    }),
    fileFilter: (req, file, cb) => {
      if (!file.originalname.match(/\.(jpg|jpeg|png|gif|jfif|webp)$/i)) {
        return cb(new Error('Only image files are allowed!'), false);
      }
      cb(null, true);
    },
  }))
  create(
    @Body() createStoreDto: CreateStoreDto,
    @GetUser() user: User,
    @UploadedFile() file?: Express.Multer.File
  ) {
    const imagePath = file ? `/uploads/stores/${file.filename}` : undefined;
    return this.storesService.create(createStoreDto, user, imagePath);
  }

  @Get()
  findAll(@GetUser() user: User) {
    return this.storesService.findAll(user);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.storesService.findOne(id);
  }

  @Get(':id/status-configs')
  getStatusConfigs(@Param('id', ParseUUIDPipe) id: string) {
    return this.storesService.getStatusConfigs(id);
  }

  @Post(':id/status-configs')
  updateStatusConfigs(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() configs: any[],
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
    @Body('position') position: number | null,
    @GetUser() user: User,
  ) {
    return this.storesService.updateCancellationBoundary(id, position, user);
  }

  @Patch(':id')
  @UseInterceptors(FileInterceptor('image', {
    storage: diskStorage({
      destination: './uploads/stores',
      filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, `${uniqueSuffix}${extname(file.originalname)}`);
      },
    }),
    fileFilter: (req, file, cb) => {
      if (!file.originalname.match(/\.(jpg|jpeg|png|gif|jfif|webp)$/i)) {
        return cb(new Error('Only image files are allowed!'), false);
      }
      cb(null, true);
    },
  }))
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateStoreDto: UpdateStoreDto,
    @GetUser() user: User,
    @UploadedFile() file?: Express.Multer.File
  ) {
    const imagePath = file ? `/uploads/stores/${file.filename}` : undefined;
    return this.storesService.update(id, updateStoreDto, user, imagePath);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.storesService.remove(id, user);
  }

  @Post('seed')
  seed() {
    return this.storesService.seedDefaults();
  }
}
