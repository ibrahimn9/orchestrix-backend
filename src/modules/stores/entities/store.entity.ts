import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  ManyToMany,
  JoinTable,
  OneToMany,
  OneToOne,
} from 'typeorm';
import { Exclude } from 'class-transformer';
import { User } from '../../users/entities/user.entity';
import { Category } from './category.entity';
import { AiAgent } from '../../ai-agents/entities/ai-agent.entity';
import { OrderStatusConfig } from './order-status-config.entity';

// Delivery pricing for one wilaya
export class WilayaDeliveryConfig {
  wilayaId: number;
  wilayaName: string;
  homePriceDA: number; // Price for home delivery (DZD)
  officePriceDA: number; // Price for office/pickup delivery (DZD)
}

@Entity('stores')
export class Store {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  location: string;

  @Column({ nullable: true })
  image: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  revenue: number;

  @Column({ nullable: true })
  workingTime: string;

  // Wilayas this store delivers to, with per-wilaya pricing
  @Column({ type: 'jsonb', nullable: true, default: [] })
  supportedWilayas: WilayaDeliveryConfig[];

  // Delivery company names (e.g. ["Yalidine", "Zr Express"])
  @Column({ type: 'jsonb', nullable: true, default: [] })
  deliveryCompanies: string[];

  // Position after which orders can no longer be cancelled by the customer (0 = all cancellable, null = use default logic)
  @Column({ type: 'int', nullable: true, default: null })
  cancellationBoundaryPosition: number | null;

  @ManyToOne(() => User, (user) => user.ownedStores)
  owner: User;

  @OneToMany(() => User, (user) => user.assignedStore)
  operators: User[];

  @ManyToMany(() => Category, (category) => category.stores)
  @JoinTable()
  categories: Category[];

  @OneToOne(() => AiAgent, (aiAgent) => aiAgent.store)
  aiAgent: AiAgent;

  @OneToMany(() => OrderStatusConfig, (config) => config.store, {
    cascade: true,
  })
  statusConfigs: OrderStatusConfig[];

  /** Online Store address: <storefront host>/<storefrontSlug>. Stays the same when the theme changes. */
  @Column({ type: 'varchar', unique: true, nullable: true })
  storefrontSlug: string | null;

  /** Online Store switch: when off the storefront shows an "unavailable" page and refuses orders. */
  @Column({ default: true })
  storefrontEnabled: boolean;

  @Column({ type: 'varchar', nullable: true })
  shopifyDomain: string | null; // e.g. test-store-gewxrcbd.myshopify.com

  @Exclude() // never serialize the Shopify credential to API clients
  @Column({ type: 'varchar', nullable: true })
  shopifyAccessToken: string | null; // shpat_xxxxx

  @Column({ default: false })
  shopifyConnected: boolean;

  @Column({ type: 'timestamp', nullable: true })
  shopifyLastSync: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  shopifyTokenExpiresAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
