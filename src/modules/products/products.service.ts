import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Product } from './entities/product.entity';
import { ProductCategory } from './entities/product-category.entity';
import { Rayon } from './entities/rayon.entity';
import { ProductVariant } from './entities/product-variant.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { Store } from '../stores/entities/store.entity';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ConfigService } from '@nestjs/config';
import { ChatOpenAI } from '@langchain/openai';
import { HumanMessage } from '@langchain/core/messages';
import * as fs from 'fs';
import * as path from 'path';
import { ShopifyService } from '../shopify/shopify.service';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
    @InjectRepository(ProductCategory)
    private categoriesRepository: Repository<ProductCategory>,
    @InjectRepository(Rayon)
    private rayonsRepository: Repository<Rayon>,
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
    private configService: ConfigService,
    @Inject(forwardRef(() => ShopifyService))
    private shopifyService: ShopifyService,
  ) { }

  private async validateStoreAccess(user: User, storeId: string) {
    const store = await this.storesRepository.findOne({
      where: { id: storeId },
      relations: ['owner']
    });

    if (!store) {
      throw new NotFoundException('Store not found');
    }

    if (user.role === UserRole.OPERATOR) {
      const operator = await this.storesRepository.manager.findOne(User, {
        where: { id: user.id },
        relations: ['assignedStore']
      });
      if (!operator || operator.assignedStore?.id !== storeId) {
        throw new ForbiddenException('You are not assigned to this store');
      }
    } else if (user.role === UserRole.STORE_OWNER) {
      if (store.owner.id !== user.id) {
        throw new ForbiddenException('You do not own this store');
      }
    } else if (user.role !== UserRole.USER) {
      // Admin access could be added here
    } else {
      throw new ForbiddenException('Permission denied');
    }

    return store;
  }

  async create(createProductDto: CreateProductDto, user: User) {
    const store = await this.validateStoreAccess(user, createProductDto.storeId);

    const { categoryId, rayonId, variants, ...productData } = createProductDto;

    const product = new Product();
    Object.assign(product, productData);
    product.store = store;
    product.creator = user;

    if (categoryId) {
      const category = await this.categoriesRepository.findOne({ where: { id: categoryId } });
      if (category) product.category = category;
    }

    if (rayonId) {
      const rayon = await this.rayonsRepository.findOne({ where: { id: rayonId } });
      if (rayon) product.rayon = rayon;
    }

    if (variants && Array.isArray(variants)) {
      product.variants = variants.map(v => {
        const variant = new ProductVariant();
        // Use v.characteristics if available, ensuring it's an object
        variant.characteristics = (v as any).characteristics || {};
        variant.price = (v as any).price || product.price;
        variant.quantity = (v as any).quantity || 0;
        variant.available = (v as any).available !== undefined ? (v as any).available : true;
        variant.img = (v as any).img || undefined;
        variant.product = product;
        return variant;
      });
    }
    
    // if (product.images && product.images.length > 0) {
    //   product.imageDescription = await this.generateImageDescription(product.images[0]);
    // }

    const savedProduct = await this.productsRepository.save(product);

    const productWithVariants = await this.productsRepository.findOne({
      where: { id: savedProduct.id },
      relations: ['variants', 'store', 'category'],
    });

    if (!productWithVariants) return savedProduct as any;

    // Push to Shopify if store is connected
    if (store.shopifyConnected && store.shopifyDomain) {
      const freshStore = await this.storesRepository.findOne({ where: { id: store.id } });
      if (freshStore?.shopifyConnected) {
        const shopifyId = await this.shopifyService.pushProduct(freshStore, productWithVariants);
        if (shopifyId) {
          await this.productsRepository.update(savedProduct.id, { shopifyId });
          productWithVariants.shopifyId = shopifyId;
        }
      }
    }

    return productWithVariants;
  }

  async upsertFromShopify(data: any) {
    const { storeId, shopifyId, variants, ...productData } = data;

    let product = await this.productsRepository.findOne({
      where: { shopifyId, store: { id: storeId } },
      relations: ['variants'],
    });

    if (!product) {
      product = new Product();
      product.shopifyId = shopifyId;
      product.store = { id: storeId } as Store;
    }

    Object.assign(product, productData);

    // Handle variants
    if (variants && Array.isArray(variants)) {
      product.variants = variants.map((v: any) => {
        let variant = product.variants?.find((pv) => pv.shopifyVariantId === v.shopifyVariantId);
        if (!variant) {
          variant = new ProductVariant();
          variant.shopifyVariantId = v.shopifyVariantId;
        }
        Object.assign(variant, v);
        variant.product = product;
        return variant;
      });
    }

    const savedProduct = await this.productsRepository.save(product);

    // Generate description if not present and images exist
    if (!savedProduct.imageDescription && savedProduct.images?.length > 0) {
      try {
        // Only generate if it's a local path, but Shopify images are URLs. 
        // generateImageDescription expects a local path. 
        if (!savedProduct.images[0].startsWith('http')) {
          savedProduct.imageDescription = await this.generateImageDescription(savedProduct.images[0]);
          await this.productsRepository.save(savedProduct);
        }
      } catch (err) {
        console.error('Failed to generate image description for shopify product:', err);
      }
    }

    return savedProduct;
  }

  async findAll(
    user: User, 
    storeId?: string,
    page?: number,
    limit?: number,
  ): Promise<{ items: Product[]; total: number; page: number; limit: number } | Product[]> {
    const query = this.productsRepository.createQueryBuilder('product')
      .leftJoinAndSelect('product.category', 'category')
      .leftJoinAndSelect('product.rayon', 'rayon')
      .leftJoinAndSelect('product.variants', 'variants')
      .leftJoinAndSelect('product.store', 'store');

    if (storeId) {
      await this.validateStoreAccess(user, storeId);
      query.andWhere('store.id = :storeId', { storeId });
    } else {
      if (user.role === UserRole.OPERATOR) {
        const op = await this.storesRepository.manager.findOne(User, {
          where: { id: user.id },
          relations: ['assignedStore']
        });
        if (op && op.assignedStore) {
          query.andWhere('store.id = :storeId', { storeId: op.assignedStore.id });
        } else {
          return (page !== undefined && limit !== undefined)
            ? { items: [], total: 0, page, limit }
            : [];
        }
      } else if (user.role === UserRole.STORE_OWNER) {
        query.andWhere('store.ownerId = :ownerId', { ownerId: user.id });
      }
    }

    if (page === undefined || limit === undefined) {
      return query.orderBy('product.createdAt', 'DESC').getMany();
    }

    const total = await query.getCount();
    const items = await query
      .orderBy('product.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return { items, total, page, limit };
  }

  async findOne(id: string, user: User) {
    const product = await this.productsRepository.findOne({
      where: { id },
      relations: ['store', 'store.owner', 'category', 'rayon', 'variants']
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    await this.validateStoreAccess(user, product.store.id);

    return product;
  }

  async update(id: string, updateProductDto: UpdateProductDto, user: User) {
    const product = await this.findOne(id, user);

    const { categoryId, rayonId, variants, ...productData } = updateProductDto as any;

    if (categoryId) {
      const category = await this.categoriesRepository.findOne({ where: { id: categoryId } });
      if (category) product.category = category;
    }

    if (rayonId) {
      const rayon = await this.rayonsRepository.findOne({ where: { id: rayonId } });
      if (rayon) product.rayon = rayon;
    }

    if (variants && Array.isArray(variants)) {
      product.variants = variants.map((v: any) => {
        const variant = new ProductVariant();
        variant.characteristics = v.characteristics || {};
        variant.price = v.price || product.price;
        variant.quantity = v.quantity || 0;
        variant.available = v.available !== undefined ? v.available : true;
        variant.img = v.img || undefined;
        variant.product = product;
        return variant;
      });
    }

    if (productData.images && productData.images.length > 0 && 
        (!product.images || product.images[0] !== productData.images[0])) {
      product.imageDescription = await this.generateImageDescription(productData.images[0]);
    }

    Object.assign(product, productData);

    const savedProduct = await this.productsRepository.save(product);

    const productWithVariants = await this.productsRepository.findOne({
      where: { id: savedProduct.id },
      relations: ['variants', 'store', 'category'],
    });

    if (!productWithVariants) return savedProduct as any;

    // Push to Shopify if store is connected
    const store = productWithVariants.store;
    if (store?.shopifyConnected && store?.shopifyDomain) {
      const freshStore = await this.storesRepository.findOne({ where: { id: store.id } });
      if (freshStore?.shopifyConnected) {
        const shopifyId = await this.shopifyService.pushProduct(freshStore, productWithVariants);
        if (shopifyId) {
          await this.productsRepository.update(savedProduct.id, { shopifyId });
          productWithVariants.shopifyId = shopifyId;
        }
      }
    }

    return productWithVariants;
  }

  async remove(id: string, user: User) {
    const product = await this.findOne(id, user);
    
    // Delete from Shopify if linked
    if (product.shopifyId && product.store?.shopifyConnected && product.store?.shopifyDomain) {
      await this.shopifyService.deleteProduct(product.store, product.shopifyId);
    }

    return await this.productsRepository.remove(product);
  }

  async softDeleteByShopifyId(shopifyId: string, storeId: string) {
    const product = await this.productsRepository.findOne({
      where: { shopifyId, store: { id: storeId } },
    });
    if (product) {
      // For now we just remove it as requested by the sync logic
      await this.productsRepository.remove(product);
    }
  }

  async findAllForStore(storeId: string): Promise<Product[]> {
    return this.productsRepository.find({
      where: { store: { id: storeId } },
      relations: ['variants', 'category', 'store'],
    });
  }

  // Public methods for storefront (no auth required)
  async findAllPublic(storeId: string): Promise<Product[]> {
    return this.productsRepository.find({
      where: { store: { id: storeId } },
      relations: ['variants', 'category'],
      order: { createdAt: 'DESC' },
    });
  }

  async findCategoriesPublic(storeId: string) {
    return await this.categoriesRepository.find({ where: { store: { id: storeId } } });
  }

  async updateShopifyId(productId: string, shopifyId: string): Promise<void> {
    await this.productsRepository.update(productId, { shopifyId });
  }

  async findCategories(storeId: string, user: User) {
    await this.validateStoreAccess(user, storeId);
    return await this.categoriesRepository.find({ where: { store: { id: storeId } } });
  }

  async createCategory(name: string, storeId: string, user: User) {
    const store = await this.validateStoreAccess(user, storeId);
    const category = this.categoriesRepository.create({ name, store });
    return await this.categoriesRepository.save(category);
  }

  async findRayons(storeId: string, user: User) {
    await this.validateStoreAccess(user, storeId);
    return await this.rayonsRepository.find({ where: { store: { id: storeId } } });
  }

  async createRayon(name: string, storeId: string, user: User) {
    const store = await this.validateStoreAccess(user, storeId);
    const rayon = this.rayonsRepository.create({ name, store });
    return await this.rayonsRepository.save(rayon);
  }

  async incrementAskAbout(productId: string) {
    await this.productsRepository.update(productId, {
      numberOfAskAbout: () => '"numberOfAskAbout" + 1'
    });
  }

  private async generateImageDescription(imagePath: string): Promise<string> {
    const filename = path.basename(imagePath);
    const fullPath = path.join(process.cwd(), 'uploads', 'products', filename);

    if (!fs.existsSync(fullPath)) {
      console.error(`Image not found at path: ${fullPath}`);
      return '';
    }

    const imageBuffer = fs.readFileSync(fullPath);
    const base64Image = imageBuffer.toString('base64');

    const visionModel = new ChatOpenAI({
      apiKey: this.configService.get('OPENAI_API_KEY'),
      model: 'gpt-4o-mini',
      temperature: 0,
    });

    const prompt = "Analyze this product image and return a brief, effective search query string containing the product name, brand, color, and key visual details. No formatting, no labels. Example: Blue Puma running jacket PUMATECH";

    try {
      const message = new HumanMessage({
        content: [
          { type: 'text', text: prompt },
          { 
            type: 'image_url', 
            image_url: { url: `data:image/jpeg;base64,${base64Image}` } 
          },
        ],
      });

      const response = await visionModel.invoke([message]);
      return typeof response.content === 'string' ? response.content : '';
    } catch (error) {
      console.error('Error generating image description:', error);
      return '';
    }
  }
}
