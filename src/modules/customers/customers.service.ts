import { Injectable, NotFoundException, ForbiddenException, Logger, Inject, forwardRef } from '@nestjs/common';
import axios from 'axios';
import { normalizeAlgerianPhone } from '../../utils/phone.utils';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from './entities/customer.entity';
import { Store } from '../stores/entities/store.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto, UpdateCustomerStatsDto } from './dto/update-customer.dto';
import { ShopifyService } from '../shopify/shopify.service';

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

  private async validateStoreAccess(user: User, storeId: string): Promise<Store> {
    const store = await this.storesRepository.findOne({
      where: { id: storeId },
      relations: ['owner'],
    });

    if (!store) throw new NotFoundException('Store not found');

    if (user.role === UserRole.OPERATOR) {
      const operator = await this.storesRepository.manager.findOne(User, {
        where: { id: user.id },
        relations: ['assignedStore'],
      });
      if (!operator || operator.assignedStore?.id !== storeId) {
        throw new ForbiddenException('You are not assigned to this store');
      }
    } else if (user.role === UserRole.STORE_OWNER) {
      if (store.owner.id !== user.id) {
        throw new ForbiddenException('You do not own this store');
      }
    } else if (user.role !== UserRole.USER) {
      throw new ForbiddenException('Permission denied');
    }

    return store;
  }

  private normalizePhone(phone: string): string | null {
    return normalizeAlgerianPhone(phone);
  }

  async create(createCustomerDto: CreateCustomerDto, user: User): Promise<Customer> {
    const store = await this.validateStoreAccess(user, createCustomerDto.storeId);

    const customer = this.customersRepository.create({
      name: createCustomerDto.name,
      phone: this.normalizePhone(createCustomerDto.phone) || createCustomerDto.phone,
      address: createCustomerDto.address,
      store,
      storeId: store.id,
    });

    const savedCustomer = await this.customersRepository.save(customer);

    // Push to Shopify if connected
    const freshStore = await this.getStoreWithShopify(store.id);
    if (freshStore?.shopifyConnected && freshStore?.shopifyDomain && freshStore?.shopifyAccessToken) {
      try {
        const accessToken = await this.shopifyService.refreshTokenIfNeeded(freshStore);
        const shopifyId = await this.shopifyService.pushCustomerToShopify(
          freshStore.shopifyDomain,
          accessToken,
          savedCustomer
        );
        if (shopifyId) {
          await this.customersRepository.update(savedCustomer.id, { shopifyCustomerId: shopifyId });
          savedCustomer.shopifyCustomerId = shopifyId;
        }
      } catch (err) {
        this.logger.error(`Failed to push new customer to Shopify: ${err.message}`);
        if (err.response?.data) {
          this.logger.error(`Shopify 422 details: ${JSON.stringify(err.response.data)}`);
        }
      }
    }

    return savedCustomer;
  }

  async findOneByPhone(phone: string, storeId: string): Promise<Customer | null> {
    const normalizedPhone = this.normalizePhone(phone);
    if (!normalizedPhone) return null;
    return this.customersRepository.findOne({
      where: { phone: normalizedPhone, storeId }
    });
  }

  async findAll(
    user: User, 
    storeId?: string,
    page?: number,
    limit?: number,
    wilayaId?: number,
    communeId?: number,
    sortBy: 'orders' | 'returns' | 'spent' | 'createdAt' = 'createdAt',
    sortOrder: 'ASC' | 'DESC' = 'DESC',
    searchTerm?: string,
  ): Promise<{ items: Customer[]; total: number; page: number; limit: number } | Customer[]> {
    const query = this.customersRepository.createQueryBuilder('customer')
      .leftJoinAndSelect('customer.store', 'store');

    if (storeId) {
      await this.validateStoreAccess(user, storeId);
      query.andWhere('customer.storeId = :storeId', { storeId });
    } else {
      if (user.role === UserRole.OPERATOR) {
        const op = await this.storesRepository.manager.findOne(User, {
          where: { id: user.id },
          relations: ['assignedStore'],
        });
        if (op?.assignedStore) {
          query.andWhere('customer.storeId = :storeId', { storeId: op.assignedStore.id });
        } else {
          return (page !== undefined && limit !== undefined)
            ? { items: [], total: 0, page, limit }
            : [];
        }
      } else if (user.role === UserRole.STORE_OWNER) {
        query.andWhere('store.ownerId = :ownerId', { ownerId: user.id });
      }
    }

    if (wilayaId) {
      query.andWhere("customer.address->>'wilayaId' = :wilayaId", { wilayaId: String(wilayaId) });
    }

    if (communeId) {
      query.andWhere("customer.address->>'communeId' = :communeId", { communeId: String(communeId) });
    }

    if (searchTerm) {
      query.andWhere('(LOWER(customer.name) LIKE :search OR customer.phone LIKE :search)', { 
        search: `%${searchTerm.toLowerCase()}%` 
      });
    }

    // Apply Sorting
    const sortMap = {
      orders: 'customer.totalOrders',
      returns: 'customer.totalReturns',
      spent: 'customer.totalSpent',
      createdAt: 'customer.createdAt',
    };

    const orderField = sortMap[sortBy] || 'customer.createdAt';
    query.orderBy(orderField, sortOrder);

    if (page === undefined || limit === undefined) {
      return query.getMany();
    }

    const total = await query.getCount();
    const items = await query
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return { items, total, page, limit };
  }

  async findOne(id: string, user: User): Promise<Customer> {
    const customer = await this.customersRepository.findOne({
      where: { id },
      relations: ['store', 'store.owner'],
    });

    if (!customer) throw new NotFoundException('Customer not found');

    await this.validateStoreAccess(user, customer.storeId);
    return customer;
  }

  async update(id: string, updateCustomerDto: UpdateCustomerDto, user: User): Promise<Customer> {
    const customer = await this.findOne(id, user);
    Object.assign(customer, updateCustomerDto);
    const savedCustomer = await this.customersRepository.save(customer);

    // Push update to Shopify if connected
    const store = await this.getStoreWithShopify(savedCustomer.storeId);
    if (store?.shopifyConnected && store?.shopifyDomain && store?.shopifyAccessToken) {
      try {
        const accessToken = await this.shopifyService.refreshTokenIfNeeded(store);
        await this.shopifyService.pushCustomerToShopify(
          store.shopifyDomain,
          accessToken,
          savedCustomer
        );
      } catch (err) {
        this.logger.error(`Failed to push updated customer to Shopify: ${err.message}`);
        if (err.response?.data) {
          this.logger.error(`Shopify 422 details: ${JSON.stringify(err.response.data)}`);
        }
      }
    }

    return savedCustomer;
  }

  async updateStats(id: string, statsDto: UpdateCustomerStatsDto, user: User): Promise<Customer> {
    const customer = await this.findOne(id, user);

    if (statsDto.totalOrders !== undefined) customer.totalOrders = statsDto.totalOrders;
    if (statsDto.totalSpent !== undefined) customer.totalSpent = statsDto.totalSpent;
    if (statsDto.totalReturns !== undefined) customer.totalReturns = statsDto.totalReturns;

    return this.customersRepository.save(customer);
  }

  async incrementStats(
    id: string,
    delta: { orders?: number; spent?: number; returns?: number },
    user: User
  ): Promise<Customer> {
    const customer = await this.findOne(id, user);

    if (delta.orders) customer.totalOrders += delta.orders;
    if (delta.spent) customer.totalSpent = Number(customer.totalSpent) + delta.spent;
    if (delta.returns) customer.totalReturns += delta.returns;

    return this.customersRepository.save(customer);
  }

  async remove(id: string, user: User): Promise<void> {
    const customer = await this.findOne(id, user);

    // Delete from Shopify if linked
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
      .addSelect('COUNT(CASE WHEN customer.isActive = true THEN 1 END)', 'activeCustomers')
      .where('customer.storeId = :storeId', { storeId })
      .getRawOne();

    return {
      totalCustomers: Number(result.totalCustomers) || 0,
      totalRevenue: Number(result.totalRevenue) || 0,
      totalOrders: Number(result.totalOrders) || 0,
      totalReturns: Number(result.totalReturns) || 0,
      activeCustomers: Number(result.activeCustomers) || 0,
    };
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
