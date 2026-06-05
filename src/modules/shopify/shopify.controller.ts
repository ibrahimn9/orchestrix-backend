import {
  Controller,
  Post,
  Body,
  Delete,
  Param,
  Header,
  Headers,
  RawBody,
  BadRequestException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { ShopifyService } from './shopify.service';
import { StoresService } from '../stores/stores.service';
import { ProductsService } from '../products/products.service';
import { CustomersService } from '../customers/customers.service';
import { OrdersService } from '../orders/orders.service';
import { OrderStatus } from '../orders/entities/order.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Store } from '../stores/entities/store.entity';

@Controller('shopify')
export class ShopifyController {
  private readonly logger = new Logger(ShopifyController.name);

  constructor(
    private readonly shopifyService: ShopifyService,
    private readonly storesService: StoresService,
    private readonly productsService: ProductsService,
    private readonly customersService: CustomersService,
    private readonly ordersService: OrdersService,
    
    @InjectRepository(Store)
    private readonly storesRepository: Repository<Store>,
  ) {}

  @Post('connect')
  async connect(@Body() body: { shopDomain: string; storeId: string }) {
    const { shopDomain, storeId } = body;
    if (!shopDomain || !storeId) {
      throw new BadRequestException('shopDomain and storeId are required');
    }

    const store = await this.storesService.findOne(storeId);
    
    // 1. Get Access Token
    const { accessToken, expiresAt } = await this.shopifyService.getAccessToken(shopDomain);

    // 2. Save store config
    store.shopifyDomain = shopDomain;
    store.shopifyAccessToken = accessToken;
    store.shopifyTokenExpiresAt = expiresAt;
    store.shopifyConnected = true;
    await this.storesRepository.save(store);

    // 3. Sync Products & Customers (PULL from Shopify)
    const productsImported = await this.shopifyService.syncProducts(shopDomain, accessToken, storeId);
    const customersImported = await this.shopifyService.syncCustomers(shopDomain, accessToken, storeId);

    // ── NEW: PUSH to Shopify ──────────────────────────────────────────
    // Push existing Orchestrix products to Shopify (that don't have shopifyId yet)
    const existingProducts = await this.productsService.findAllForStore(storeId);
    for (const product of existingProducts) {
      if (!product.shopifyId) {
        try {
          const shopifyId = await this.shopifyService.pushProduct(store, product);
          if (shopifyId) {
            await this.productsService.updateShopifyId(product.id, shopifyId);
          }
        } catch (err) {
          this.logger.error(`Failed to push product ${product.name} to Shopify: ${err.message}`);
        }
      }
    }

    // Push existing Orchestrix customers to Shopify (that don't have shopifyCustomerId yet)
    const existingCustomers = await this.customersService.findAllForStore(storeId);
    for (const customer of existingCustomers) {
      if (!customer.shopifyCustomerId) {
        try {
          const shopifyId = await this.shopifyService.pushCustomerToShopify(
            shopDomain, accessToken, customer
          );
          if (shopifyId) {
            await this.customersService.updateFromShopify(customer.id, { shopifyCustomerId: shopifyId });
          }
        } catch (err) {
          this.logger.error(`Failed to push customer ${customer.name} to Shopify: ${err.message}`);
        }
      }
    }
    // ──────────────────────────────────────────────────────────────────

    // 4. Sync Orders (PULL ONLY)
    const ordersImported = await this.shopifyService.syncOrders(
      shopDomain, accessToken, storeId, this.ordersService
    );

    // 5. Register Webhooks
    const baseUrl = process.env.PUBLIC_BASE_URL || 'http://localhost:3000';
    await this.shopifyService.deleteAllWebhooks(shopDomain, accessToken);
    await this.shopifyService.registerWebhooks(shopDomain, accessToken, baseUrl);

    return {
      success: true,
      productsImported,
      customersImported,
      ordersImported,
      connectedAt: new Date(),
    };
  }

  @Post('webhook')
  async handleWebhook(
    @Headers('x-shopify-hmac-sha256') hmac: string,
    @Headers('x-shopify-topic') topic: string,
    @Headers('x-shopify-shop-domain') shopDomain: string,
    @RawBody() rawBody: Buffer,
    @Body() body: any,
  ) {
    if (!hmac || !this.shopifyService.verifyWebhook(rawBody, hmac)) {
      this.logger.error(`Invalid Shopify webhook HMAC for shop ${shopDomain}`);
      throw new UnauthorizedException('Invalid HMAC signature');
    }

    this.logger.log(`Received Shopify webhook: ${topic} for ${shopDomain}`);

    // Process webhook in background (Shopify needs 200 OK fast)
    this.processWebhook(topic, body, shopDomain).catch((err) => {
      this.logger.error(`Error processing webhook ${topic}: ${err.message}`);
    });

    return { received: true };
  }

  private async processWebhook(topic: string, data: any, shopDomain: string) {
    // Find store by domain
    const store = await this.storesRepository.findOne({ where: { shopifyDomain: shopDomain } });
    if (!store) return;

    switch (topic) {
      case 'products/create':
      case 'products/update':
        await this.syncSingleProduct(store.id, data);
        break;
      case 'products/delete':
        await this.productsService.softDeleteByShopifyId(String(data.id), store.id);
        this.logger.log(`Product deleted from Shopify webhook: ${data.id}`);
        break;
      case 'customers/create':
      case 'customers/update':
        await this.shopifyService.handleCustomerWebhook(data, store.id);
        this.logger.log(`Customer ${topic} from Shopify webhook: ${data.id}`);
        break;
      case 'customers/delete':
        await this.customersService.deleteByShopifyId(String(data.id), store.id);
        this.logger.log(`Customer deleted from Shopify webhook: ${data.id}`);
        break;
      case 'orders/create':
        // Only create if not already in Orchestrix (avoid duplicates from chatbot push)
        const existingOrder = await this.ordersService.findByShopifyId(
          String(data.id), store.id
        );
        if (!existingOrder) {
          await this.shopifyService.upsertOrderFromShopify(data, store.id, this.ordersService);
          this.logger.log(`Order created from Shopify webhook: ${data.name}`);
        }
        break;

      case 'orders/updated':
        await this.shopifyService.upsertOrderFromShopify(data, store.id, this.ordersService);
        this.logger.log(`Order updated from Shopify webhook: ${data.name}`);
        break;

      case 'orders/cancelled':
        const orderToCancel = await this.ordersService.findByShopifyId(
          String(data.id), store.id
        );
        if (orderToCancel) {
          await this.ordersService.updateFromShopify(orderToCancel.id, {
            status: OrderStatus.CANCELLED,
            cancelledAt: new Date(),
            cancellationReason: 'Cancelled via Shopify',
          });
          this.logger.log(`Order cancelled from Shopify webhook: ${data.name}`);
        }
        break;

      case 'orders/delete':
        const orderToDelete = await this.ordersService.findByShopifyId(
          String(data.id), store.id
        );
        if (orderToDelete) {
          // I need access to the repository to remove, or add a method to service
          // Let's use service if possible, or inject repo. 
          // Actually prompt says: await this.ordersRepository.remove(orderToDelete);
          // I'll need to inject ordersRepository or add delete to service.
          // I'll add delete to service for better encapsulation.
          await this.ordersService.deleteOrder(orderToDelete.id);
          this.logger.log(`Order deleted from Shopify webhook: ${data.id}`);
        }
        break;
    }
  }

  private async syncSingleProduct(storeId: string, sp: any) {
    const product = {
      name: sp.title,
      description: sp.body_html?.replace(/<[^>]*>/g, '') || '',
      price: parseFloat(sp.variants[0]?.price || '0'),
      images: sp.images?.map((img: any) => img.src) || [],
      available: sp.status === 'active',
      storeId,
      shopifyId: String(sp.id),
      variants: sp.variants?.map((v: any) => ({
        characteristics: this.shopifyService.parseVariantTitle(v.title),
        price: parseFloat(v.price),
        available: v.inventory_management === 'shopify' ? v.inventory_quantity > 0 : true,
        shopifyVariantId: String(v.id),
        quantity: v.inventory_quantity || 0,
      })),
    };
    
    await this.productsService.upsertFromShopify(product);
    this.logger.log(`Product synced from Shopify webhook: ${sp.title}`);
  }

  @Post('sync/:storeId')
  async sync(@Param('storeId') storeId: string) {
    const store = await this.storesService.findOne(storeId);
    if (!store.shopifyConnected || !store.shopifyDomain) {
      throw new BadRequestException('Shopify is not connected for this store');
    }

    const accessToken = await this.shopifyService.refreshTokenIfNeeded(store);
    const productsImported = await this.shopifyService.syncProducts(store.shopifyDomain, accessToken, storeId);
    const customersImported = await this.shopifyService.syncCustomers(store.shopifyDomain, accessToken, storeId);

    return { success: true, productsImported, customersImported };
  }

  @Post('reregister-webhooks/:storeId')
  async reregisterWebhooks(@Param('storeId') storeId: string) {
    const store = await this.storesService.findOne(storeId);
    if (!store.shopifyConnected || !store.shopifyDomain) {
      throw new BadRequestException('Shopify is not connected for this store');
    }
    const accessToken = await this.shopifyService.refreshTokenIfNeeded(store);
    const baseUrl = process.env.PUBLIC_BASE_URL || 'http://localhost:3000';

    // Delete all old webhooks first
    await this.shopifyService.deleteAllWebhooks(store.shopifyDomain, accessToken);

    // Re-register with full updated list
    await this.shopifyService.registerWebhooks(store.shopifyDomain, accessToken, baseUrl);

    return { success: true, message: 'Webhooks re-registered successfully' };
  }

  @Delete('disconnect/:storeId')
  async disconnect(@Param('storeId') storeId: string) {
    const store = await this.storesService.findOne(storeId);
    
    store.shopifyConnected = false;
    store.shopifyAccessToken = null;
    store.shopifyDomain = null;
    store.shopifyLastSync = null;
    store.shopifyTokenExpiresAt = null;
    
    await this.storesRepository.save(store);

    return { success: true };
  }
}
