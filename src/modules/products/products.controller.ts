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
  UseInterceptors,
  UploadedFiles,
  ClassSerializerInterceptor,
  BadRequestException
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join, basename } from 'path';
import * as fs from 'fs';
import sharp from 'sharp';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';

// Extensions that WhatsApp/Twilio can't handle — convert to .jpg
const CONVERT_EXTENSIONS = ['.jfif', '.webp', '.bmp', '.tiff', '.tif'];

async function normalizeImages(files: Express.Multer.File[]): Promise<string[]> {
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

@Controller('products')
@UseInterceptors(ClassSerializerInterceptor)
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // ============ PUBLIC ENDPOINTS (No Auth Required) ============

  @Get('public/store/:storeId')
  findAllPublic(@Param('storeId', ParseUUIDPipe) storeId: string) {
    return this.productsService.findAllPublic(storeId);
  }

  @Get('public/categories/:storeId')
  findCategoriesPublic(@Param('storeId', ParseUUIDPipe) storeId: string) {
    return this.productsService.findCategoriesPublic(storeId);
  }

  // ============ PROTECTED ENDPOINTS (Auth Required) ============

  @Post()
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FilesInterceptor('images', 5, {
      storage: diskStorage({
        destination: (req, file, cb) => {
          const path = './uploads/products';
          if (!fs.existsSync(path)) {
            fs.mkdirSync(path, { recursive: true });
          }
          cb(null, path);
        },
        filename: (req, file, cb) => {
          const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
          cb(null, `${uniqueSuffix}${extname(file.originalname)}`);
        },
      }),
    }),
  )
  async create(
    @Body() createProductDto: CreateProductDto, 
    @GetUser() user: User,
    @UploadedFiles() files: Express.Multer.File[],
    @Body('variants') rawVariants?: string
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('At least one image is required');
    }
    createProductDto.images = await normalizeImages(files);

    // Parse variants directly from raw string, bypassing DTO transform
    let parsedVariants: any[] = [];
    if (rawVariants) {
      try {
        parsedVariants = JSON.parse(rawVariants);
      } catch (e) {
        parsedVariants = [];
      }
    }
    createProductDto.variants = parsedVariants;

    return this.productsService.create(createProductDto, user);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  findAll(
    @GetUser() user: User, 
    @Query('storeId') storeId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.productsService.findAll(
      user, 
      storeId,
      page ? Number(page) : 1,
      limit ? Number(limit) : 10
    );
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  findOne(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.productsService.findOne(id, user);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FilesInterceptor('images', 5, {
      storage: diskStorage({
        destination: (req, file, cb) => {
          const path = './uploads/products';
          if (!fs.existsSync(path)) {
            fs.mkdirSync(path, { recursive: true });
          }
          cb(null, path);
        },
        filename: (req, file, cb) => {
          const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
          cb(null, `${uniqueSuffix}${extname(file.originalname)}`);
        },
      }),
    }),
  )
  async update(
    @Param('id', ParseUUIDPipe) id: string, 
    @Body() updateProductDto: UpdateProductDto, 
    @GetUser() user: User,
    @UploadedFiles() files: Express.Multer.File[],
    @Body('existingImages') existingImages?: string,
    @Body('variants') rawVariants?: string
  ) {
    let images: string[] = [];
    
    // Parse existing images if provided
    if (existingImages) {
      try {
        images = JSON.parse(existingImages);
      } catch (e) {
        images = [];
      }
    } else if (updateProductDto.images) {
      images = updateProductDto.images;
    }

    // Add newly uploaded files
    if (files && files.length > 0) {
      const newImages = await normalizeImages(files);
      images = [...images, ...newImages];
    }

    updateProductDto.images = images.slice(0, 5);

    // Parse variants directly from raw string, bypassing DTO transform
    let parsedVariants: any[] | undefined;
    if (rawVariants) {
      try {
        parsedVariants = JSON.parse(rawVariants);
      } catch (e) {
        parsedVariants = undefined;
      }
    }
    if (parsedVariants !== undefined) {
      updateProductDto.variants = parsedVariants;
    }

    return this.productsService.update(id, updateProductDto, user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(@Param('id', ParseUUIDPipe) id: string, @GetUser() user: User) {
    return this.productsService.remove(id, user);
  }

  // Categories Endpoints
  @Get('categories/:storeId')
  @UseGuards(JwtAuthGuard)
  findCategories(@Param('storeId', ParseUUIDPipe) storeId: string, @GetUser() user: User) {
    return this.productsService.findCategories(storeId, user);
  }

  @Post('categories')
  @UseGuards(JwtAuthGuard)
  createCategory(
    @Body('name') name: string, 
    @Body('storeId', ParseUUIDPipe) storeId: string, 
    @GetUser() user: User
  ) {
    return this.productsService.createCategory(name, storeId, user);
  }

  // Rayons Endpoints
  @Get('rayons/:storeId')
  @UseGuards(JwtAuthGuard)
  findRayons(@Param('storeId', ParseUUIDPipe) storeId: string, @GetUser() user: User) {
    return this.productsService.findRayons(storeId, user);
  }

  @Post('rayons')
  @UseGuards(JwtAuthGuard)
  createRayon(
    @Body('name') name: string, 
    @Body('storeId', ParseUUIDPipe) storeId: string, 
    @GetUser() user: User
  ) {
    return this.productsService.createRayon(name, storeId, user);
  }
}
