import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Store, WilayaDeliveryConfig } from './entities/store.entity';
import { Category } from './entities/category.entity';
import { OrderStatusConfig } from './entities/order-status-config.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import { StatusConfigDto } from './dto/status-config.dto';
import { removeUploadedFile } from '../../utils/upload.utils';
import { OrderStatus } from '../orders/entities/order.entity';

@Injectable()
export class StoresService {
  constructor(
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
    @InjectRepository(Category)
    private categoriesRepository: Repository<Category>,
    @InjectRepository(OrderStatusConfig)
    private statusConfigsRepository: Repository<OrderStatusConfig>,
  ) {}

  async create(
    createStoreDto: CreateStoreDto,
    owner: User,
    imagePath?: string,
  ) {
    if (owner.role !== UserRole.STORE_OWNER) {
      throw new ForbiddenException('Only store owners can create stores');
    }

    const { categories, supportedWilayas, deliveryCompanies, ...storeData } =
      createStoreDto;

    const store = this.storesRepository.create({
      ...storeData,
      image: imagePath,
      owner,
      supportedWilayas: this.validateWilayas(supportedWilayas ?? []),
      deliveryCompanies: deliveryCompanies ?? [],
    });

    if (categories && categories.length > 0) {
      store.categories = await this.resolveCategories(categories);
    }

    const savedStore = await this.storesRepository.save(store);

    // Seed default status configs
    await this.seedStatusConfigs(savedStore);

    return savedStore;
  }

  async findAll(user: User) {
    if (user.role === UserRole.STORE_OWNER) {
      return await this.storesRepository.find({
        where: { owner: { id: user.id } },
        relations: ['categories', 'operators'],
        order: { createdAt: 'ASC' },
      });
    } else if (user.role === UserRole.OPERATOR) {
      return await this.storesRepository.find({
        where: { operators: { id: user.id } },
        relations: ['categories', 'operators'],
        order: { createdAt: 'ASC' },
      });
    }
    return [];
  }

  async findAllAdmin(
    page: number = 1,
    limit: number = 10,
    ownerId?: string,
    orderBy: 'revenue' | 'createdAt' = 'createdAt',
    orderDir: 'ASC' | 'DESC' = 'DESC',
  ) {
    const query = this.storesRepository
      .createQueryBuilder('store')
      .leftJoinAndSelect('store.owner', 'owner')
      .leftJoinAndSelect('store.categories', 'categories')
      .leftJoinAndSelect('store.operators', 'operators');

    if (ownerId) {
      query.andWhere('owner.id = :ownerId', { ownerId });
    }

    if (orderBy === 'revenue') {
      query.orderBy('store.revenue', orderDir);
    } else {
      query.orderBy('store.createdAt', orderDir);
    }

    const [data, total] = await query
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { data, total };
  }

  async findOne(id: string) {
    const store = await this.storesRepository.findOne({
      where: { id },
      relations: ['categories', 'owner', 'operators', 'statusConfigs'],
    });

    if (!store) {
      throw new NotFoundException(`Store with ID ${id} not found`);
    }

    return store;
  }

  /** findOne, restricted to the store's owner and its assigned operators. */
  async findOneForUser(id: string, user: User) {
    const store = await this.findOne(id);
    const isOwner = store.owner?.id === user.id;
    const isOperator =
      user.role === UserRole.OPERATOR &&
      store.operators?.some((op) => op.id === user.id);
    if (!isOwner && !isOperator) {
      throw new ForbiddenException('You do not have access to this store');
    }
    return store;
  }

  async update(
    id: string,
    updateStoreDto: UpdateStoreDto,
    user: User,
    imagePath?: string,
  ) {
    const store = await this.findOne(id);

    if (user.role !== UserRole.STORE_OWNER || store.owner.id !== user.id) {
      throw new ForbiddenException(
        'You do not have permission to update this store',
      );
    }

    const { categories, supportedWilayas, deliveryCompanies, ...storeData } =
      updateStoreDto;

    const previousImage = store.image;
    if (imagePath) store.image = imagePath;

    Object.assign(store, storeData);

    if (supportedWilayas !== undefined) {
      store.supportedWilayas = this.validateWilayas(supportedWilayas);
    }

    if (deliveryCompanies !== undefined) {
      store.deliveryCompanies = deliveryCompanies;
    }

    if (categories !== undefined) {
      store.categories = await this.resolveCategories(categories);
    }

    const saved = await this.storesRepository.save(store);
    if (imagePath && previousImage && previousImage !== imagePath) {
      await removeUploadedFile(previousImage);
    }
    return saved;
  }

  async remove(id: string, user: User) {
    const store = await this.findOne(id);

    if (user.role !== UserRole.STORE_OWNER || store.owner.id !== user.id) {
      throw new ForbiddenException(
        'You do not have permission to delete this store',
      );
    }

    // Products are deleted by the DB cascade, so collect their image files first
    const productImages: { images: string[] | null }[] = await this.storesRepository.manager.query(
      'SELECT images FROM products WHERE "storeId" = $1',
      [store.id],
    );
    const files = [store.image, ...productImages.flatMap((p) => p.images ?? [])];

    const removed = await this.storesRepository.remove(store);
    for (const file of files) await removeUploadedFile(file);
    return removed;
  }

  async findByOperator(user: User): Promise<Store | null> {
    const operator = await this.storesRepository.manager.findOne(User, {
      where: { id: user.id },
      relations: ['assignedStore'],
    });
    return operator?.assignedStore || null;
  }

  private validateWilayas(wilayas: unknown[]): WilayaDeliveryConfig[] {
    const isPrice = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0;
    for (const w of wilayas as any[]) {
      if (
        !w ||
        typeof w !== 'object' ||
        !Number.isInteger(w.wilayaId) ||
        w.wilayaId < 1 ||
        typeof w.wilayaName !== 'string' ||
        !isPrice(w.homePriceDA) ||
        !isPrice(w.officePriceDA)
      ) {
        throw new BadRequestException(
          'Each supported wilaya needs wilayaId, wilayaName and non-negative homePriceDA / officePriceDA',
        );
      }
    }
    return wilayas as WilayaDeliveryConfig[];
  }

  private async resolveCategories(
    categoryNames: string[],
  ): Promise<Category[]> {
    const categories: Category[] = [];

    for (const name of categoryNames) {
      let category = await this.categoriesRepository.findOne({
        where: { name },
      });

      if (!category) {
        category = this.categoriesRepository.create({ name, isDefault: false });
        category = await this.categoriesRepository.save(category);
      }

      categories.push(category);
    }

    return categories;
  }

  async seedDefaults() {
    // Seed Categories
    const defaults = [
      'Electronics',
      'Fashion',
      'Grocery',
      'Restaurant',
      'Pharmacy',
      'Beauty',
    ];
    for (const name of defaults) {
      const exists = await this.categoriesRepository.findOne({
        where: { name },
      });
      if (!exists) {
        await this.categoriesRepository.save(
          this.categoriesRepository.create({ name, isDefault: true }),
        );
      }
    }

    // Seed Status Configs for existing stores
    const stores = await this.storesRepository.find();
    for (const store of stores) {
      const count = await this.statusConfigsRepository.count({
        where: { storeId: store.id },
      });
      if (count === 0) {
        await this.seedStatusConfigs(store);
      }
    }
  }

  // ── Order Status Configuration ───────────────────────────────────────────

  async getStatusConfigs(storeId: string) {
    const configs = await this.statusConfigsRepository.find({
      where: { storeId },
      order: { position: 'ASC' },
    });

    if (configs.length === 0) {
      const store = await this.findOne(storeId);
      return await this.seedStatusConfigs(store);
    }

    return configs;
  }

  async updateStatusConfigs(
    storeId: string,
    configs: StatusConfigDto[],
    user: User,
  ) {
    const store = await this.findOne(storeId);
    if (user.role !== UserRole.STORE_OWNER || store.owner.id !== user.id) {
      throw new ForbiddenException(
        'You do not have permission to update this store',
      );
    }

    if (configs.length === 0) {
      throw new BadRequestException('At least one status is required');
    }
    if (new Set(configs.map((c) => c.key)).size !== configs.length) {
      throw new BadRequestException('Status keys must be unique');
    }

    // Replace all configs atomically. Orders reference statuses by key, so ids
    // are always regenerated (client ids could belong to another store).
    return await this.statusConfigsRepository.manager.transaction(
      async (manager) => {
        const repo = manager.getRepository(OrderStatusConfig);
        await repo.delete({ storeId });
        const newConfigs = repo.create(
          configs.map((c, index) => ({
            key: c.key,
            labelEn: c.labelEn,
            labelFr: c.labelFr,
            labelAr: c.labelAr,
            color: c.color,
            isProblem: c.isProblem,
            canTransitionFromAnywhere: c.canTransitionFromAnywhere,
            storeId,
            position: index,
          })),
        );
        return await repo.save(newConfigs);
      },
    );
  }

  async resetStatusConfigs(storeId: string, user: User) {
    const store = await this.findOne(storeId);
    if (user.role !== UserRole.STORE_OWNER || store.owner.id !== user.id) {
      throw new ForbiddenException(
        'You do not have permission to update this store',
      );
    }

    await this.statusConfigsRepository.delete({ storeId });
    return await this.seedStatusConfigs(store);
  }

  async updateCancellationBoundary(
    storeId: string,
    position: number | null,
    user: User,
  ) {
    const store = await this.findOne(storeId);
    if (user.role !== UserRole.STORE_OWNER || store.owner.id !== user.id) {
      throw new ForbiddenException(
        'You do not have permission to update this store',
      );
    }
    if (position !== null) {
      const count = await this.statusConfigsRepository.count({
        where: { storeId },
      });
      if (position > count) {
        throw new BadRequestException(
          `Cancellation boundary must be between 0 and ${count}`,
        );
      }
    }
    store.cancellationBoundaryPosition = position;
    return await this.storesRepository.save(store);
  }

  private async seedStatusConfigs(store: Store) {
    const defaults = this.getDefaultStatusConfigs(store.id);
    const configs = defaults.map((d, index) => {
      return this.statusConfigsRepository.create({
        ...d,
        position: index,
      });
    });
    return await this.statusConfigsRepository.save(configs);
  }

  private getDefaultStatusConfigs(storeId: string) {
    return [
      {
        storeId,
        key: OrderStatus.PENDING,
        labelEn: 'Pending',
        labelFr: 'En attente',
        labelAr: 'قيد الانتظار',
        color: '#94a3b8',
        isProblem: false,
        canTransitionFromAnywhere: false,
      },
      {
        storeId,
        key: OrderStatus.CONFIRMED,
        labelEn: 'Confirmed',
        labelFr: 'Confirmée',
        labelAr: 'تم التأكيد',
        color: '#3b82f6',
        isProblem: false,
        canTransitionFromAnywhere: false,
      },
      {
        storeId,
        key: OrderStatus.PREPARING,
        labelEn: 'Preparing',
        labelFr: 'En préparation',
        labelAr: 'قيد التحضير',
        color: '#f59e0b',
        isProblem: false,
        canTransitionFromAnywhere: false,
      },
      {
        storeId,
        key: OrderStatus.SHIPPED,
        labelEn: 'Shipped',
        labelFr: 'Expédiée',
        labelAr: 'تم الشحن',
        color: '#8b5cf6',
        isProblem: false,
        canTransitionFromAnywhere: false,
      },
      {
        storeId,
        key: OrderStatus.DELIVERED,
        labelEn: 'Delivered',
        labelFr: 'Livrée',
        labelAr: 'تم التسليم',
        color: '#10b981',
        isProblem: false,
        canTransitionFromAnywhere: false,
      },
      {
        storeId,
        key: 'problem',
        labelEn: 'Problem',
        labelFr: 'Problème',
        labelAr: 'مشكلة',
        color: '#e11d48',
        isProblem: true,
        canTransitionFromAnywhere: true,
      },
      {
        storeId,
        key: OrderStatus.CANCELLED,
        labelEn: 'Cancelled',
        labelFr: 'Annulée',
        labelAr: 'ملغاة',
        color: '#ef4444',
        isProblem: false,
        canTransitionFromAnywhere: false,
      },
      {
        storeId,
        key: OrderStatus.RETURNED,
        labelEn: 'Returned',
        labelFr: 'Retournée',
        labelAr: 'مرتجعة',
        color: '#f97316',
        isProblem: false,
        canTransitionFromAnywhere: false,
      },
      {
        storeId,
        key: OrderStatus.REFUNDED,
        labelEn: 'Refunded',
        labelFr: 'Remboursée',
        labelAr: 'تم الاسترجاع',
        color: '#6366f1',
        isProblem: false,
        canTransitionFromAnywhere: false,
      },
    ];
  }
}
