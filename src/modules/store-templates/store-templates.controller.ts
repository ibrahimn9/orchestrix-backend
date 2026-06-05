import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Put,
  Patch,
  Delete,
  UseGuards,
  Query,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import * as fs from 'fs';
import { StoreTemplatesService } from './store-templates.service';
import { CreateStoreTemplateDto } from './dto/create-store-template.dto';
import { UpdateStoreTemplateDto } from './dto/update-store-template.dto';
import { GenerateAiTemplateDto } from './dto/generate-ai-template.dto';
import { ActivateTemplateDto } from './dto/activate-template.dto';
import { ActivateAiTemplateDto } from './dto/activate-ai-template.dto';
import { ActivateManualTemplateDto } from './dto/activate-manual-template.dto';
import { UpdatePreviewDto } from './dto/update-preview.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';

@Controller('store-templates')
export class StoreTemplatesController {
  constructor(private readonly storeTemplatesService: StoreTemplatesService) {}

  @Get('presets')
  getPresets() {
    return this.storeTemplatesService.getPresets();
  }

  // Reseed presets (development only - remove in production)
  @Post('presets/reseed')
  reseedPresets() {
    return this.storeTemplatesService.clearAndReseedPresets();
  }

  // Public endpoint for storefront rendering
  @Get('public/:slug')
  findBySlug(@Param('slug') slug: string) {
    return this.storeTemplatesService.findBySlug(slug);
  }

  // Public endpoint: fetch a cached AI-generated config for live preview.
  @Get('preview/:previewId')
  getPreview(@Param('previewId') previewId: string) {
    return { config: this.storeTemplatesService.getPreviewConfig(previewId) };
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  findAllBySeller(@GetUser() user: User) {
    return this.storeTemplatesService.findAllBySeller(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Body() createDto: CreateStoreTemplateDto, @GetUser() user: User) {
    return this.storeTemplatesService.create(user.id, createDto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('generate')
  generateAiTemplate(@Body() generateDto: GenerateAiTemplateDto, @GetUser() user: User) {
    return this.storeTemplatesService.generateAiTemplate(
      user.id,
      generateDto.answers,
      generateDto.storeId,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post('activate-ai')
  activateAiTemplate(@Body() dto: ActivateAiTemplateDto, @GetUser() user: User) {
    return this.storeTemplatesService.activateAiTemplate(user.id, {
      storeId: dto.storeId,
      config: dto.config,
      aiAnswers: dto.aiAnswers,
      defaultLanguage: dto.defaultLanguage,
    });
  }

  // ── MANUAL TEMPLATE (Type 2 — visual editor) ──────────────────────────────

  @UseGuards(JwtAuthGuard)
  @Get('manual/blank')
  getBlankManualTemplate(@GetUser() user: User, @Query('storeId') storeId?: string) {
    return this.storeTemplatesService.getBlankManualTemplate(user.id, storeId);
  }

  // Push the latest editor config into the preview cache (so the iframe reload
  // / cross-origin preview reflects unsaved edits).
  @UseGuards(JwtAuthGuard)
  @Put('preview/:previewId')
  updatePreview(
    @Param('previewId') previewId: string,
    @Body() dto: UpdatePreviewDto,
  ) {
    return this.storeTemplatesService.updatePreviewConfig(previewId, dto.config);
  }

  @UseGuards(JwtAuthGuard)
  @Post('activate-manual')
  activateManualTemplate(@Body() dto: ActivateManualTemplateDto, @GetUser() user: User) {
    return this.storeTemplatesService.activateManualTemplate(user.id, {
      storeId: dto.storeId,
      config: dto.config,
      defaultLanguage: dto.defaultLanguage,
    });
  }

  // Upload a template asset (hero background, section image, logo). Returns the
  // public URL the editor stores in the config.
  @UseGuards(JwtAuthGuard)
  @Post('upload-asset')
  @UseInterceptors(
    FileInterceptor('image', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const path = './uploads/templates';
          if (!fs.existsSync(path)) fs.mkdirSync(path, { recursive: true });
          cb(null, path);
        },
        filename: (_req, file, cb) => {
          const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
          cb(null, `${uniqueSuffix}${extname(file.originalname)}`);
        },
      }),
      fileFilter: (_req, file, cb) => {
        if (!file.originalname.match(/\.(jpg|jpeg|png|gif|jfif|webp)$/i)) {
          return cb(new Error('Only image files are allowed!'), false);
        }
        cb(null, true);
      },
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadAsset(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('No image uploaded');
    const imageBaseUrl =
      process.env.IMAGE_BASE_URL || process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
    const relativePath = `/uploads/templates/${file.filename}`;
    return { url: `${imageBaseUrl}${relativePath}`, path: relativePath };
  }

  @UseGuards(JwtAuthGuard)
  @Post('activate')
  activateTemplate(@Body() activateDto: ActivateTemplateDto, @GetUser() user: User) {
    return this.storeTemplatesService.activateTemplateWithAI(user.id, activateDto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('active')
  getActiveTemplate(@GetUser() user: User, @Query('storeId') storeId?: string) {
    return this.storeTemplatesService.getActiveTemplate(user.id, storeId);
  }

  @UseGuards(JwtAuthGuard)
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() updateDto: UpdateStoreTemplateDto,
    @GetUser() user: User
  ) {
    return this.storeTemplatesService.update(id, user.id, updateDto);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id')
  partialUpdate(
    @Param('id') id: string,
    @Body() updateDto: UpdateStoreTemplateDto,
    @GetUser() user: User
  ) {
    return this.storeTemplatesService.update(id, user.id, updateDto);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  remove(@Param('id') id: string, @GetUser() user: User) {
    return this.storeTemplatesService.remove(id, user.id);
  }
}
