import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Inject,
  Logger,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Product, ProductOption, ProductStatus } from './entities/product.entity';
import { ProductCategory } from './entities/product-category.entity';
import { ProductVariant } from './entities/product-variant.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { Store } from '../stores/entities/store.entity';
import { CreateProductPayloadDto, ProductPayloadDto, ProductQueryDto } from './dto/create-product.dto';
import { ConfigService } from '@nestjs/config';
import { ChatOpenAI } from '@langchain/openai';
import { HumanMessage } from '@langchain/core/messages';
import * as fs from 'fs';
import * as path from 'path';
import { ShopifyService } from '../shopify/shopify.service';
import { removeUploadedFile } from '../../utils/upload.utils';

/** Tracked products at or below this total quantity are flagged as low stock */
export const LOW_STOCK_THRESHOLD = 5;
export const MAX_PRODUCT_IMAGES = 8;

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
    @InjectRepository(ProductCategory)
    private categoriesRepository: Repository<ProductCategory>,
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
    private configService: ConfigService,
    @Inject(forwardRef(() => ShopifyService))
    private shopifyService: ShopifyService,
  ) { }

  /** Throws unless the user owns (or operates) the store; used by the CSV importer */
  assertStoreAccess(user: User, storeId: string, mode: 'read' | 'write' = 'read') {
    return this.validateStoreAccess(user, storeId, mode);
  }

  /**
   * Read access: the owner and the store's operators. Write access (catalog
   * changes) is owner-only: operators confirm orders, they don't edit prices.
   */
  private async validateStoreAccess(user: User, storeId: string, mode: 'read' | 'write' = 'read') {
    const store = await this.storesRepository.findOne({
      where: { id: storeId },
      relations: ['owner']
    });

    if (!store) {
      throw new NotFoundException('Store not found');
    }

    if (user.role === UserRole.OPERATOR) {
      if (mode === 'write') {
        throw new ForbiddenException('Only the store owner can change products');
      }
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
    } else if (user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Permission denied');
    }

    return store;
  }

  // ── Variants & options ──────────────────────────────────────────────────

  /**
   * Validates options + variants together and builds the variant entities.
   * Existing variants are updated in place (same id) so stock history, order
   * links, chat refs and Shopify variant ids survive edits.
   */
  private buildVariants(
    dto: ProductPayloadDto,
    existing: ProductVariant[],
  ): { options: ProductOption[]; variants: ProductVariant[] } {
    const options = dto.options;
    const optionNames = options.map((o) => o.name);

    if (new Set(optionNames.map((n) => n.toLowerCase())).size !== optionNames.length) {
      throw new BadRequestException('Option names must be unique');
    }
    for (const option of options) {
      if (option.values.some((v) => !v)) {
        throw new BadRequestException(`Option "${option.name}" has an empty value`);
      }
      if (new Set(option.values.map((v) => v.toLowerCase())).size !== option.values.length) {
        throw new BadRequestException(`Option "${option.name}" has duplicate values`);
      }
    }

    if (options.length === 0 && dto.variants.length !== 1) {
      throw new BadRequestException('A product without options has exactly one variant');
    }

    const seenCombos = new Set<string>();
    const existingById = new Map(existing.map((v) => [v.id, v]));

    const variants = dto.variants.map((input, index) => {
      // Simple products: the single default variant has no option values
      const characteristics: Record<string, string> = {};
      if (options.length > 0) {
        const keys = Object.keys(input.characteristics || {});
        if (keys.length !== options.length || !optionNames.every((n) => keys.includes(n))) {
          throw new BadRequestException(`Variant ${index + 1} must have a value for each option: ${optionNames.join(', ')}`);
        }
        for (const option of options) {
          const value = String(input.characteristics[option.name] ?? '').trim();
          if (!option.values.includes(value)) {
            throw new BadRequestException(`Variant ${index + 1}: "${value}" is not a value of option "${option.name}"`);
          }
          characteristics[option.name] = value;
        }
        const combo = optionNames.map((n) => characteristics[n].toLowerCase()).join(' / ');
        if (seenCombos.has(combo)) {
          throw new BadRequestException(`Duplicate variant: ${optionNames.map((n) => characteristics[n]).join(' / ')}`);
        }
        seenCombos.add(combo);
      }

      const variant = (input.id && existingById.get(input.id)) || new ProductVariant();
      variant.characteristics = characteristics;
      variant.position = index;
      variant.price = input.price;
      // A compare-at price only makes sense above the selling price
      variant.compareAtPrice = input.compareAtPrice != null && input.compareAtPrice > input.price ? input.compareAtPrice : null;
      variant.costPrice = input.costPrice ?? null;
      variant.sku = input.sku || null;
      // Apply only the seller's change when they edited from a (possibly stale) screen
      variant.quantity = variant.id && input.quantityBase != null
        ? Math.max(0, variant.quantity + (input.quantity - input.quantityBase))
        : input.quantity;
      variant.img = input.img || undefined;
      variant.available = !dto.trackInventory || variant.quantity > 0;
      return variant;
    });

    // Drop option values no variant uses, so selectors only offer real choices
    const usedOptions = options.map((o) => ({
      name: o.name,
      values: o.values.filter((value) => variants.some((v) => v.characteristics[o.name] === value)),
    }));

    return { options: usedOptions, variants };
  }

  /** Mirror the cheapest variant's price on the product for lists and the storefront */
  private applyPriceSummary(product: Product) {
    const cheapest = [...product.variants].sort((a, b) => Number(a.price) - Number(b.price))[0];
    product.price = Number(cheapest.price);
    product.compareAtPrice = cheapest.compareAtPrice ?? null;
  }

  private async resolveCategory(categoryId: string | null | undefined, storeId: string) {
    if (!categoryId) return null;
    const category = await this.categoriesRepository.findOne({
      where: { id: categoryId, store: { id: storeId } },
    });
    if (!category) throw new BadRequestException('Category not found in this store');
    return category;
  }

  /**
   * Final image list. `refs` is the desired order: existing paths, plus "new:<i>"
   * for the i-th uploaded file. Only the product's own existing images are
   * accepted, so a request can't attach (and later delete) someone else's file.
   */
  private mergeImages(refs: string[] | undefined, uploaded: string[], previous: string[]): string[] {
    if (!refs) return [...previous, ...uploaded].slice(0, MAX_PRODUCT_IMAGES);
    const used = new Set<number>();
    const ordered = refs
      .map((ref) => {
        const match = /^new:(\d+)$/.exec(ref);
        if (!match) return previous.includes(ref) ? ref : null;
        used.add(Number(match[1]));
        return uploaded[Number(match[1])] ?? null;
      })
      .filter((img): img is string => !!img);
    const leftovers = uploaded.filter((_, i) => !used.has(i));
    return [...new Set([...ordered, ...leftovers])].slice(0, MAX_PRODUCT_IMAGES);
  }

  private assertPublishable(status: ProductStatus, images: string[]) {
    if (status === ProductStatus.ACTIVE && images.length === 0) {
      throw new BadRequestException('Add at least one image before making the product active (or save it as a draft)');
    }
  }

  // ── CRUD ────────────────────────────────────────────────────────────────

  async create(dto: CreateProductPayloadDto, newImages: string[], user: User) {
    const store = await this.validateStoreAccess(user, dto.storeId, 'write');

    const images = this.mergeImages(dto.images, newImages, []);
    this.assertPublishable(dto.status, images);

    const { options, variants } = this.buildVariants(dto, []);

    const product = new Product();
    product.name = dto.name;
    product.description = dto.description?.trim() || '';
    product.status = dto.status;
    product.trackInventory = dto.trackInventory;
    product.options = options;
    product.images = images;
    product.variants = variants;
    product.category = await this.resolveCategory(dto.categoryId, store.id);
    product.store = store;
    product.creator = user;
    this.applyPriceSummary(product);

    const saved = await this.productsRepository.save(product);
    this.refreshImageDescription(saved.id, images[0]);

    return this.syncToShopify(await this.findOneOrFail(saved.id));
  }

  async update(id: string, dto: ProductPayloadDto, newImages: string[], user: User) {
    const product = await this.findOne(id, user, 'write');

    const previousImages = product.images ?? [];
    const images = this.mergeImages(dto.images, newImages, previousImages);
    this.assertPublishable(dto.status, images);

    const { options, variants } = this.buildVariants(dto, product.variants ?? []);

    product.name = dto.name;
    product.description = dto.description?.trim() || '';
    product.status = dto.status;
    product.trackInventory = dto.trackInventory;
    product.options = options;
    product.images = images;
    product.variants = variants;
    product.category = await this.resolveCategory(dto.categoryId, product.store.id);
    this.applyPriceSummary(product);

    await this.productsRepository.save(product);

    // Delete image files that are no longer used
    for (const img of previousImages.filter((img) => !images.includes(img))) {
      await removeUploadedFile(img);
    }
    if (images[0] && images[0] !== previousImages[0]) {
      this.refreshImageDescription(product.id, images[0]);
    }

    return this.syncToShopify(await this.findOneOrFail(product.id));
  }

  async setStatus(id: string, status: ProductStatus, user: User) {
    const product = await this.findOne(id, user, 'write');
    this.assertPublishable(status, product.images ?? []);
    product.status = status;
    await this.productsRepository.save(product);
    return this.syncToShopify(await this.findOneOrFail(product.id));
  }

  async remove(id: string, user: User) {
    const product = await this.findOne(id, user, 'write');

    if (product.shopifyId && product.store?.shopifyConnected && product.store?.shopifyDomain) {
      await this.shopifyService.deleteProduct(product.store, product.shopifyId);
    }

    const images = product.images ?? [];
    const removed = await this.productsRepository.remove(product);
    for (const img of images) await removeUploadedFile(img);
    return removed;
  }

  private async syncToShopify(product: Product) {
    const store = product.store;
    if (store?.shopifyConnected && store?.shopifyDomain) {
      const freshStore = await this.storesRepository.findOne({ where: { id: store.id } });
      if (freshStore?.shopifyConnected) {
        const shopifyId = await this.shopifyService.pushProduct(freshStore, product);
        if (shopifyId) {
          await this.productsRepository.update(product.id, { shopifyId });
          product.shopifyId = shopifyId;
        }
      }
    }
    return product;
  }

  private async findOneOrFail(id: string) {
    const product = await this.productsRepository.findOne({
      where: { id },
      relations: ['store', 'store.owner', 'category', 'variants'],
      order: { variants: { position: 'ASC' } },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async findOne(id: string, user: User, mode: 'read' | 'write' = 'read') {
    const product = await this.findOneOrFail(id);
    await this.validateStoreAccess(user, product.store.id, mode);
    return product;
  }

  async findAll(user: User, query: ProductQueryDto) {
    const { storeId, page = 1, limit = 20, search, status, categoryId, stock } = query;
    await this.validateStoreAccess(user, storeId);

    const qb = this.productsRepository.createQueryBuilder('product')
      .leftJoinAndSelect('product.category', 'category')
      .leftJoinAndSelect('product.variants', 'variants')
      .where('product.storeId = :storeId', { storeId });

    if (status) qb.andWhere('product.status = :status', { status });
    if (categoryId) qb.andWhere('category.id = :categoryId', { categoryId });
    if (search?.trim()) {
      // Escape LIKE wildcards so "%" or "_" are searched literally
      const term = `%${search.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      qb.andWhere(new Brackets((w) => {
        w.where('product.name ILIKE :term', { term })
          .orWhere('EXISTS (SELECT 1 FROM product_variants pv WHERE pv."productId" = product.id AND pv.sku ILIKE :term)', { term });
      }));
    }
    if (stock) {
      const totalQty = '(SELECT COALESCE(SUM(pv.quantity), 0) FROM product_variants pv WHERE pv."productId" = product.id)';
      qb.andWhere('product.trackInventory = true');
      qb.andWhere(stock === 'out' ? `${totalQty} = 0` : `${totalQty} BETWEEN 1 AND :low`, { low: LOW_STOCK_THRESHOLD });
    }

    const total = await qb.getCount();
    const items = await qb
      .orderBy('product.createdAt', 'DESC')
      .addOrderBy('variants.position', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    // Tab counts (Shopify-style All / Active / Draft / Archived)
    const rows = await this.productsRepository.createQueryBuilder('product')
      .select('product.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('product.storeId = :storeId', { storeId })
      .groupBy('product.status')
      .getRawMany<{ status: ProductStatus; count: string }>();
    const counts = { all: 0, active: 0, draft: 0, archived: 0 };
    for (const row of rows) {
      counts[row.status] = Number(row.count);
      counts.all += Number(row.count);
    }

    return { items, total, page, limit, counts };
  }

  /** Active products for the AI agent, in a stable order so p1/p1.v2 refs don't shift between turns */
  async findCatalog(storeId: string): Promise<Product[]> {
    return this.productsRepository.find({
      where: { store: { id: storeId }, status: ProductStatus.ACTIVE },
      relations: ['variants', 'category'],
      order: { createdAt: 'DESC', variants: { position: 'ASC' } },
    });
  }

  async findAllForStore(storeId: string): Promise<Product[]> {
    return this.productsRepository.find({
      where: { store: { id: storeId } },
      relations: ['variants', 'category', 'store'],
      order: { variants: { position: 'ASC' } },
    });
  }

  // ── Shopify sync ────────────────────────────────────────────────────────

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

    if (variants && Array.isArray(variants)) {
      product.variants = variants.map((v: any, index: number) => {
        let variant = product.variants?.find((pv) => pv.shopifyVariantId === v.shopifyVariantId);
        if (!variant) {
          variant = new ProductVariant();
          variant.shopifyVariantId = v.shopifyVariantId;
        }
        Object.assign(variant, v);
        variant.position = index;
        variant.available = !product.trackInventory || variant.quantity > 0;
        variant.product = product;
        return variant;
      });
      if (product.variants.length > 0) this.applyPriceSummary(product);
    }

    return this.productsRepository.save(product);
  }

  async softDeleteByShopifyId(shopifyId: string, storeId: string) {
    const product = await this.productsRepository.findOne({
      where: { shopifyId, store: { id: storeId } },
    });
    if (product) {
      // Products deleted on Shopify are archived here, so order history keeps its links
      product.status = ProductStatus.ARCHIVED;
      await this.productsRepository.save(product);
    }
  }

  async updateShopifyId(productId: string, shopifyId: string): Promise<void> {
    await this.productsRepository.update(productId, { shopifyId });
  }

  // ── Public (storefront) ─────────────────────────────────────────────────

  /** Storefront catalog: only what a shopper may see (no cost price, counters or AI notes) */
  async findAllPublic(storeId: string) {
    const products = await this.productsRepository.find({
      where: { store: { id: storeId }, status: ProductStatus.ACTIVE },
      relations: ['variants', 'category'],
      order: { createdAt: 'DESC', variants: { position: 'ASC' } },
    });
    return products.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      price: p.price,
      compareAtPrice: p.compareAtPrice,
      images: p.images,
      options: p.options,
      trackInventory: p.trackInventory,
      category: p.category ? { id: p.category.id, name: p.category.name } : null,
      storeId,
      variants: p.variants.map((v) => ({
        id: v.id,
        characteristics: v.characteristics,
        price: v.price,
        compareAtPrice: v.compareAtPrice,
        // Exact stock only matters when it's tracked
        quantity: p.trackInventory ? v.quantity : null,
        img: v.img,
        available: v.available,
      })),
    }));
  }

  async findCategoriesPublic(storeId: string) {
    return this.categoriesRepository.find({ where: { store: { id: storeId } }, order: { name: 'ASC' } });
  }

  // ── Categories ──────────────────────────────────────────────────────────

  async findCategories(storeId: string, user: User) {
    await this.validateStoreAccess(user, storeId);
    const rows = await this.categoriesRepository.createQueryBuilder('category')
      .leftJoin('category.products', 'product')
      .where('category.storeId = :storeId', { storeId })
      .select(['category.id AS id', 'category.name AS name'])
      .addSelect('COUNT(product.id)', 'productCount')
      .groupBy('category.id')
      .orderBy('category.name', 'ASC')
      .getRawMany<{ id: string; name: string; productCount: string }>();
    return rows.map((r) => ({ id: r.id, name: r.name, productCount: Number(r.productCount) }));
  }

  private async assertUniqueCategoryName(storeId: string, name: string, exceptId?: string) {
    const clash = await this.categoriesRepository.createQueryBuilder('category')
      .where('category.storeId = :storeId', { storeId })
      .andWhere('LOWER(category.name) = LOWER(:name)', { name })
      .andWhere(exceptId ? 'category.id != :exceptId' : '1=1', { exceptId })
      .getOne();
    if (clash) throw new ConflictException(`A category named "${name}" already exists`);
  }

  async createCategory(name: string, storeId: string, user: User) {
    const store = await this.validateStoreAccess(user, storeId, 'write');
    await this.assertUniqueCategoryName(storeId, name);
    const category = await this.categoriesRepository.save(this.categoriesRepository.create({ name, store }));
    return { id: category.id, name: category.name, productCount: 0 };
  }

  private async findCategoryForUser(id: string, user: User) {
    const category = await this.categoriesRepository.findOne({ where: { id }, relations: ['store'] });
    if (!category) throw new NotFoundException('Category not found');
    await this.validateStoreAccess(user, category.store.id, 'write');
    return category;
  }

  async renameCategory(id: string, name: string, user: User) {
    const category = await this.findCategoryForUser(id, user);
    await this.assertUniqueCategoryName(category.store.id, name, id);
    category.name = name;
    await this.categoriesRepository.save(category);
    return { id: category.id, name: category.name };
  }

  /** Products in the category are kept, just uncategorized */
  async removeCategory(id: string, user: User) {
    const category = await this.findCategoryForUser(id, user);
    await this.categoriesRepository.remove(category);
    return { id };
  }

  // ── AI agent helpers ────────────────────────────────────────────────────

  async incrementAskAbout(productId: string) {
    await this.productsRepository.update(productId, {
      numberOfAskAbout: () => '"numberOfAskAbout" + 1'
    });
  }

  /** Runs in the background: the seller shouldn't wait for the vision model */
  private refreshImageDescription(productId: string, imagePath?: string) {
    if (!imagePath || imagePath.startsWith('http') || !this.configService.get('OPENAI_API_KEY')) return;
    this.generateImageDescription(imagePath)
      .then(async (imageDescription) => {
        if (imageDescription) await this.productsRepository.update(productId, { imageDescription });
      })
      .catch((err) => this.logger.warn(`Image description failed for ${productId}: ${err?.message}`));
  }

  private async generateImageDescription(imagePath: string): Promise<string> {
    const filename = path.basename(imagePath);
    const fullPath = path.join(process.cwd(), 'uploads', 'products', filename);

    if (!fs.existsSync(fullPath)) {
      this.logger.warn(`Image not found at path: ${fullPath}`);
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
  }
}
