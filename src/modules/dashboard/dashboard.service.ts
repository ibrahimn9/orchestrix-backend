import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { Order, OrderStatus } from '../orders/entities/order.entity';
import { Customer } from '../customers/entities/customer.entity';
import { Product } from '../products/entities/product.entity';
import { AiAgent } from '../ai-agents/entities/ai-agent.entity';
import { Store } from '../stores/entities/store.entity';
import { Conversation } from '../conversation-engine/entities/conversation.entity';
import { User } from '../users/entities/user.entity';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Order)
    private ordersRepository: Repository<Order>,
    @InjectRepository(Customer)
    private customersRepository: Repository<Customer>,
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
    @InjectRepository(AiAgent)
    private aiAgentsRepository: Repository<AiAgent>,
    @InjectRepository(Store)
    private storesRepository: Repository<Store>,
    @InjectRepository(Conversation)
    private conversationsRepository: Repository<Conversation>,
  ) {}

  async getSummary(storeId: string, user: User) {
    const store = await this.storesRepository.findOne({
      where: { id: storeId },
      relations: ['owner'],
    });

    if (!store) {
      throw new NotFoundException('Store not found');
    }

    // Basic Metrics
    const totalOrders = await this.ordersRepository.count({ where: { storeId } });
    const totalCustomers = await this.customersRepository.count({ where: { storeId } });
    
    const aiAgent = await this.aiAgentsRepository.findOne({
      where: { store: { id: storeId } },
    });

    // Sales Over Time (Last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    thirtyDaysAgo.setHours(0, 0, 0, 0);

    const salesOverTimeRaw = await this.ordersRepository
      .createQueryBuilder('order')
      .select("DATE(order.createdAt)", "date")
      .addSelect("SUM(order.totalAmount)", "revenue")
      .addSelect("COUNT(order.id)", "orders")
      .where("order.storeId = :storeId", { storeId })
      .andWhere("order.status != :status", { status: OrderStatus.CANCELLED })
      .andWhere("order.createdAt >= :thirtyDaysAgo", { thirtyDaysAgo })
      .groupBy("DATE(order.createdAt)")
      .orderBy("date", "ASC")
      .getRawMany();

    // Fill missing days with 0s
    const salesOverTime = [];
    const dateMap = new Map(salesOverTimeRaw.map(item => [
      new Date(item.date).toISOString().split('T')[0],
      { revenue: Number(item.revenue), orders: Number(item.orders) }
    ]));

    for (let i = 0; i <= 30; i++) {
      const d = new Date(thirtyDaysAgo);
      d.setDate(d.getDate() + i);
      const dateStr = d.toISOString().split('T')[0];
      const data = dateMap.get(dateStr) || { revenue: 0, orders: 0 };
      salesOverTime.push({
        date: dateStr,
        ...data,
      });
    }

    // Orders By Status
    const ordersByStatusRaw = await this.ordersRepository
      .createQueryBuilder('order')
      .select("order.status", "status")
      .addSelect("COUNT(order.id)", "count")
      .where("order.storeId = :storeId", { storeId })
      .groupBy("order.status")
      .getRawMany();

    // Top Products
    const topProducts = await this.productsRepository.find({
      where: { store: { id: storeId } },
      order: { numberOfSales: 'DESC' },
      take: 8,
    });

    // Top Asked Products
    const topAskedProducts = await this.productsRepository.find({
      where: { store: { id: storeId } },
      order: { numberOfAskAbout: 'DESC' },
      take: 5,
    });

    // Recent Orders
    const recentOrders = await this.ordersRepository.find({
      where: { storeId },
      relations: ['customer'],
      order: { createdAt: 'DESC' },
      take: 5,
    });

    // New Customers Over Time
    const newCustomersOverTimeRaw = await this.customersRepository
      .createQueryBuilder('customer')
      .select("DATE(customer.createdAt)", "date")
      .addSelect("COUNT(customer.id)", "count")
      .where("customer.storeId = :storeId", { storeId })
      .andWhere("customer.createdAt >= :thirtyDaysAgo", { thirtyDaysAgo })
      .groupBy("DATE(customer.createdAt)")
      .orderBy("date", "ASC")
      .getRawMany();

    const newCustomersOverTime = [];
    const customerDateMap = new Map(newCustomersOverTimeRaw.map(item => [
      new Date(item.date).toISOString().split('T')[0],
      Number(item.count)
    ]));

    for (let i = 0; i <= 30; i++) {
      const d = new Date(thirtyDaysAgo);
      d.setDate(d.getDate() + i);
      const dateStr = d.toISOString().split('T')[0];
      const count = customerDateMap.get(dateStr) || 0;
      newCustomersOverTime.push({
        date: dateStr,
        count,
      });
    }

    return {
      overview: {
        totalRevenue: Number(store.revenue),
        totalOrders,
        totalCustomers,
        totalConversations: aiAgent?.totalConversations || 0,
        aiSuccessRate: aiAgent?.successRate || 0,
      },
      salesOverTime,
      ordersByStatus: ordersByStatusRaw.map(item => ({
        status: item.status,
        count: Number(item.count),
      })),
      topProducts: topProducts.map(p => ({
        id: p.id,
        name: p.name,
        sales: p.numberOfSales,
        price: p.price,
      })),
      topAskedProducts: topAskedProducts.map(p => ({
        id: p.id,
        name: p.name,
        asks: p.numberOfAskAbout,
      })),
      recentOrders,
      newCustomersOverTime,
    };
  }
}
