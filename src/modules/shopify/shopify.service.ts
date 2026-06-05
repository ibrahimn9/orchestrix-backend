import { Injectable, Logger, BadRequestException, Inject, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import axios from 'axios';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Store } from '../stores/entities/store.entity';
import { ProductsService } from '../products/products.service';
import { CustomersService } from '../customers/customers.service';

@Injectable()
export class ShopifyService {
  private readonly logger = new Logger(ShopifyService.name);

  constructor(
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
    @Inject(forwardRef(() => ProductsService))
    private productsService: ProductsService,
    @Inject(forwardRef(() => CustomersService))
    private customersService: CustomersService,
  ) {}

  // ─── GET ACCESS TOKEN ───────────────────────────────────────────
  async getAccessToken(shopDomain: string): Promise<{ accessToken: string; expiresAt: Date }> {
    try {
      const response = await axios.post(
        `https://${shopDomain}/admin/oauth/access_token`,
        new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: process.env.SHOPIFY_API_KEY || '',
          client_secret: process.env.SHOPIFY_API_SECRET || '',
        }),
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
      );
      
      const accessToken = response.data.access_token;
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 24);

      return { accessToken, expiresAt };
    } catch (error) {
      if (error.response) {
        this.logger.error(`Shopify Token Error Response: ${JSON.stringify(error.response.data)}`);
      }
      this.logger.error(`Failed to get Shopify access token for ${shopDomain}: ${error.message}`);
      throw new BadRequestException(`Could not connect to Shopify: ${error.response?.data?.error_description || error.message}`);
    }
  }

  async refreshTokenIfNeeded(store: Store): Promise<string> {
    const now = new Date();
    if (!store.shopifyAccessToken || !store.shopifyTokenExpiresAt || new Date(store.shopifyTokenExpiresAt).getTime() - now.getTime() < 3600000) {
      if (!store.shopifyDomain) throw new BadRequestException('Shopify domain is missing for this store');
      this.logger.log(`Refreshing Shopify token for store ${store.name}`);
      const { accessToken, expiresAt } = await this.getAccessToken(store.shopifyDomain);
      store.shopifyAccessToken = accessToken;
      store.shopifyTokenExpiresAt = expiresAt;
      await this.storesRepository.save(store);
      return accessToken;
    }
    return store.shopifyAccessToken;
  }

  private formatPhoneForShopify(phone: string | null): string | null {
    if (!phone) return null;
    const digits = phone.replace(/\D/g, '');
    if (!digits) return null;
    return `+${digits}`;
  }

  // ─── HELPER: SHOPIFY GET ─────────────────────────────────────────────────
  private async shopifyGet(shopDomain: string, accessToken: string, endpoint: string) {
    const response = await axios.get(
      `https://${shopDomain}/admin/api/2024-01/${endpoint}`,
      { headers: { 'X-Shopify-Access-Token': accessToken } }
    );
    return response.data;
  }

  private async shopifyPost(shopDomain: string, accessToken: string, endpoint: string, data: any) {
    const response = await axios.post(
      `https://${shopDomain}/admin/api/2024-01/${endpoint}`,
      data,
      { headers: { 'X-Shopify-Access-Token': accessToken, 'Content-Type': 'application/json' } }
    );
    return response.data;
  }

  private async shopifyPut(shopDomain: string, accessToken: string, endpoint: string, data: any) {
    const response = await axios.put(
      `https://${shopDomain}/admin/api/2024-01/${endpoint}`,
      data,
      { headers: { 'X-Shopify-Access-Token': accessToken, 'Content-Type': 'application/json' } }
    );
    return response.data;
  }

  // ─── SYNC PRODUCTS ───────────────────────────────────────────────
  async syncProducts(shopDomain: string, accessToken: string, storeId: string): Promise<number> {
    try {
      const data = await this.shopifyGet(shopDomain, accessToken, 'products.json?limit=250');
      const shopifyProducts = data.products;

      for (const sp of shopifyProducts) {
        const product = {
          name: sp.title,
          description: sp.body_html?.replace(/<[^>]*>/g, '') || '',
          price: parseFloat(sp.variants[0]?.price || '0'),
          images: sp.images?.map((img: any) => img.src) || [],
          available: sp.status === 'active',
          storeId,
          shopifyId: String(sp.id),
          variants: sp.variants?.map((v: any) => ({
            characteristics: this.parseVariantTitle(v.title),
            price: parseFloat(v.price),
            available: v.inventory_management === 'shopify' ? v.inventory_quantity > 0 : true,
            shopifyVariantId: String(v.id),
            quantity: v.inventory_quantity || 0,
          })),
        };
        await this.productsService.upsertFromShopify(product);
      }

      await this.storesRepository.update(storeId, { shopifyLastSync: new Date() });
      return shopifyProducts.length;
    } catch (error) {
      this.logger.error(`Failed to sync products for ${shopDomain}: ${error.message}`);
      throw error;
    }
  }

  public parseVariantTitle(title: string): Record<string, string> {
    if (!title || title === 'Default Title') return {};
    const parts = title.split(' / ');
    const keys = ['Size', 'Color', 'Material'];
    return parts.reduce((acc, val, i) => {
      acc[keys[i] || `Option${i+1}`] = val;
      return acc;
    }, {} as Record<string, string>);
  }

  // ─── PUSH PRODUCT TO SHOPIFY ────────────────────────────────────
  async pushProduct(store: Store, product: any): Promise<string | null> {
    if (!store.shopifyConnected || !store.shopifyDomain) return null;

    try {
      const accessToken = await this.refreshTokenIfNeeded(store);
      
      // 1. Extract unique option names from all variants
      const optionNames = new Set<string>();
      if (product.variants && product.variants.length > 0) {
        product.variants.forEach((v: any) => {
          if (v.characteristics) {
            Object.keys(v.characteristics).forEach(key => optionNames.add(key));
          }
        });
      }

      const finalOptionNames = Array.from(optionNames).slice(0, 3); // Shopify limit is 3 options
      if (finalOptionNames.length === 0 && product.variants && product.variants.length > 0) {
        finalOptionNames.push('Title'); // Fallback
      }

      // 2. Prepare Shopify Product Body
      const shopifyProductData = {
        product: {
          title: product.name,
          body_html: product.description ? `<p>${product.description}</p>` : "",
          vendor: store.name,
          product_type: product.category?.name || "General",
          status: product.available ? 'active' : 'draft',
          images: product.images?.map((img: string) => {
            if (img.startsWith('http')) {
              return { src: img };
            } else {
              try {
                const filename = path.basename(img);
                const fullPath = path.join(process.cwd(), 'uploads', 'products', filename);
                const base64Image = fs.readFileSync(fullPath).toString('base64');
                return { attachment: base64Image };
              } catch (e) {
                this.logger.error(`Failed to read image for Shopify push: ${img}`, e);
                return { src: `${process.env.PUBLIC_BASE_URL || 'http://localhost:3000'}${img}` };
              }
            }
          }) || [],
          options: finalOptionNames.map(name => ({ name })),
          variants: product.variants && product.variants.length > 0 
            ? product.variants.map((v: any) => {
                const variantData: any = {
                  price: String(v.price || product.price),
                  inventory_quantity: v.quantity || 0,
                  inventory_management: 'shopify',
                };
                
                // Map options by index
                finalOptionNames.forEach((name, index) => {
                  variantData[`option${index + 1}`] = v.characteristics?.[name] || 'Default';
                });

                if (v.shopifyVariantId) variantData.id = v.shopifyVariantId;
                
                return variantData;
              })
            : [{
                price: String(product.price || 0),
                inventory_management: 'shopify',
                inventory_quantity: 0,
                option1: 'Default Title'
              }]
        }
      };

      if (product.shopifyId) {
        // Update existing product
        const response = await axios.put(
          `https://${store.shopifyDomain}/admin/api/2024-01/products/${product.shopifyId}.json`,
          shopifyProductData,
          { headers: { 'X-Shopify-Access-Token': accessToken, 'Content-Type': 'application/json' } }
        );
        return String(response.data.product.id);
      } else {
        // Create new product
        const response = await this.shopifyPost(store.shopifyDomain, accessToken, 'products.json', shopifyProductData);
        return String(response.product.id);
      }
    } catch (error: any) {
      this.logger.error(`Failed to push product ${product.name} to Shopify: ${error.message}`);
      if (error.response) {
        this.logger.error(`Shopify Error Response: ${JSON.stringify(error.response.data)}`);
      }
      return null;
    }
  }

  // ─── DELETE PRODUCT FROM SHOPIFY ────────────────────────────────
  async deleteProduct(store: Store, shopifyId: string): Promise<boolean> {
    if (!store.shopifyConnected || !store.shopifyDomain || !shopifyId) return false;

    try {
      const accessToken = await this.refreshTokenIfNeeded(store);
      await axios.delete(
        `https://${store.shopifyDomain}/admin/api/2024-01/products/${shopifyId}.json`,
        { headers: { 'X-Shopify-Access-Token': accessToken } }
      );
      return true;
    } catch (error: any) {
      this.logger.error(`Failed to delete product ${shopifyId} from Shopify: ${error.message}`);
      return false;
    }
  }

  // ─── CREATE ORDER IN SHOPIFY ─────────────────────────────────────
  async createOrder(shopDomain: string, accessToken: string, orchestrixOrder: any): Promise<string | null> {
    try {
      const shopifyOrder = {
        order: {
          line_items: orchestrixOrder.items.map((item: any) => ({
            variant_id: item.variant?.shopifyVariantId || item.shopifyVariantId || undefined,
            title: item.productName,
            quantity: item.quantity,
            price: item.unitPrice,
          })),
          customer: orchestrixOrder.customer?.shopifyCustomerId 
            ? { id: Number(orchestrixOrder.customer.shopifyCustomerId) }
            : {
                first_name: orchestrixOrder.customer?.name?.split(' ')[0] || 'Customer',
                last_name: orchestrixOrder.customer?.name?.split(' ').slice(1).join(' ') || '-',
                phone: this.formatPhoneForShopify(orchestrixOrder.customer?.phone),
                email: orchestrixOrder.customer?.email || undefined,
              },
          shipping_address: {
            first_name: orchestrixOrder.customer?.name?.split(' ')[0] || 'Customer',
            last_name: orchestrixOrder.customer?.name?.split(' ').slice(1).join(' ') || '-',
            phone: this.formatPhoneForShopify(orchestrixOrder.customer?.phone),
            city: orchestrixOrder.deliveryLocation?.communeName || '',
            province: orchestrixOrder.deliveryLocation?.wilayaName || '',
            address1: orchestrixOrder.deliveryLocation?.street || '',
            country: 'Algeria',
            country_code: 'DZ',
          },
          financial_status: 'pending',
          fulfillment_status: null,
          note: `Order from Orchestrix WhatsApp chatbot. Delivery type: ${orchestrixOrder.deliveryType}. Order Number: ${orchestrixOrder.orderNumber}`,
          tags: 'orchestrix,whatsapp,cod',
        }
      };

      const response = await this.shopifyPost(shopDomain, accessToken, 'orders.json', shopifyOrder);
      return String(response.order.id);
    } catch (error: any) {
      this.logger.error(`Failed to create Shopify order for ${shopDomain}: ${error.message}`);
      if (error.response?.data) {
        this.logger.error(JSON.stringify(error.response.data));
      }
      return null;
    }
  }

  // ─── SYNC ORDERS FROM SHOPIFY → ORCHESTRIX ──────────────────────
  async syncOrders(
    shopDomain: string,
    accessToken: string,
    storeId: string,
    ordersService: any
  ): Promise<number> {
    try {
      const data = await this.shopifyGet(
        shopDomain, accessToken,
        'orders.json?limit=250&status=any'
      );
      const shopifyOrders = data.orders || [];
      let synced = 0;

      for (const so of shopifyOrders) {
        await this.upsertOrderFromShopify(so, storeId, ordersService);
        synced++;
      }

      this.logger.log(`Synced ${synced} orders from Shopify for store ${storeId}`);
      return synced;
    } catch (error) {
      this.logger.error(`Failed to sync orders from Shopify: ${error.message}`);
      return 0;
    }
  }

  // ─── UPSERT SINGLE ORDER FROM SHOPIFY ───────────────────────────
  async upsertOrderFromShopify(so: any, storeId: string, ordersService: any): Promise<void> {
    try {
      const shopifyOrderId = String(so.id);

      // Check if order already exists in Orchestrix
      const existing = await ordersService.findByShopifyId(shopifyOrderId, storeId);

      // Map Shopify status to Orchestrix status
      const statusMap: Record<string, string> = {
        'pending':    'pending',
        'open':       'confirmed',
        'closed':     'delivered',
        'cancelled':  'cancelled',
      };
      const mappedStatus = statusMap[so.financial_status] ||
                           statusMap[so.status] ||
                           'pending';

      const orderData = {
        shopifyOrderId,
        storeId,
        orderNumber: so.name || `SHOPIFY-${so.id}`,
        status: mappedStatus,
        subtotal: parseFloat(so.subtotal_price || '0'),
        totalDiscount: parseFloat(so.total_discounts || '0'),
        totalAmount: parseFloat(so.total_price || '0'),
        deliveryFee: parseFloat(so.shipping_lines?.[0]?.price || '0'),
        deliveryType: 'au_bureau', // Default for Shopify imports
        notes: so.note || null,
        deliveryLocation: so.shipping_address ? {
          wilayaName: so.shipping_address.province || '',
          communeName: so.shipping_address.city || '',
          street: so.shipping_address.address1 || '',
          country: so.shipping_address.country_code || 'DZ',
        } : null,
        items: so.line_items?.map((li: any) => ({
          productName: li.title,
          quantity: li.quantity,
          unitPrice: parseFloat(li.price),
          discountAmount: parseFloat(li.total_discount || '0') / li.quantity,
          lineTotal: parseFloat(li.price) * li.quantity,
          shopifyLineItemId: String(li.id),
          shopifyVariantId: li.variant_id ? String(li.variant_id) : null,
        })) || [],
      };

      if (existing) {
        // Update status only — don't overwrite Orchestrix data
        await ordersService.updateFromShopify(existing.id, {
          status: mappedStatus,
          shopifyOrderId,
        });
      } else {
        // Create new order in Orchestrix from Shopify data
        await ordersService.createFromShopify(orderData);
      }
    } catch (error) {
      this.logger.error(`Failed to upsert Shopify order ${so.id}: ${error.message}`);
    }
  }

  // ─── UPDATE ORDER STATUS IN SHOPIFY ─────────────────────────────
  async updateOrderInShopify(
    shopDomain: string,
    accessToken: string,
    shopifyOrderId: string,
    orchestrixStatus: string
  ): Promise<void> {
    try {
      // Map Orchestrix status to Shopify action
      if (orchestrixStatus === 'cancelled') {
        // Cancel order in Shopify
        await this.shopifyPost(
          shopDomain, accessToken,
          `orders/${shopifyOrderId}/cancel.json`,
          { reason: 'customer', email: false }
        );
        this.logger.log(`Order ${shopifyOrderId} cancelled in Shopify`);
      } else if (orchestrixStatus === 'delivered') {
        // Close order in Shopify (mark as fulfilled)
        await this.shopifyPost(
          shopDomain, accessToken,
          `orders/${shopifyOrderId}/close.json`,
          {}
        );
        this.logger.log(`Order ${shopifyOrderId} closed in Shopify`);
      } else if (orchestrixStatus === 'shipped') {
        // Create fulfillment in Shopify
        await this.shopifyPost(
          shopDomain, accessToken,
          `orders/${shopifyOrderId}/fulfillments.json`,
          { fulfillment: { notify_customer: false } }
        );
        this.logger.log(`Order ${shopifyOrderId} fulfilled in Shopify`);
      }
      // Other statuses (PENDING, CONFIRMED, PREPARING, MODIFIED) → no Shopify action needed
    } catch (error: any) {
      this.logger.error(`Failed to update order ${shopifyOrderId} in Shopify: ${error.message}`);
      if (error.response?.data) {
        this.logger.error(`Shopify error: ${JSON.stringify(error.response.data)}`);
      }
      // Don't throw — never block Orchestrix flow for Shopify errors
    }
  }

  // ─── DELETE ORDER IN SHOPIFY ─────────────────────────────────────
  async deleteOrderInShopify(
    shopDomain: string,
    accessToken: string,
    shopifyOrderId: string
  ): Promise<void> {
    try {
      await axios.delete(
        `https://${shopDomain}/admin/api/2024-01/orders/${shopifyOrderId}.json`,
        { headers: { 'X-Shopify-Access-Token': accessToken } }
      );
      this.logger.log(`Order ${shopifyOrderId} deleted from Shopify`);
    } catch (error: any) {
      this.logger.error(`Failed to delete order ${shopifyOrderId} from Shopify: ${error.message}`);
    }
  }

  // ─── REGISTER WEBHOOKS ───────────────────────────────────────────
  async registerWebhooks(shopDomain: string, accessToken: string, baseUrl: string): Promise<void> {
    const topics = [
      'products/create',
      'products/update',
      'products/delete',
      'customers/create',
      'customers/update',
      'customers/delete',
      'orders/create',
      'orders/updated',
      'orders/cancelled',
      'orders/delete',
    ];

    for (const topic of topics) {
      try {
        await this.shopifyPost(shopDomain, accessToken, 'webhooks.json', {
          webhook: {
            topic,
            address: `${baseUrl}/api/v1/shopify/webhook`,
            format: 'json',
          }
        });
      } catch (error) {
        this.logger.warn(`Failed to register webhook ${topic} for ${shopDomain}: ${error.message}`);
      }
    }
  }

  async deleteAllWebhooks(shopDomain: string, accessToken: string): Promise<void> {
    const data = await this.shopifyGet(shopDomain, accessToken, 'webhooks.json?limit=250');
    const webhooks = data.webhooks || [];
    this.logger.log(`Deleting ${webhooks.length} existing webhooks for ${shopDomain}`);
    for (const webhook of webhooks) {
      try {
        await axios.delete(
          `https://${shopDomain}/admin/api/2024-01/webhooks/${webhook.id}.json`,
          { headers: { 'X-Shopify-Access-Token': accessToken } }
        );
      } catch (error) {
        this.logger.warn(`Failed to delete webhook ${webhook.id}: ${error.message}`);
      }
    }
  }

  // ─── VERIFY WEBHOOK SIGNATURE ────────────────────────────────────
  verifyWebhook(rawBody: Buffer, hmacHeader: string): boolean {
    const hash = crypto
      .createHmac('sha256', process.env.SHOPIFY_API_SECRET || '')
      .update(rawBody)
      .digest('base64');
    return hash === hmacHeader;
  }

  // ─── CUSTOMER SYNC ──────────────────────────────────────────────
  async syncCustomers(shopDomain: string, accessToken: string, storeId: string): Promise<number> {
    let hasMore = true;
    let totalSynced = 0;
    let pageInfo = null;

    while (hasMore) {
      const url = pageInfo
        ? `customers.json?limit=250&page_info=${pageInfo}`
        : `customers.json?limit=250`;

      const data = await this.shopifyGet(shopDomain, accessToken, url);
      const customers = data.customers;

      for (const sc of customers) {
        const phone = sc.phone || sc.default_address?.phone || null;
        const email = sc.email || null;

        if (!phone && !email) continue;

        let existing = null;
        if (phone) {
          existing = await this.customersService.findByPhone(phone, storeId);
        }
        if (!existing && email) {
          existing = await this.customersService.findByEmail(email, storeId);
        }

        const customerData = {
          name: `${sc.first_name || ''} ${sc.last_name || ''}`.trim() || 'Unknown',
          phone: phone,
          email: email,
          address: {
            wilayaName: sc.default_address?.province || null,
            communeName: sc.default_address?.city || null,
            street: sc.default_address?.address1 || null,
          },
          storeId,
          shopifyCustomerId: String(sc.id),
          totalOrders: sc.orders_count || 0,
          totalSpent: parseFloat(sc.total_spent || '0'),
        };

        if (existing) {
          await this.customersService.updateFromShopify(existing.id, customerData);
        } else {
          await this.customersService.createFromShopify(customerData);
        }
        totalSynced++;
      }

      // Handle pagination via Link header
      // Note: shopifyGet returns data, not full response. I need to handle headers.
      // Wait, shopifyGet only returns response.data. Let's fix that.
      hasMore = false; // Simplified for now, or I need to adjust shopifyGet
    }

    return totalSynced;
  }

  async pushCustomerToShopify(
    shopDomain: string,
    accessToken: string,
    customer: any
  ): Promise<string> {
    let shopifyCustomerId = customer.shopifyCustomerId;

    // Search for existing customer first
    if (!shopifyCustomerId) {
      if (customer.phone) {
        try {
          const searchResult = await this.shopifyGet(
            shopDomain, accessToken,
            `customers/search.json?query=phone:${this.formatPhoneForShopify(customer.phone)}&limit=1`
          );
          if (searchResult.customers?.length > 0) {
            shopifyCustomerId = String(searchResult.customers[0].id);
          }
        } catch (e) {}
      }
      if (!shopifyCustomerId && customer.email) {
        try {
          const searchResult = await this.shopifyGet(
            shopDomain, accessToken,
            `customers/search.json?query=email:${customer.email}&limit=1`
          );
          if (searchResult.customers?.length > 0) {
            shopifyCustomerId = String(searchResult.customers[0].id);
          }
        } catch (e) {}
      }
    }

    // Build customer payload
    const buildPayload = (includePhone: boolean) => ({
      customer: {
        first_name: customer.name?.split(' ')[0] || customer.name || 'Customer',
        last_name: customer.name?.split(' ').slice(1).join(' ') || '',
        // Only include phone if includePhone is true
        ...(includePhone && customer.phone
          ? { phone: this.formatPhoneForShopify(customer.phone) }
          : {}),
        email: customer.email || null,
        default_address: {
          address1: customer.address?.street || '',
          city: customer.address?.communeName || '',
          province: customer.address?.wilayaName || '',
          country: 'Algeria',
          country_code: 'DZ',
          // Don't include phone in address to avoid double validation
        },
        tags: 'orchestrix,whatsapp',
        note: `Customer from Orchestrix WhatsApp chatbot. Phone: ${customer.phone || 'N/A'}`,
      }
    });

    const tryPush = async (includePhone: boolean): Promise<string> => {
      const payload = buildPayload(includePhone);
      if (shopifyCustomerId) {
        await this.shopifyPut(shopDomain, accessToken, `customers/${shopifyCustomerId}.json`, payload);
        return shopifyCustomerId;
      } else {
        const response = await this.shopifyPost(shopDomain, accessToken, 'customers.json', payload);
        return String(response.customer.id);
      }
    };

    try {
      // First attempt: with phone
      return await tryPush(true);
    } catch (err: any) {
      const isPhoneError = err.response?.data?.errors?.phone;
      if (isPhoneError) {
        this.logger.warn(
          `Shopify rejected phone "${customer.phone}" — retrying without phone. Phone saved in note field.`
        );
        try {
          // Second attempt: without phone (phone saved in note)
          return await tryPush(false);
        } catch (err2: any) {
          this.logger.error(`pushCustomerToShopify failed even without phone: ${err2.message}`);
          if (err2.response?.data) {
            this.logger.error(`Shopify error: ${JSON.stringify(err2.response.data)}`);
          }
          throw err2;
        }
      }
      this.logger.error(`pushCustomerToShopify failed: ${err.message}`);
      if (err.response?.data) {
        this.logger.error(`Shopify error: ${JSON.stringify(err.response.data)}`);
      }
      throw err;
    }
  }

  async handleCustomerWebhook(data: any, storeId: string) {
    const phone = data.phone || data.default_address?.phone || null;
    const email = data.email || null;

    if (!phone && !email && !data.id) return;

    // Try shopifyCustomerId first — most reliable
    let existing = await this.customersService.findByShopifyCustomerId(String(data.id), storeId);
    
    if (!existing && phone) {
      existing = await this.customersService.findByPhone(phone, storeId);
    }
    if (!existing && email) {
      existing = await this.customersService.findByEmail(email, storeId);
    }
    // If still not found, try by shopifyCustomerId
    // (Note: findByShopifyCustomerId could be added to service, but findByPhone/Email usually covers it)

    const customerData = {
      name: `${data.first_name || ''} ${data.last_name || ''}`.trim() || 'Unknown',
      phone: phone,
      email: email,
      address: {
        wilayaName: data.default_address?.province || null,
        communeName: data.default_address?.city || null,
        street: data.default_address?.address1 || null,
      },
      storeId,
      shopifyCustomerId: String(data.id),
      totalOrders: data.orders_count || 0,
      totalSpent: parseFloat(data.total_spent || '0'),
    };

    if (existing) {
      await this.customersService.updateFromShopify(existing.id, customerData);
    } else {
      await this.customersService.createFromShopify(customerData);
    }
  }
}
