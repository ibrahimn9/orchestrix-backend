import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Order, OrderStatus, DeliveryType } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { Product } from '../products/entities/product.entity';
import { ProductVariant } from '../products/entities/product-variant.entity';
import { Customer } from '../customers/entities/customer.entity';
import { Store } from '../stores/entities/store.entity';
import { OrderStatusConfig } from '../stores/entities/order-status-config.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { CreateOrderDto } from './dto/create-order.dto';
import { CreatePublicOrderDto } from './dto/create-public-order.dto';
import { UpdateOrderDto, UpdateOrderStatusDto, ReturnOrderDto } from './dto/update-order.dto';
import { TwilioService } from '../whatsapp/twilio.service';
import { AiAgentsService } from '../ai-agents/ai-agents.service';
import { ShopifyService } from '../shopify/shopify.service';

// Side effects for default statuses (mapping keys to internal logic)
const STATUS_SIDE_EFFECTS = {
  CONFIRMED: OrderStatus.CONFIRMED,
  SHIPPED: OrderStatus.SHIPPED,
  DELIVERED: OrderStatus.DELIVERED,
  CANCELLED: OrderStatus.CANCELLED,
  RETURNED: OrderStatus.RETURNED,
};

// Statuses that are considered "active" (block re-ordering same items)
const TERMINAL_STATUSES = [OrderStatus.CANCELLED, OrderStatus.REFUNDED];

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectRepository(Order)
    private ordersRepository: Repository<Order>,
    @InjectRepository(OrderItem)
    private orderItemsRepository: Repository<OrderItem>,
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
    @InjectRepository(ProductVariant)
    private variantsRepository: Repository<ProductVariant>,
    @InjectRepository(Customer)
    private customersRepository: Repository<Customer>,
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
    private dataSource: DataSource,
    private twilioService: TwilioService,
    private aiAgentsService: AiAgentsService,
    private shopifyService: ShopifyService,
  ) { }

  // ── Access Control ────────────────────────────────────────────────────────

  private async validateStoreAccess(user: User, storeId: string): Promise<Store> {
    const store = await this.storesRepository.findOne({
      where: { id: storeId },
      relations: ['owner'],
    });
    if (!store) throw new NotFoundException('Store not found');

    if (user.role === UserRole.OPERATOR) {
      const op = await this.storesRepository.manager.findOne(User, {
        where: { id: user.id },
        relations: ['assignedStore'],
      });
      if (!op || op.assignedStore?.id !== storeId) {
        throw new ForbiddenException('You are not assigned to this store');
      }
    } else if (user.role === UserRole.STORE_OWNER) {
      if (store.owner.id !== user.id) {
        throw new ForbiddenException('You do not own this store');
      }
    }
    return store;
  }

  // ── Order Number Generator ────────────────────────────────────────────────

  private async generateOrderNumber(storeId: string): Promise<string> {
    const count = await this.ordersRepository.count({ where: { storeId } });
    const year = new Date().getFullYear();
    const seq = String(count + 1).padStart(5, '0');
    return `ORD-${year}-${seq}`;
  }

  // ── Calculate effective price for a product/variant considering offers ───

  private calculateEffectivePrice(
    product: Product,
    variant: ProductVariant | null,
    quantity: number,
  ): { unitPrice: number; discountAmount: number; lineTotal: number; hadOffer: boolean } {
    const basePrice = variant ? Number(variant.price) : Number(product.price);
    let discountAmount = 0;
    let hadOffer = false;

    if (
      product.offer &&
      product.discount > 0 &&
      (!product.discountExpiration || new Date(product.discountExpiration) > new Date())
    ) {
      hadOffer = true;
      if (product.discountType === 'percentage') {
        discountAmount = (basePrice * Number(product.discount)) / 100;
      } else {
        // Fixed discount
        discountAmount = Math.min(Number(product.discount), basePrice);
      }
    }

    const effectiveUnitPrice = basePrice - discountAmount;
    const lineTotal = effectiveUnitPrice * quantity;

    return {
      unitPrice: basePrice,
      discountAmount,
      lineTotal,
      hadOffer,
    };
  }

  // ── Resolve delivery fee from store's supported wilaya config ─────────────
  // Priority: explicit caller override > store config > 0 (free)

  private resolveDeliveryFee(
    store: Store,
    wilayaId: number | undefined,
    deliveryType: DeliveryType,
    explicitOverride?: number,
  ): number {
    // If caller provides an explicit fee, use it (operator override)
    if (explicitOverride !== undefined && explicitOverride !== null) {
      return explicitOverride;
    }

    if (!wilayaId || !store.supportedWilayas?.length) return 0;

    const config = store.supportedWilayas.find(
      (w) => Number(w.wilayaId) === Number(wilayaId),
    );

    if (!config) {
      // Wilaya not in store's supported list — still allow order, fee = 0
      return 0;
    }

    return deliveryType === DeliveryType.HOME
      ? Number(config.homePriceDA)
      : Number(config.officePriceDA);
  }

  // ── CREATE ────────────────────────────────────────────────────────────────

  async create(dto: CreateOrderDto, user: User): Promise<Order> {
    const store = await this.validateStoreAccess(user, dto.storeId);

    // Customer check moved into transaction for consistency if needed, 
    // but we can keep the initial check here for existence.
    if (dto.customerId) {
      const exists = await this.customersRepository.findOne({
        where: { id: dto.customerId, storeId: store.id },
      });
      if (!exists) {
        throw new NotFoundException('Customer not found in this store');
      }
    }

    // Use transaction to ensure atomicity
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const orderItems: OrderItem[] = [];
      let subtotal = 0;
      let totalDiscount = 0;

      for (const itemDto of dto.items) {
        // Lock the product row to prevent race conditions on inventory
        const product = await queryRunner.manager.findOne(Product, {
          where: { id: itemDto.productId, store: { id: store.id } },
          lock: { mode: 'pessimistic_write' },
        });

        if (!product) {
          throw new NotFoundException(`Product ${itemDto.productId} not found in this store`);
        }

        let variant: ProductVariant | null = null;
        if (itemDto.variantId) {
          variant = await queryRunner.manager.findOne(ProductVariant, {
            where: { id: itemDto.variantId, product: { id: product.id } },
            lock: { mode: 'pessimistic_write' },
          });
          if (!variant) {
            throw new NotFoundException(`Variant ${itemDto.variantId} not found for product ${product.name}`);
          }

          // Check stock
          if (variant.quantity < itemDto.quantity) {
            throw new BadRequestException(
              `Insufficient stock for ${product.name} (${JSON.stringify(variant.characteristics)}). Available: ${variant.quantity}, Requested: ${itemDto.quantity}`,
            );
          }

          // Deduct stock
          variant.quantity -= itemDto.quantity;
          if (variant.quantity === 0) variant.available = false;
          await queryRunner.manager.save(ProductVariant, variant);
        }

        // Calculate price with offer snapshot
        const pricing = this.calculateEffectivePrice(product, variant, itemDto.quantity);

        subtotal += pricing.unitPrice * itemDto.quantity;
        totalDiscount += pricing.discountAmount * itemDto.quantity;

        // Increment product sales counter
        product.numberOfSales += itemDto.quantity;
        await queryRunner.manager.save(Product, product);

        const item = new OrderItem();
        item.productId = product.id;
        item.variantId = variant?.id ?? null;
        item.quantity = itemDto.quantity;
        item.unitPrice = pricing.unitPrice;
        item.discountAmount = pricing.discountAmount;
        item.lineTotal = pricing.lineTotal;
        item.productName = product.name;
        item.variantCharacteristics = variant?.characteristics ?? null;
        item.hadOffer = pricing.hadOffer;
        item.returnedQuantity = 0;

        orderItems.push(item);
      }

      // ── Resolve delivery fee from store wilaya config ─────────────────────
      const deliveryFee = this.resolveDeliveryFee(
        store,
        dto.deliveryLocation?.wilayaId,
        dto.deliveryType,
        dto.deliveryFee, // optional override if caller provides one explicitly
      );

      const totalAmount = subtotal - totalDiscount + deliveryFee;
      const orderNumber = await this.generateOrderNumber(store.id);

      const order = new Order();
      order.orderNumber = orderNumber;
      order.storeId = store.id;
      order.customerId = dto.customerId ?? null;
      order.deliveryType = dto.deliveryType;
      order.deliveryLocation = dto.deliveryLocation as any ?? null;
      order.subtotal = subtotal;
      order.totalDiscount = totalDiscount;
      order.totalAmount = totalAmount;
      order.deliveryFee = deliveryFee;
      order.notes = dto.notes ?? null;
      order.status = OrderStatus.PENDING;
      order.statsRecorded = false;
      order.returnRecorded = false;

      const savedOrder = await queryRunner.manager.save(Order, order);

      // Increment customer total orders
      if (dto.customerId) {
        const customer = await queryRunner.manager.findOne(Customer, { where: { id: dto.customerId } });
        if (customer) {
          customer.totalOrders += 1;
          await queryRunner.manager.save(Customer, customer);
        }
      }

      // Attach items to order
      for (const item of orderItems) {
        item.orderId = savedOrder.id;
        await queryRunner.manager.save(OrderItem, item);
      }

      await queryRunner.commitTransaction();

      const finalOrder = await this.findOne(savedOrder.id, user);

      // ── Push to Shopify if connected ──────────────────────────────────────
      if (store.shopifyConnected && store.shopifyDomain) {
        try {
          const accessToken = await this.shopifyService.refreshTokenIfNeeded(store);
          const shopifyOrderId = await this.shopifyService.createOrder(
            store.shopifyDomain,
            accessToken,
            finalOrder,
          );
          if (shopifyOrderId) {
            await this.ordersRepository.update(finalOrder.id, { shopifyOrderId });
            finalOrder.shopifyOrderId = shopifyOrderId;
          }
        } catch (error) {
          this.logger.error(`Failed to push order ${finalOrder.orderNumber} to Shopify: ${error.message}`);
        }
      }

      return finalOrder;
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  // ── FIND ALL ─────────────────────────────────────────────────────────────

  async findAll(
    user: User,
    storeId?: string,
    status?: OrderStatus,
    customerId?: string,
    page?: number,
    limit?: number,
  ): Promise<{ items: Order[]; total: number; page: number; limit: number } | Order[]> {
    const query = this.ordersRepository
      .createQueryBuilder('order')
      .leftJoinAndSelect('order.items', 'items')
      .leftJoinAndSelect('order.customer', 'customer')
      .leftJoinAndSelect('order.store', 'store')
      .orderBy('order.createdAt', 'DESC');

    if (storeId) {
      await this.validateStoreAccess(user, storeId);
      query.andWhere('order.storeId = :storeId', { storeId });
    } else if (user.role === UserRole.OPERATOR) {
      const op = await this.storesRepository.manager.findOne(User, {
        where: { id: user.id },
        relations: ['assignedStore'],
      });
      if (!op?.assignedStore) {
        return (page !== undefined && limit !== undefined) 
          ? { items: [], total: 0, page, limit }
          : [];
      }
      query.andWhere('order.storeId = :storeId', { storeId: op.assignedStore.id });
    } else if (user.role === UserRole.STORE_OWNER) {
      query.andWhere('store.ownerId = :ownerId', { ownerId: user.id });
    }

    if (status) {
      query.andWhere('order.status = :status', { status });
    }

    if (customerId) {
      query.andWhere('order.customerId = :customerId', { customerId });
    }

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

  async findAllAdmin(): Promise<Order[]> {
    return this.ordersRepository.find({
      relations: ['items', 'customer', 'store'],
      order: { createdAt: 'DESC' },
    });
  }

  // ── FIND ONE ─────────────────────────────────────────────────────────────

  async findOne(id: string, user: User): Promise<Order> {
    const order = await this.ordersRepository.findOne({
      where: { id },
      relations: ['items', 'items.product', 'items.variant', 'customer', 'store', 'store.owner'],
    });

    if (!order) throw new NotFoundException('Order not found');
    await this.validateStoreAccess(user, order.storeId);
    return order;
  }

  // ── UPDATE STATUS ─────────────────────────────────────────────────────────

  async updateStatus(id: string, dto: UpdateOrderStatusDto, user: User): Promise<Order> {
    const order = await this.findOne(id, user);

    // Fetch store status config
    const configs = await this.storesRepository.manager.find(OrderStatusConfig, {
      where: { storeId: order.storeId },
      order: { position: 'ASC' },
    }) as any[];

    const currentConfig = configs.find(c => c.key === order.status);
    const targetConfig = configs.find(c => c.key === dto.status);

    if (!targetConfig) {
      throw new BadRequestException(`Status "${dto.status}" is not configured for this store`);
    }

    // Check if transition is allowed
    // Rule 1: Problem statuses (or any status with canTransitionFromAnywhere) can be triggered from anywhere
    // Rule 2: Otherwise, can only transition to the NEXT status in the sequence (position + 1)
    // Rule 3: Or if it's a "terminal" default status like CANCELLED/RETURNED
    
    const isAllowed = 
      targetConfig.canTransitionFromAnywhere || 
      (currentConfig && targetConfig.position === currentConfig.position + 1) ||
      [OrderStatus.CANCELLED, OrderStatus.RETURNED].includes(dto.status as any);

    if (!isAllowed) {
      throw new BadRequestException(
        `Cannot transition from "${order.status}" to "${dto.status}". Statuses must follow the defined order unless it is a problem or terminal state.`,
      );
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      order.status = dto.status;

      // Set timestamps & side effects based on key matching default statuses
      if (dto.status === OrderStatus.CONFIRMED) order.confirmedAt = new Date();
      if (dto.status === OrderStatus.SHIPPED) order.shippedAt = new Date();
      if (dto.status === OrderStatus.DELIVERED) {
        order.deliveredAt = new Date();

        // Record sale in stats (only once)
        if (!order.statsRecorded) {
          // Update customer stats
          if (order.customerId) {
            const customer = await queryRunner.manager.findOne(Customer, { where: { id: order.customerId } });
            if (customer) {
              customer.totalSpent = Number(customer.totalSpent) + Number(order.totalAmount);
              await queryRunner.manager.save(Customer, customer);
            }
          }

          // Update store revenue
          const store = await queryRunner.manager.findOne(Store, { where: { id: order.storeId } });
          if (store) {
            store.revenue = Number(store.revenue) + Number(order.totalAmount);
            await queryRunner.manager.save(Store, store);
          }

          order.statsRecorded = true;
        }
      }

      if (dto.status === OrderStatus.CANCELLED) {
        order.cancelledAt = new Date();
        if (dto.cancellationReason) order.cancellationReason = dto.cancellationReason;

        // Restore inventory on cancellation (only if not yet delivered)
        if (!order.statsRecorded) {
          await this.restoreInventory(order, queryRunner);
        }
      }

      if (dto.status === OrderStatus.RETURNED) {
        order.returnedAt = new Date();
        if (dto.returnReason) order.returnReason = dto.returnReason;
      }

      await queryRunner.manager.save(Order, order);
      await queryRunner.commitTransaction();

      const finalOrder = await this.findOne(id, user);

      // Sync status change to Shopify
      if (finalOrder.shopifyOrderId) {
        const store = await this.storesRepository.findOne({ where: { id: finalOrder.storeId } });
        if (store?.shopifyConnected && store?.shopifyDomain) {
          try {
            const accessToken = await this.shopifyService.refreshTokenIfNeeded(store);
            await this.shopifyService.updateOrderInShopify(
              store.shopifyDomain,
              accessToken,
              finalOrder.shopifyOrderId,
              dto.status
            );
          } catch (err) {
            this.logger.error(`Failed to sync order status to Shopify: ${err.message}`);
          }
        }
      }

      // Send WhatsApp notification asynchronously
      this.sendOrderStatusNotification(finalOrder, dto.status).catch(err => 
        this.logger.error(`Notification failed for order ${finalOrder.orderNumber}: ${err.message}`)
      );

      return finalOrder;
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  private async sendOrderStatusNotification(order: Order, statusKey: string) {
    try {
      // Find the store owner to check access (as required by findByStore)
      const agent = await this.aiAgentsService.findByStore(order.storeId, order.store.owner);
      if (!agent || !order.customer?.phone) return;

      const lang = agent.language || 'french';
      
      // Get the label for the new status in the agent's language
      const configs = await this.storesRepository.manager.find(OrderStatusConfig, {
        where: { storeId: order.storeId },
      }) as any[];
      
      const statusConfig = configs.find(c => c.key === statusKey);
      if (!statusConfig) return;

      let statusLabel = '';
      let message = '';

      if (lang === 'arabic') {
        statusLabel = statusConfig.labelAr;
        message = `مرحباً ${order.customer.name}، تم تحديث حالة طلبك #${order.orderNumber} إلى: ${statusLabel}. شكراً لتسوقكم معنا!`;
      } else if (lang === 'english') {
        statusLabel = statusConfig.labelEn;
        message = `Hello ${order.customer.name}, your order #${order.orderNumber} status has been updated to: ${statusLabel}. Thank you for shopping with us!`;
      } else {
        statusLabel = statusConfig.labelFr;
        message = `Bonjour ${order.customer.name}, le statut de votre commande #${order.orderNumber} a été mis à jour : ${statusLabel}. Merci de votre confiance !`;
      }

      await this.twilioService.sendOutbound(order.customer.phone, message);
      this.logger.log(`Order status notification sent to ${order.customer.phone} for order ${order.orderNumber}`);
    } catch (error) {
      this.logger.error(`Failed to send order status notification for order ${order.id}`, error);
    }
  }

  // ── PARTIAL RETURN ────────────────────────────────────────────────────────

  async processReturn(id: string, dto: ReturnOrderDto, user: User): Promise<Order> {
    const order = await this.findOne(id, user);

    if (![OrderStatus.DELIVERED, OrderStatus.RETURNED].includes(order.status as any)) {
      throw new BadRequestException('Order must be delivered before processing a return');
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      let totalRefund = 0;

      // If no items provided, assume full return of all remaining returnable items
      const itemsToProcess = dto.items || order.items.map(item => ({
        orderItemId: item.id,
        quantity: item.quantity - item.returnedQuantity
      })).filter(i => i.quantity > 0);

      for (const returnItem of itemsToProcess) {
        const orderItem = order.items.find((i) => i.id === returnItem.orderItemId);
        if (!orderItem) {
          throw new NotFoundException(`Order item ${returnItem.orderItemId} not found`);
        }

        const maxReturnable = orderItem.quantity - orderItem.returnedQuantity;
        if (returnItem.quantity > maxReturnable) {
          throw new BadRequestException(
            `Cannot return ${returnItem.quantity} of item "${orderItem.productName}". Max returnable: ${maxReturnable}`,
          );
        }

        // Restore inventory for returned quantity
        if (orderItem.variantId) {
          const variant = await queryRunner.manager.findOne(ProductVariant, {
            where: { id: orderItem.variantId },
            lock: { mode: 'pessimistic_write' },
          });
          if (variant) {
            variant.quantity += returnItem.quantity;
            variant.available = true;
            await queryRunner.manager.save(ProductVariant, variant);
          }
        }

        // Restore product sales counter
        if (orderItem.productId) {
          const product = await queryRunner.manager.findOne(Product, {
            where: { id: orderItem.productId },
            lock: { mode: 'pessimistic_write' },
          });
          if (product) {
            product.numberOfSales = Math.max(0, product.numberOfSales - returnItem.quantity);
            await queryRunner.manager.save(Product, product);
          }
        }

        // Calculate refund for this line
        const effectiveUnitPrice = orderItem.unitPrice - orderItem.discountAmount;
        totalRefund += effectiveUnitPrice * returnItem.quantity;

        orderItem.returnedQuantity += returnItem.quantity;
        await queryRunner.manager.save(OrderItem, orderItem);
      }

      // Update customer and store stats (only record return once)
      if (!order.returnRecorded && order.statsRecorded) {
        const finalRefundAmount = (dto.refundAmount !== undefined && dto.refundAmount !== null)
          ? Number(dto.refundAmount)
          : totalRefund;

        if (order.customerId) {
          const customer = await queryRunner.manager.findOne(Customer, { where: { id: order.customerId } });
          if (customer) {
            customer.totalReturns += 1;
            customer.totalSpent = Math.max(0, Number(customer.totalSpent) - finalRefundAmount);
            await queryRunner.manager.save(Customer, customer);
          }
        }

        // Deduct from store revenue
        const store = await queryRunner.manager.findOne(Store, { where: { id: order.storeId } });
        if (store) {
          store.revenue = Math.max(0, Number(store.revenue) - finalRefundAmount);
          await queryRunner.manager.save(Store, store);
        }

        order.returnRecorded = true;
      }

      if (dto.reason) order.returnReason = dto.reason;

      // Check if all items are fully returned — auto-transition to RETURNED
      const allReturned = order.items.every(
        (i) => i.returnedQuantity >= i.quantity,
      );
      if (allReturned) {
        order.status = OrderStatus.RETURNED;
        order.returnedAt = new Date();
      }

      await queryRunner.manager.save(Order, order);
      await queryRunner.commitTransaction();

      return this.findOne(id, user);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  // ── UPDATE (non-status fields) ─────────────────────────────────────────

  async update(id: string, dto: UpdateOrderDto, user: User): Promise<Order> {
    const order = await this.findOne(id, user);

    if ([OrderStatus.DELIVERED, OrderStatus.CANCELLED, OrderStatus.REFUNDED].includes(order.status as any)) {
      throw new BadRequestException(`Cannot update an order with status "${order.status}"`);
    }

    let isFunctionalUpdate = false;

    if (dto.deliveryType !== undefined) {
      order.deliveryType = dto.deliveryType;
      isFunctionalUpdate = true;
    }
    if (dto.deliveryLocation !== undefined) {
      order.deliveryLocation = dto.deliveryLocation as any;
      isFunctionalUpdate = true;
    }
    if (dto.deliveryFee !== undefined) {
      const diff = (dto.deliveryFee ?? 0) - Number(order.deliveryFee);
      order.deliveryFee = dto.deliveryFee;
      order.totalAmount = Number(order.totalAmount) + diff;
      isFunctionalUpdate = true;
    }
    if (dto.notes !== undefined) order.notes = dto.notes;
    if (dto.conversationId !== undefined) order.conversationId = dto.conversationId;
    if (dto.customerId !== undefined) order.customerId = dto.customerId;

    if (isFunctionalUpdate) {
      order.status = OrderStatus.MODIFIED;
    }

    await this.ordersRepository.save(order);
    return this.findOne(id, user);
  }

  async updateItemQuantity(
    orderId: string,
    orderItemId: string,
    newQuantity: number,
    user: User,
  ): Promise<Order> {
    const order = await this.findOne(orderId, user);

    if (newQuantity <= 0) {
      throw new BadRequestException('Quantity must be greater than 0. To remove an item, please cancel the order.');
    }

    // Check if order is in a modifiable status
    const modifiableStatuses = [OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PREPARING, OrderStatus.MODIFIED];
    if (!modifiableStatuses.includes(order.status as any)) {
      throw new BadRequestException(`Cannot update items in an order with status "${order.status}"`);
    }

    const orderItem = order.items.find(item => item.id === orderItemId);
    if (!orderItem) {
      throw new NotFoundException(`Order item ${orderItemId} not found in this order`);
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const quantityDiff = newQuantity - orderItem.quantity;

      if (quantityDiff !== 0) {
        // Update Inventory
        if (orderItem.variantId) {
          const variant = await queryRunner.manager.findOne(ProductVariant, {
            where: { id: orderItem.variantId },
            lock: { mode: 'pessimistic_write' },
          });

          if (variant) {
            if (quantityDiff > 0 && variant.quantity < quantityDiff) {
              throw new BadRequestException(
                `Insufficient stock for ${orderItem.productName}. Available: ${variant.quantity}, Requested additional: ${quantityDiff}`,
              );
            }
            variant.quantity -= quantityDiff;
            if (variant.quantity === 0) variant.available = false;
            await queryRunner.manager.save(ProductVariant, variant);
          }
        }

        // Update Product Sales Counter
        if (orderItem.productId) {
          const product = await queryRunner.manager.findOne(Product, {
            where: { id: orderItem.productId },
            lock: { mode: 'pessimistic_write' },
          });
          if (product) {
            product.numberOfSales += quantityDiff;
            await queryRunner.manager.save(Product, product);
          }
        }

        // Update Order Item
        const effectiveUnitPrice = Number(orderItem.unitPrice) - Number(orderItem.discountAmount);
        orderItem.quantity = newQuantity;
        orderItem.lineTotal = effectiveUnitPrice * newQuantity;
        await queryRunner.manager.save(OrderItem, orderItem);

        // Recalculate Order Totals
        // Re-fetching order items within transaction to ensure we have latest data
        const updatedItems = await queryRunner.manager.find(OrderItem, {
          where: { orderId: order.id }
        });

        let newSubtotal = 0;
        let newTotalDiscount = 0;
        for (const item of updatedItems) {
          newSubtotal += Number(item.unitPrice) * item.quantity;
          newTotalDiscount += Number(item.discountAmount) * item.quantity;
        }

        order.subtotal = newSubtotal;
        order.totalDiscount = newTotalDiscount;
        order.totalAmount = newSubtotal - newTotalDiscount + Number(order.deliveryFee);
        order.status = OrderStatus.MODIFIED;

        await queryRunner.manager.save(Order, order);
      }

      await queryRunner.commitTransaction();
      return this.findOne(orderId, user);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  // ── CANCEL ───────────────────────────────────────────────────────────────

  async cancel(id: string, reason: string | undefined, user: User): Promise<Order> {
    return this.updateStatus(
      id,
      { status: OrderStatus.CANCELLED, cancellationReason: reason },
      user,
    );
  }

  // ── STATS ────────────────────────────────────────────────────────────────

  async getStoreStats(storeId: string, user: User) {
    await this.validateStoreAccess(user, storeId);

    const raw = await this.ordersRepository
      .createQueryBuilder('order')
      .select('order.status', 'status')
      .addSelect('COUNT(order.id)', 'count')
      .addSelect('SUM(order.totalAmount)', 'revenue')
      .where('order.storeId = :storeId', { storeId })
      .groupBy('order.status')
      .getRawMany();

    const stats: Record<string, any> = {
      total: 0,
      totalRevenue: 0,
    };

    // Initialize stats with configured statuses to ensure 0s are shown
    const configs = await this.storesRepository.manager.find(OrderStatusConfig, {
      where: { storeId },
      order: { position: 'ASC' },
    }) as any[];
    
    for (const config of configs) {
      stats[config.key] = 0;
    }

    for (const row of raw) {
      const count = Number(row.count);
      const revenue = Number(row.revenue) || 0;
      stats.total += count;
      stats[row.status] = count;
      if (row.status === (OrderStatus.DELIVERED as string)) {
        stats.totalRevenue += revenue;
      }
    }

    return stats;
  }

  // ── Helper: Restore inventory when order is cancelled ────────────────────

  private async restoreInventory(order: Order, queryRunner: any): Promise<void> {
    for (const item of order.items) {
      if (item.variantId) {
        const variant = await queryRunner.manager.findOne(ProductVariant, {
          where: { id: item.variantId },
        });
        if (variant) {
          variant.quantity += item.quantity - item.returnedQuantity;
          variant.available = true;
          await queryRunner.manager.save(ProductVariant, variant);
        }
      }
      if (item.productId) {
        const product = await queryRunner.manager.findOne(Product, {
          where: { id: item.productId },
        });
        if (product) {
          product.numberOfSales = Math.max(0, product.numberOfSales - (item.quantity - item.returnedQuantity));
          await queryRunner.manager.save(Product, product);
        }
      }
    }
  }

  // ── Preview Delivery Fee (public endpoint helper) ─────────────────────────

  async previewDeliveryFee(
    storeId: string,
    wilayaId: number,
    deliveryType: DeliveryType,
    user: User,
  ) {
    const store = await this.validateStoreAccess(user, storeId);
    const fee = this.resolveDeliveryFee(store, wilayaId, deliveryType);

    const config = store.supportedWilayas?.find(
      (w) => Number(w.wilayaId) === Number(wilayaId),
    );

    return {
      wilayaId,
      wilayaName: config?.wilayaName ?? null,
      deliveryType,
      deliveryFeeDA: fee,
      isSupported: !!config,
      homePriceDA: config?.homePriceDA ?? null,
      officePriceDA: config?.officePriceDA ?? null,
    };
  }

  // ── Shopify Sync Helpers ──────────────────────────────────────────────────
  
  // Find order by shopifyOrderId
  async findByShopifyId(shopifyOrderId: string, storeId: string): Promise<Order | null> {
    return this.ordersRepository.findOne({
      where: { shopifyOrderId, storeId },
      relations: ['items'],
    });
  }

  // Update order from Shopify webhook (status sync only)
  async updateFromShopify(id: string, data: Partial<Order>): Promise<void> {
    await this.ordersRepository.update(id, data);
  }

  // Create order in Orchestrix from Shopify data (no stock deduction)
  async createFromShopify(data: any): Promise<Order> {
    const order = this.ordersRepository.create({
      shopifyOrderId: data.shopifyOrderId,
      storeId: data.storeId,
      orderNumber: data.orderNumber,
      status: (data.status as OrderStatus) || OrderStatus.PENDING,
      deliveryType: data.deliveryType || DeliveryType.OFFICE,
      subtotal: data.subtotal,
      totalDiscount: data.totalDiscount,
      totalAmount: data.totalAmount,
      deliveryFee: data.deliveryFee,
      notes: data.notes,
      deliveryLocation: data.deliveryLocation,
      statsRecorded: false,
      returnRecorded: false,
    });
    const savedOrder = await this.ordersRepository.save(order);

    // Save order items
    if (data.items?.length > 0) {
      for (const item of data.items) {
        const orderItem = this.orderItemsRepository.create({
          orderId: savedOrder.id,
          productName: item.productName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discountAmount: item.discountAmount || 0,
          lineTotal: item.lineTotal,
          hadOffer: false,
          returnedQuantity: 0,
        });
        await this.orderItemsRepository.save(orderItem);
      }
    }

    return savedOrder;
  }

  // Get all orders for a store (for initial push to Shopify)
  async findAllForStore(storeId: string): Promise<Order[]> {
    return this.ordersRepository.find({
      where: { storeId },
      relations: ['items', 'items.variant', 'customer'],
    });
  }

  async deleteOrder(id: string): Promise<void> {
    const order = await this.ordersRepository.findOne({ where: { id } });
    if (order) {
      await this.ordersRepository.remove(order);
    }
  }

  // ── Customer Orders ───────────────────────────────────────────────────────

  async getCustomerOrders(customerId: string, user: User): Promise<Order[]> {
    const customer = await this.customersRepository.findOne({
      where: { id: customerId },
      relations: ['store', 'store.owner'],
    });
    if (!customer) throw new NotFoundException('Customer not found');
    await this.validateStoreAccess(user, customer.storeId);

    return this.ordersRepository.find({
      where: { customerId },
      relations: ['items', 'items.product', 'items.variant'],
      order: { createdAt: 'DESC' },
    });
  }

  // ── PUBLIC ORDER CREATION (Storefront - No Auth) ───────────────────────────

  async createPublicOrder(dto: CreatePublicOrderDto): Promise<Order> {
    // Get the store
    const store = await this.storesRepository.findOne({
      where: { id: dto.storeId },
      relations: ['owner'],
    });
    if (!store) throw new NotFoundException('Store not found');

    // Normalize phone number: remove spaces and convert Algerian format (0799...) to international (213799...)
    let phone = dto.orderData.customerPhone.replace(/\s+/g, '').trim();

    // Convert Algerian local format (0799973962) to international format (213799973962)
    if (phone.startsWith('0') && phone.length === 10) {
      phone = '213' + phone.substring(1);
    }

    // Check if customer exists by phone, create if not
    let customer = await this.customersRepository.findOne({
      where: { phone, storeId: store.id },
    });

    if (!customer) {
      customer = this.customersRepository.create({
        name: dto.orderData.customerName,
        phone,
        storeId: store.id,
        address: {
          wilayaId: dto.orderData.deliveryLocation.wilayaId,
          wilayaName: dto.orderData.deliveryLocation.wilayaName,
          communeId: dto.orderData.deliveryLocation.communeId,
          communeName: dto.orderData.deliveryLocation.communeName,
          street: dto.orderData.deliveryLocation.street,
        },
        totalOrders: 0,
        totalSpent: 0,
        totalReturns: 0,
        isActive: true,
      });
      customer = await this.customersRepository.save(customer);
    } else {
      // Update customer name and address if provided
      customer.name = dto.orderData.customerName;
      customer.address = {
        wilayaId: dto.orderData.deliveryLocation.wilayaId,
        wilayaName: dto.orderData.deliveryLocation.wilayaName,
        communeId: dto.orderData.deliveryLocation.communeId,
        communeName: dto.orderData.deliveryLocation.communeName,
        street: dto.orderData.deliveryLocation.street,
      };
      await this.customersRepository.save(customer);
    }

    // Map delivery type
    const deliveryType = dto.orderData.deliveryType === 'a_domicile'
      ? DeliveryType.HOME
      : DeliveryType.OFFICE;

    // Use transaction for order creation
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const orderItems: OrderItem[] = [];
      let subtotal = 0;
      let totalDiscount = 0;

      for (const itemDto of dto.items) {
        const product = await queryRunner.manager.findOne(Product, {
          where: { id: itemDto.productId, store: { id: store.id } },
          lock: { mode: 'pessimistic_write' },
        });

        if (!product) {
          throw new NotFoundException(`Product ${itemDto.productId} not found in this store`);
        }

        let variant: ProductVariant | null = null;
        if (itemDto.variantId) {
          variant = await queryRunner.manager.findOne(ProductVariant, {
            where: { id: itemDto.variantId, product: { id: product.id } },
            lock: { mode: 'pessimistic_write' },
          });
          if (!variant) {
            throw new NotFoundException(`Variant ${itemDto.variantId} not found for product ${product.name}`);
          }

          if (variant.quantity < itemDto.quantity) {
            throw new BadRequestException(
              `Insufficient stock for ${product.name}. Available: ${variant.quantity}, Requested: ${itemDto.quantity}`,
            );
          }

          variant.quantity -= itemDto.quantity;
          if (variant.quantity === 0) variant.available = false;
          await queryRunner.manager.save(ProductVariant, variant);
        }

        const pricing = this.calculateEffectivePrice(product, variant, itemDto.quantity);
        subtotal += pricing.unitPrice * itemDto.quantity;
        totalDiscount += pricing.discountAmount * itemDto.quantity;

        product.numberOfSales += itemDto.quantity;
        await queryRunner.manager.save(Product, product);

        const item = new OrderItem();
        item.productId = product.id;
        item.variantId = variant?.id ?? null;
        item.quantity = itemDto.quantity;
        item.unitPrice = pricing.unitPrice;
        item.discountAmount = pricing.discountAmount;
        item.lineTotal = pricing.lineTotal;
        item.productName = product.name;
        item.variantCharacteristics = variant?.characteristics ?? null;
        item.hadOffer = pricing.hadOffer;
        item.returnedQuantity = 0;

        orderItems.push(item);
      }

      // Resolve delivery fee
      const deliveryFee = this.resolveDeliveryFee(
        store,
        dto.orderData.deliveryLocation.wilayaId,
        deliveryType,
      );

      const totalAmount = subtotal - totalDiscount + deliveryFee;
      const orderNumber = await this.generateOrderNumber(store.id);

      const order = new Order();
      order.orderNumber = orderNumber;
      order.storeId = store.id;
      order.customerId = customer.id;
      order.deliveryType = deliveryType;
      order.deliveryLocation = {
        wilayaId: dto.orderData.deliveryLocation.wilayaId,
        wilayaName: dto.orderData.deliveryLocation.wilayaName,
        communeId: dto.orderData.deliveryLocation.communeId,
        communeName: dto.orderData.deliveryLocation.communeName,
        street: dto.orderData.deliveryLocation.street,
        additionalInfo: dto.orderData.deliveryLocation.additionalInfo,
      } as any;
      order.subtotal = subtotal;
      order.totalDiscount = totalDiscount;
      order.totalAmount = totalAmount;
      order.deliveryFee = deliveryFee;
      order.notes = dto.orderData.deliveryLocation.additionalInfo ?? null;
      order.status = OrderStatus.PENDING;
      order.statsRecorded = false;
      order.returnRecorded = false;
      order.source = dto.source ?? null; // 'storefront', 'chatbot', or null for legacy

      const savedOrder = await queryRunner.manager.save(Order, order);

      // Increment customer total orders
      customer.totalOrders += 1;
      await queryRunner.manager.save(Customer, customer);

      // Attach items to order
      for (const item of orderItems) {
        item.orderId = savedOrder.id;
        await queryRunner.manager.save(OrderItem, item);
      }

      await queryRunner.commitTransaction();

      // Return the saved order with relations
      const finalOrder = await this.ordersRepository.findOne({
        where: { id: savedOrder.id },
        relations: ['items', 'customer', 'store'],
      });

      if (!finalOrder) {
        throw new NotFoundException('Order not found after creation');
      }

      return finalOrder;
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }
}
