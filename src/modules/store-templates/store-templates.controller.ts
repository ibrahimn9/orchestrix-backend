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
  ForbiddenException,
  ParseUUIDPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import * as fs from 'fs';
import { StoreTemplatesService } from './store-templates.service';
import { GenerateAiTemplateDto } from './dto/generate-ai-template.dto';
import { ActivateTemplateDto } from './dto/activate-template.dto';
import { ActivateAiTemplateDto } from './dto/activate-ai-template.dto';
import { ActivateManualTemplateDto } from './dto/activate-manual-template.dto';
import { UpdatePreviewDto } from './dto/update-preview.dto';
import { StorefrontQueryDto, UpdateStorefrontDto } from './dto/update-storefront.dto';
import { SaveThemeDto } from './dto/save-theme.dto';
import { BrowseImagesDto } from './dto/browse-images.dto';
import { ImageLibraryService } from './images/image-library.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User, UserRole } from '../users/entities/user.entity';

@Controller('store-templates')
export class StoreTemplatesController {
  constructor(
    private readonly storeTemplatesService: StoreTemplatesService,
    private readonly imageLibrary: ImageLibraryService,
  ) {}

  @Get('presets')
  getPresets() {
    return this.storeTemplatesService.getPresets();
  }

  // Public endpoint for storefront rendering
  @Get('public/:slug')
  findBySlug(@Param('slug') slug: string) {
    return this.storeTemplatesService.findBySlug(slug);
  }

  // Public endpoint: fetch a cached config for live preview (id is unguessable).
  @Get('preview/:previewId')
  getPreview(@Param('previewId') previewId: string) {
    return { config: this.storeTemplatesService.getPreviewConfig(previewId) };
  }

  // ── Online Store ───────────────────────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @Get('storefront')
  getStorefront(@Query() query: StorefrontQueryDto, @GetUser() user: User) {
    return this.storeTemplatesService.getStorefront(user, query.storeId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('storefront/:storeId')
  updateStorefront(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() dto: UpdateStorefrontDto,
    @GetUser() user: User,
  ) {
    return this.storeTemplatesService.updateStorefront(user, storeId, dto);
  }

  // ── Adding themes (preset, AI, visual editor) ──────────────────────────────

  @UseGuards(JwtAuthGuard)
  @Post('activate')
  activateTemplate(@Body() activateDto: ActivateTemplateDto, @GetUser() user: User) {
    return this.storeTemplatesService.activateTemplateWithAI(user, activateDto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('generate')
  generateAiTemplate(@Body() generateDto: GenerateAiTemplateDto, @GetUser() user: User) {
    return this.storeTemplatesService.generateAiTemplate(user.id, generateDto.answers, generateDto.storeId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('activate-ai')
  activateAiTemplate(@Body() dto: ActivateAiTemplateDto, @GetUser() user: User) {
    return this.storeTemplatesService.activateAiTemplate(user, {
      storeId: dto.storeId,
      config: dto.config,
      aiAnswers: dto.aiAnswers,
      defaultLanguage: dto.defaultLanguage,
    });
  }

  @UseGuards(JwtAuthGuard)
  @Get('manual/blank')
  getBlankManualTemplate(@Query() query: StorefrontQueryDto, @GetUser() user: User) {
    return this.storeTemplatesService.getBlankManualTemplate(user, query.storeId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('activate-manual')
  activateManualTemplate(@Body() dto: ActivateManualTemplateDto, @GetUser() user: User) {
    return this.storeTemplatesService.activateManualTemplate(user, {
      storeId: dto.storeId,
      config: dto.config,
      defaultLanguage: dto.defaultLanguage,
      name: dto.name,
    });
  }

  // Push the latest editor config into the preview cache.
  @UseGuards(JwtAuthGuard)
  @Put('preview/:previewId')
  updatePreview(@Param('previewId') previewId: string, @Body() dto: UpdatePreviewDto, @GetUser() user: User) {
    return this.storeTemplatesService.updatePreviewConfig(user, previewId, dto.config);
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
  uploadAsset(@GetUser() user: User, @UploadedFile() file?: Express.Multer.File) {
    if (user.role !== UserRole.STORE_OWNER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only store owners can upload theme images');
    }
    if (!file) throw new BadRequestException('No image uploaded');
    const imageBaseUrl =
      process.env.IMAGE_BASE_URL || process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
    const relativePath = `/uploads/templates/${file.filename}`;
    return { url: `${imageBaseUrl}${relativePath}`, path: relativePath };
  }

  // Stock photo picker for the theme editor (curated, saved, and live search when configured)
  @UseGuards(JwtAuthGuard)
  @Get('images')
  async browseImages(@Query() query: BrowseImagesDto, @GetUser() user: User) {
    if (user.role !== UserRole.STORE_OWNER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only store owners can browse theme images');
    }
    return {
      searchEnabled: this.imageLibrary.searchEnabled,
      images: await this.imageLibrary.browse(query.q ?? '', query.sector ?? 'general', query.role ?? 'hero'),
    };
  }

  // ── Theme library ──────────────────────────────────────────────────────────

  @UseGuards(JwtAuthGuard)
  @Get(':id')
  getTheme(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.storeTemplatesService.getTheme(user, id);
  }

  @UseGuards(JwtAuthGuard)
  @Put(':id')
  saveTheme(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveThemeDto, @GetUser() user: User) {
    return this.storeTemplatesService.saveTheme(user, id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/publish')
  publishTheme(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.storeTemplatesService.publishTheme(user, id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/unpublish')
  unpublishTheme(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.storeTemplatesService.unpublishTheme(user, id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/preview')
  previewTheme(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.storeTemplatesService.previewTheme(user, id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  removeTheme(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.storeTemplatesService.removeTheme(user, id);
  }
}
