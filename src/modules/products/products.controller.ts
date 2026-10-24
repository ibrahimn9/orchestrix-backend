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
  ParseEnumPipe,
  UseInterceptors,
  UploadedFiles,
  UploadedFile,
  ClassSerializerInterceptor,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage, memoryStorage } from 'multer';
import { extname, join } from 'path';
import * as fs from 'fs';
import sharp from 'sharp';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ProductsService, MAX_PRODUCT_IMAGES } from './products.service';
import {
  CategoryDto,
  CreateCategoryDto,
  CreateProductPayloadDto,
  ProductPayloadDto,
  ProductQueryDto,
} from './dto/create-product.dto';
import { ProductStatus } from './entities/product.entity';
import { ProductImportService } from './product-import.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';
import { CleanupUploadOnErrorInterceptor } from '../../utils/upload.utils';

// Extensions that WhatsApp/Twilio can't handle — convert to .jpg
const CONVERT_EXTENSIONS = ['.jfif', '.webp', '.bmp', '.tiff', '.tif'];

async function normalizeImages(files: Express.Multer.File[] = []): Promise<string[]> {
  const paths: string[] = [];
  for (const file of files) {
    const ext = extname(file.originalname).toLowerCase();
    if (CONVERT_EXTENSIONS.includes(ext)) {
      // Convert to .jpg
      const newFilename = file.filename.replace(/\.[^.]+$/, '.jpg');
      const newPath = join(file.destination, newFilename);
      await (sharp as any)(file.path).jpeg({ quality: 90 }).toFile(newPath);
      // Remove the original jfif/webp/etc file
      fs.unlinkSync(file.path);
      paths.push(`/uploads/products/${newFilename}`);
    } else {
      paths.push(`/uploads/products/${file.filename}`);
    }
  }
  return paths;
}

const productImagesUpload = FilesInterceptor('images', MAX_PRODUCT_IMAGES, {
  storage: diskStorage({
    destination: (req, file, cb) => {
      const dir = './uploads/products';
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      cb(null, `${uniqueSuffix}${extname(file.originalname)}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.originalname.match(/\.(jpg|jpeg|png|gif|jfif|webp|bmp|tiff?)$/i)) {
      return cb(new BadRequestException('Only image files are allowed'), false);
    }
    cb(null, true);
  },
});

/** Products are sent as multipart: a JSON `payload` field + optional `images` files */
async function parsePayload<T extends object>(cls: new () => T, raw?: string): Promise<T> {
  let plain: unknown;
  try {
    plain = JSON.parse(raw ?? '');
  } catch {
    throw new BadRequestException('payload must be a JSON string');
  }
  const dto = plainToInstance(cls, plain);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: false });
  if (errors.length > 0) {
    const messages = errors.flatMap(function collect(e): string[] {
      return [...Object.values(e.constraints ?? {}), ...(e.children ?? []).flatMap(collect)];
    });
    throw new BadRequestException(messages);
  }
  return dto;
}

@Controller('products')
@UseInterceptors(ClassSerializerInterceptor)
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly productImportService: ProductImportService,
  ) {}

  // ============ PUBLIC ENDPOINTS (No Auth Required) ============

  @Get('public/store/:storeId')
  findAllPublic(@Param('storeId', ParseUUIDPipe) storeId: string) {
    return this.productsService.findAllPublic(storeId);
  }

  @Get('public/categories/:storeId')
  findCategoriesPublic(@Param('storeId', ParseUUIDPipe) storeId: string) {
    return this.productsService.findCategoriesPublic(storeId);
  }

  // ============ CATEGORIES ============
  // Declared before ':id' routes so "categories" is never parsed as a product id

  @Get('categories/:storeId')
  @UseGuards(JwtAuthGuard)
  findCategories(@Param('storeId', ParseUUIDPipe) storeId: string, @GetUser() user: User) {
    return this.productsService.findCategories(storeId, user);
  }

  @Post('categories')
  @UseGuards(JwtAuthGuard)
  createCategory(@Body() dto: CreateCategoryDto, @GetUser() user: User) {
    return this.productsService.createCategory(dto.name, dto.storeId, user);
  }

  @Patch('categories/:id')
  @UseGuards(JwtAuthGuard)
  renameCategory(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CategoryDto, @GetUser() user: User) {
    return this.productsService.renameCategory(id, dto.name, user);
  }

  @Delete('categories/:id')
  @UseGuards(JwtAuthGuard)
  removeCategory(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.productsService.removeCategory(id, user);
  }

  // ============ CSV IMPORT ============

  @Post('import')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 2 * 1024 * 1024 },
      fileFilter: (req, file, cb) => {
        if (!file.originalname.match(/\.(csv|txt)$/i)) {
          return cb(new BadRequestException('Upload a .csv file'), false);
        }
        cb(null, true);
      },
    }),
  )
  importCsv(
    @Body('storeId', ParseUUIDPipe) storeId: string,
    @UploadedFile() file: Express.Multer.File,
    @GetUser() user: User,
  ) {
    if (!file) throw new BadRequestException('Upload a .csv file');
    return this.productImportService.importCsv(storeId, file.buffer.toString('utf8'), user);
  }

  // ============ PRODUCTS ============

  @Post()
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(productImagesUpload, CleanupUploadOnErrorInterceptor)
  async create(
    @Body('payload') rawPayload: string,
    @GetUser() user: User,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    const dto = await parsePayload(CreateProductPayloadDto, rawPayload);
    return this.productsService.create(dto, await normalizeImages(files), user);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  findAll(@GetUser() user: User, @Query() query: ProductQueryDto) {
    return this.productsService.findAll(user, query);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  findOne(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.productsService.findOne(id, user);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard)
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('status', new ParseEnumPipe(ProductStatus)) status: ProductStatus,
    @GetUser() user: User,
  ) {
    return this.productsService.setStatus(id, status, user);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(productImagesUpload, CleanupUploadOnErrorInterceptor)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('payload') rawPayload: string,
    @GetUser() user: User,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    const dto = await parsePayload(ProductPayloadDto, rawPayload);
    return this.productsService.update(id, dto, await normalizeImages(files), user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.productsService.remove(id, user);
  }
}
