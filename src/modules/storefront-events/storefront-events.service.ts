import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { StorefrontEvent, StorefrontEventType } from './entities/storefront-event.entity';
import { Store } from '../stores/entities/store.entity';
import { Product } from '../products/entities/product.entity';
import { Order } from '../orders/entities/order.entity';

@Injectable()
export class StorefrontEventsService {
  constructor(
    @InjectRepository(StorefrontEvent)
    private readonly eventsRepository: Repository<StorefrontEvent>,
    @InjectRepository(Store)
    private readonly storesRepository: Repository<Store>,
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
  ) {}

  // ── Public tracking (no auth) ──────────────────────────────────────────────

  async recordVisit(storeId: string): Promise<{ ok: true }> {
    if (storeId) {
      await this.eventsRepository.save(
        this.eventsRepository.create({
          type: StorefrontEventType.VISIT,
          storeId,
          productId: null,
        }),
      );
    }
    return { ok: true };
  }

  async recordProductView(storeId: string, productId: string): Promise<{ ok: true }> {
    if (storeId && productId) {
      await this.eventsRepository.save(
        this.eventsRepository.create({
          type: StorefrontEventType.PRODUCT_VIEW,
          storeId,
          productId,
        }),
      );
    }
    return { ok: true };
  }

  // ── Authenticated analytics ────────────────────────────────────────────────

  async getAnalytics(sellerId: string, storeId: string, days: number) {
    const store = await this.storesRepository.findOne({
      where: { id: storeId },
      relations: ['owner'],
    });
    if (!store || store.owner?.id !== sellerId) {
      throw new NotFoundException('Store not found');
    }

    const periodDays = [7, 30, 90].includes(days) ? days : 30;
    const now = new Date();
    const start = new Date(now);
    start.setDate(start.getDate() - (periodDays - 1));
    start.setHours(0, 0, 0, 0);

    const events = await this.eventsRepository.find({
      where: { storeId, createdAt: Between(start, now) },
    });

    const visits = events.filter((e) => e.type === StorefrontEventType.VISIT);
    const productViews = events.filter((e) => e.type === StorefrontEventType.PRODUCT_VIEW);
    const totalVisits = visits.length;
    const totalProductViews = productViews.length;

    // Storefront orders in the same window (source='storefront').
    const orders = await this.ordersRepository.find({
      where: { storeId, source: 'storefront', createdAt: Between(start, now) },
    });
    const totalOrders = orders.length;
    const totalRevenue = orders.reduce(
      (sum, o) => sum + Number(o.totalAmount || 0),
      0,
    );

    // Conversion rate = storefront orders / visits (guard against /0).
    const conversionRate =
      totalVisits > 0 ? Math.round((totalOrders / totalVisits) * 1000) / 10 : 0;

    // Visits-over-time series (one bucket per day in the period).
    const visitsByDay = this.buildDailySeries(visits, start, periodDays);

    // Most-viewed products (count product_view events per productId).
    const viewCounts = new Map<string, number>();
    for (const v of productViews) {
      if (!v.productId) continue;
      viewCounts.set(v.productId, (viewCounts.get(v.productId) || 0) + 1);
    }

    // Sales per product from storefront orders (for viewed-but-not-bought).
    const salesCounts = new Map<string, number>();
    if (orders.length > 0) {
      const orderIds = orders.map((o) => o.id);
      const items = await this.ordersRepository.manager
        .createQueryBuilder()
        .select('item.productId', 'productId')
        .addSelect('SUM(item.quantity)', 'qty')
        .from('order_items', 'item')
        .where('item.orderId IN (:...orderIds)', { orderIds })
        .groupBy('item.productId')
        .getRawMany<{ productId: string; qty: string }>();
      for (const row of items) {
        if (row.productId) salesCounts.set(row.productId, Number(row.qty));
      }
    }

    // Resolve product names/images for the ids we need to display.
    const productIds = Array.from(
      new Set([...viewCounts.keys(), ...salesCounts.keys()]),
    );
    const products = productIds.length
      ? await this.productsRepository.findByIds(productIds)
      : [];
    const productMap = new Map(products.map((p) => [p.id, p]));

    const decorate = (id: string) => {
      const p = productMap.get(id);
      return {
        productId: id,
        name: p?.name || 'Unknown product',
        image: p?.images?.[0] || null,
        price: p ? Number(p.price) : 0,
      };
    };

    const topViewed = Array.from(viewCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([id, count]) => ({ ...decorate(id), views: count, sales: salesCounts.get(id) || 0 }));

    // Viewed but not bought: high views, zero (or low) storefront sales.
    const viewedNotBought = Array.from(viewCounts.entries())
      .map(([id, count]) => ({ id, views: count, sales: salesCounts.get(id) || 0 }))
      .filter((x) => x.sales === 0 && x.views > 0)
      .sort((a, b) => b.views - a.views)
      .slice(0, 8)
      .map((x) => ({ ...decorate(x.id), views: x.views, sales: x.sales }));

    return {
      periodDays,
      totals: {
        visits: totalVisits,
        productViews: totalProductViews,
        orders: totalOrders,
        revenue: Math.round(totalRevenue),
        conversionRate, // percentage, 1 decimal
      },
      visitsByDay,
      topViewed,
      viewedNotBought,
    };
  }

  /** Bucket events into one entry per day across the period (zero-filled). */
  private buildDailySeries(
    events: StorefrontEvent[],
    start: Date,
    periodDays: number,
  ): { date: string; visits: number }[] {
    const buckets: { date: string; visits: number }[] = [];
    const byDay = new Map<string, number>();

    for (const e of events) {
      const key = new Date(e.createdAt).toISOString().slice(0, 10);
      byDay.set(key, (byDay.get(key) || 0) + 1);
    }

    for (let i = 0; i < periodDays; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const key = d.toISOString().slice(0, 10);
      buckets.push({ date: key, visits: byDay.get(key) || 0 });
    }
    return buckets;
  }
}
