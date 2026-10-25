import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
  Inject,
  forwardRef,
} from '@nestjs/common';
import axios from 'axios';
import { isValidAlgerianPhone, normalizeAlgerianPhone } from '../../utils/phone.utils';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Customer, CustomerAddress } from './entities/customer.entity';
import { Store } from '../stores/entities/store.entity';
import { User, UserRole } from '../users/entities/user.entity';
import {
  CreateAddressDto,
  CreateCustomerDto,
  CustomerQueryDto,
  CustomerSegment,
  CustomerSort,
  UpdateCustomerDto,
} from './dto/create-customer.dto';
import { ShopifyService } from '../shopify/shopify.service';
import { wilayasData } from './data/wilayas';
import { communesData } from './data/communes';

/** Order statuses that count as a successful (paid) cash-on-delivery order */
const DELIVERED_STATUSES = ['delivered'];
const CANCELLED_STATUSES = ['cancelled'];
const RETURNED_STATUSES = ['returned', 'refunded'];

@Injectable()
export class CustomersService {
  private readonly logger = new Logger(CustomersService.name);
  constructor(
    @InjectRepository(Customer)
    private customersRepository: Repository<Customer>,
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
    @Inject(forwardRef(() => ShopifyService))
    private shopifyService: ShopifyService,
  ) {}

  private async getStoreWithShopify(storeId: string): Promise<Store | null> {
    return this.storesRepository.findOne({ where: { id: storeId } });
  }

  /**
   * Owners and the store's operators (who confirm orders and fix addresses) can
   * read and edit customers; only owners can delete them.
   */
  private async validateStoreAccess(user: User, storeId: string, mode: 'edit' | 'delete' = 'edit'): Promise<Store> {
    const store = await this.storesRepository.findOne({
      where: { id: storeId },
      relations: ['owner'],
    });

    if (!store) throw new NotFoundException('Store not found');

    if (user.role === UserRole.STORE_OWNER && store.owner?.id === user.id) return store;
    if (user.role === UserRole.ADMIN) return store;

    if (user.role === UserRole.OPERATOR && mode === 'edit') {
      const operator = await this.storesRepository.manager.findOne(User, {
        where: { id: user.id },
        relations: ['assignedStore'],
      });
      if (operator?.assignedStore?.id === storeId) return store;
    }

    throw new ForbiddenException('You do not have access to this store');
  }

  private normalizePhone(phone: string): string | null {
    return normalizeAlgerianPhone(phone);
  }

  /** Validates and normalizes a phone, and refuses a number already used in the store */
  private async checkPhone(phone: string, storeId: string, exceptId?: string): Promise<string> {
    if (!isValidAlgerianPhone(phone)) {
      throw new BadRequestException('Enter a valid Algerian phone number (e.g. 0555 12 34 56)');
    }
    const normalized = this.normalizePhone(phone)!;
    const existing = await this.customersRepository.findOne({ where: { phone: normalized, storeId } });
    if (existing && existing.id !== exceptId) {
      throw new ConflictException({
        message: `${existing.name} already uses this phone number`,
        customerId: existing.id,
      });
    }
    return normalized;
  }

  /** Wilaya/commune names come from the official lists, never from the client */
  private resolveAddress(address?: CreateAddressDto | null): CustomerAddress | null {
    if (!address) return null;
    const wilaya = wilayasData.find((w) => Number(w.id) === address.wilayaId);
    const commune = communesData.find((c) => Number(c.id) === address.communeId);
    if (!wilaya) throw new BadRequestException('Unknown wilaya');
    if (!commune || Number(commune.wilaya_id) !== address.wilayaId) {
      throw new BadRequestException('This commune is not in the selected wilaya');
    }
    return {
      wilayaId: address.wilayaId,
      wilayaName: wilaya.name,
      communeId: address.communeId,
      communeName: commune.name,
      street: address.street || undefined,
    };
  }

  async create(dto: CreateCustomerDto, user: User): Promise<Customer> {
    const store = await this.validateStoreAccess(user, dto.storeId);
    const phone = await this.checkPhone(dto.phone, store.id);

    const customer = this.customersRepository.create({
      name: dto.name,
      phone,
      email: dto.email?.toLowerCase() ?? undefined,
      address: this.resolveAddress(dto.address) ?? undefined,
      notes: dto.notes ?? null,
      tags: dto.tags ?? [],
      isBlocked: dto.isBlocked ?? false,
      store,
      storeId: store.id,
    });

    const savedCustomer = await this.customersRepository.save(customer);
    await this.pushToShopify(savedCustomer, true);
    return savedCustomer;
  }

  private async pushToShopify(customer: Customer, isNew: boolean) {
    const store = await this.getStoreWithShopify(customer.storeId);
    if (!store?.shopifyConnected || !store?.shopifyDomain || !store?.shopifyAccessToken) return;
    try {
      const accessToken = await this.shopifyService.refreshTokenIfNeeded(store);
      const shopifyId = await this.shopifyService.pushCustomerToShopify(store.shopifyDomain, accessToken, customer);
      if (isNew && shopifyId) {
        await this.customersRepository.update(customer.id, { shopifyCustomerId: shopifyId });
        customer.shopifyCustomerId = shopifyId;
      }
    } catch (err) {
      this.logger.error(`Failed to push customer to Shopify: ${err.message}`);
      if (err.response?.data) {
        this.logger.error(`Shopify details: ${JSON.stringify(err.response.data)}`);
      }
    }
  }

  async findOneByPhone(phone: string, storeId: string): Promise<Customer | null> {
    const normalizedPhone = this.normalizePhone(phone);
    if (!normalizedPhone) return null;
    return this.customersRepository.findOne({
      where: { phone: normalizedPhone, storeId }
    });
  }

  async findAll(user: User, query: CustomerQueryDto) {
    const { storeId, page = 1, limit = 20, search, wilayaId, communeId, tag, segment } = query;
    const sortBy = query.sortBy ?? CustomerSort.CREATED;
    const sortOrder = query.sortOrder ?? 'DESC';
    await this.validateStoreAccess(user, storeId);

    const lastOrder = '(SELECT MAX(o."createdAt") FROM orders o WHERE o."customerId" = customer.id)';
    const qb = this.customersRepository.createQueryBuilder('customer')
      .where('customer.storeId = :storeId', { storeId })
      .addSelect(lastOrder, 'last_order_at');

    if (wilayaId) qb.andWhere("customer.address->>'wilayaId' = :wilayaId", { wilayaId: String(wilayaId) });
    if (communeId) qb.andWhere("customer.address->>'communeId' = :communeId", { communeId: String(communeId) });
    if (tag) qb.andWhere('customer.tags @> :tag::jsonb', { tag: JSON.stringify([tag]) });

    if (segment === CustomerSegment.REPEAT) qb.andWhere('customer.totalOrders >= 2');
    if (segment === CustomerSegment.RETURNS) qb.andWhere('customer.totalReturns > 0');
    if (segment === CustomerSegment.BLOCKED) qb.andWhere('customer.isBlocked = true');

    if (search?.trim()) {
      const text = search.trim();
      const escaped = text.replace(/[\\%_]/g, (c) => `\\${c}`);
      qb.andWhere(new Brackets((w) => {
        w.where('customer.name ILIKE :text', { text: `%${escaped}%` })
          .orWhere('customer.email ILIKE :text', { text: `%${escaped}%` });
        // Phones are stored as 213XXXXXXXXX but typed as 0555…: match on the normalized digits
        const digits = text.replace(/\D/g, '');
        if (digits.length >= 3) {
          const local = digits.startsWith('0') ? digits.slice(1) : digits.startsWith('213') ? digits.slice(3) : digits;
          w.orWhere('customer.phone LIKE :phone', { phone: `%${local}%` });
        }
      }));
    }

    const sortColumns: Record<CustomerSort, string> = {
      [CustomerSort.CREATED]: 'customer.createdAt',
      [CustomerSort.ORDERS]: 'customer.totalOrders',
      [CustomerSort.SPENT]: 'customer.totalSpent',
      [CustomerSort.RETURNS]: 'customer.totalReturns',
      [CustomerSort.NAME]: 'customer.name',
      [CustomerSort.LAST_ORDER]: 'last_order_at',
    };
    qb.orderBy(sortColumns[sortBy], sortOrder, sortOrder === 'DESC' ? 'NULLS LAST' : 'NULLS FIRST')
      .addOrderBy('customer.id', 'ASC');

    const total = await qb.getCount();
    const { entities, raw } = await qb.skip((page - 1) * limit).take(limit).getRawAndEntities();
    const lastOrderById = new Map(raw.map((r) => [r.customer_id, r.last_order_at]));
    const items = entities.map((c) => ({ ...c, lastOrderAt: lastOrderById.get(c.id) ?? null }));

    return { items, total, page, limit };
  }

  async findOne(id: string, user: User, mode: 'edit' | 'delete' = 'edit'): Promise<Customer> {
    const customer = await this.customersRepository.findOne({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');
    await this.validateStoreAccess(user, customer.storeId, mode);
    return customer;
  }

  /**
   * Customer page data: the customer plus figures computed from their orders.
   * The delivery rate (delivered ÷ finished orders) is the key trust signal for
   * cash-on-delivery sellers.
   */
  async findOneWithStats(id: string, user: User) {
    const customer = await this.findOne(id, user);
    const row = await this.customersRepository.manager
      .createQueryBuilder()
      .from('orders', 'o')
      .select('COUNT(*)', 'orders')
      .addSelect(`COUNT(*) FILTER (WHERE o.status IN (:...delivered))`, 'delivered')
      .addSelect(`COUNT(*) FILTER (WHERE o.status IN (:...cancelled))`, 'cancelled')
      .addSelect(`COUNT(*) FILTER (WHERE o.status IN (:...returned))`, 'returned')
      .addSelect('MIN(o."createdAt")', 'firstOrderAt')
      .addSelect('MAX(o."createdAt")', 'lastOrderAt')
      .where('o."customerId" = :id', { id })
      .setParameters({ delivered: DELIVERED_STATUSES, cancelled: CANCELLED_STATUSES, returned: RETURNED_STATUSES })
      .getRawOne();

    const delivered = Number(row.delivered);
    const failed = Number(row.cancelled) + Number(row.returned);
    return {
      ...customer,
      stats: {
        orders: Number(row.orders),
        delivered,
        cancelled: Number(row.cancelled),
        returned: Number(row.returned),
        inProgress: Number(row.orders) - delivered - failed,
        // null until at least one order is finished (delivered, cancelled or returned)
        deliveryRate: delivered + failed > 0 ? Math.round((delivered / (delivered + failed)) * 100) : null,
        averageOrder: delivered > 0 ? Math.round(Number(customer.totalSpent) / delivered) : null,
        firstOrderAt: row.firstOrderAt,
        lastOrderAt: row.lastOrderAt,
      },
    };
  }

  async update(id: string, dto: UpdateCustomerDto, user: User): Promise<Customer> {
    const customer = await this.findOne(id, user);

    if (dto.name !== undefined) customer.name = dto.name;
    if (dto.phone !== undefined) customer.phone = await this.checkPhone(dto.phone, customer.storeId, customer.id);
    if (dto.email !== undefined) customer.email = dto.email ? dto.email.toLowerCase() : (null as any);
    if (dto.address !== undefined) customer.address = this.resolveAddress(dto.address) as CustomerAddress;
    if (dto.notes !== undefined) customer.notes = dto.notes || null;
    if (dto.tags !== undefined) customer.tags = dto.tags;
    if (dto.isBlocked !== undefined) customer.isBlocked = dto.isBlocked;

    const savedCustomer = await this.customersRepository.save(customer);
    await this.pushToShopify(savedCustomer, false);
    return savedCustomer;
  }

  /** Like Shopify: a customer with orders can't be deleted (orders would lose their buyer) */
  async remove(id: string, user: User): Promise<void> {
    const customer = await this.findOne(id, user, 'delete');

    const orderCount = await this.customersRepository.manager
      .createQueryBuilder()
      .from('orders', 'o')
      .where('o."customerId" = :id', { id })
      .getCount();
    if (orderCount > 0) {
      throw new ConflictException(
        `This customer has ${orderCount} order(s) and can't be deleted. Block them instead if you no longer want their orders.`,
      );
    }

    if (customer.shopifyCustomerId) {
      const store = await this.getStoreWithShopify(customer.storeId);
      if (store?.shopifyConnected && store?.shopifyDomain) {
        try {
          const accessToken = await this.shopifyService.refreshTokenIfNeeded(store);
          await axios.delete(
            `https://${store.shopifyDomain}/admin/api/2024-01/customers/${customer.shopifyCustomerId}.json`,
            { headers: { 'X-Shopify-Access-Token': accessToken } }
          );
          this.logger.log(`Customer ${customer.name} deleted from Shopify`);
        } catch (err) {
          this.logger.error(`Failed to delete customer from Shopify: ${err.message}`);
        }
      }
    }

    await this.customersRepository.remove(customer);
  }

  async getStoreStats(storeId: string, user: User) {
    await this.validateStoreAccess(user, storeId);

    const result = await this.customersRepository
      .createQueryBuilder('customer')
      .select('COUNT(customer.id)', 'totalCustomers')
      .addSelect('SUM(customer.totalSpent)', 'totalRevenue')
      .addSelect('SUM(customer.totalOrders)', 'totalOrders')
      .addSelect('SUM(customer.totalReturns)', 'totalReturns')
      .addSelect('COUNT(CASE WHEN customer.totalOrders >= 2 THEN 1 END)', 'repeatCustomers')
      .addSelect('COUNT(CASE WHEN customer.isBlocked = true THEN 1 END)', 'blockedCustomers')
      .where('customer.storeId = :storeId', { storeId })
      .getRawOne();

    return {
      totalCustomers: Number(result.totalCustomers) || 0,
      totalRevenue: Number(result.totalRevenue) || 0,
      totalOrders: Number(result.totalOrders) || 0,
      totalReturns: Number(result.totalReturns) || 0,
      repeatCustomers: Number(result.repeatCustomers) || 0,
      blockedCustomers: Number(result.blockedCustomers) || 0,
    };
  }

  /** Distinct tags used in the store, for the tag filter */
  async findTags(storeId: string, user: User): Promise<string[]> {
    await this.validateStoreAccess(user, storeId);
    const rows: { tag: string }[] = await this.customersRepository.query(
      'SELECT DISTINCT jsonb_array_elements_text(tags) AS tag FROM customers WHERE "storeId" = $1 ORDER BY tag',
      [storeId],
    );
    return rows.map((r) => r.tag);
  }

  // ── Shopify Sync Helpers ──────────────────────────────────────────────────

  async findByShopifyCustomerId(shopifyCustomerId: string, storeId: string): Promise<Customer | null> {
    return this.customersRepository.findOne({
      where: { shopifyCustomerId, storeId }
    });
  }

  async deleteByShopifyId(shopifyCustomerId: string, storeId: string): Promise<void> {
    const customer = await this.findByShopifyCustomerId(shopifyCustomerId, storeId);
    if (customer) {
      await this.customersRepository.remove(customer);
      this.logger.log(`Customer ${customer.name} deleted via Shopify webhook`);
    }
  }

  async findByPhone(phone: string, storeId: string): Promise<Customer | null> {
    const normalizedPhone = this.normalizePhone(phone);
    if (!normalizedPhone) return null;
    return this.customersRepository.findOne({
      where: { phone: normalizedPhone, storeId }
    });
  }

  async findByEmail(email: string, storeId: string): Promise<Customer | null> {
    if (!email) return null;
    return this.customersRepository.findOne({
      where: { email: email.toLowerCase(), storeId }
    });
  }

  async createFromShopify(data: any): Promise<Customer> {
    if (data.phone) data.phone = this.normalizePhone(data.phone);
    if (data.email) data.email = data.email.toLowerCase();
    const customer = this.customersRepository.create(data);
    return this.customersRepository.save(customer) as any;
  }

  async updateFromShopify(id: string, data: any): Promise<Customer> {
    if (data.phone) data.phone = this.normalizePhone(data.phone);
    if (data.email) data.email = data.email.toLowerCase();
    await this.customersRepository.update(id, data);
    const updated = await this.customersRepository.findOne({ where: { id } });
    if (!updated) throw new Error('Customer not found after update');
    return updated;
  }

  async findAllForStore(storeId: string): Promise<Customer[]> {
    return this.customersRepository.find({
      where: { storeId },
    });
  }
}
