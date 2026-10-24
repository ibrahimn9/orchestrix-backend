import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, OneToMany, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { ProductCategory } from './product-category.entity';
import { ProductVariant } from './product-variant.entity';

/**
 * Shopify-style lifecycle:
 * - active: visible on the storefront and sellable by the AI agent
 * - draft: work in progress, hidden from customers
 * - archived: no longer sold, kept for order history and analytics
 */
export enum ProductStatus {
  ACTIVE = 'active',
  DRAFT = 'draft',
  ARCHIVED = 'archived',
}

/** A product option such as "Taille" with values ["S", "M", "L"] (max 3 per product). */
export interface ProductOption {
  name: string;
  values: string[];
}

@Entity('products')
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'enum', enum: ProductStatus, default: ProductStatus.ACTIVE })
  status: ProductStatus;

  // Prices live on variants. These mirror the cheapest variant so lists,
  // the storefront and the AI agent can show a "from" price without joins.
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  compareAtPrice: number | null;

  @Column({ type: 'jsonb', nullable: true, default: [] })
  images: string[];

  // AI-generated visual description, used by the agent's image search
  @Column({ type: 'text', nullable: true })
  imageDescription: string;

  /** Empty = simple product with a single default variant */
  @Column({ type: 'jsonb', default: [] })
  options: ProductOption[];

  /** When false (e.g. dropshipping / made to order), stock is never checked or decremented */
  @Column({ default: true })
  trackInventory: boolean;

  @Column({ default: 0 })
  numberOfSales: number;

  @Column({ default: 0 })
  numberOfAskAbout: number;

  @Column({ nullable: true })
  shopifyId: string;

  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  store: Store;

  @ManyToOne(() => ProductCategory, (category) => category.products, { nullable: true, onDelete: 'SET NULL' })
  category: ProductCategory | null;

  @ManyToOne(() => User)
  creator: User;

  @OneToMany(() => ProductVariant, (variant) => variant.product, { cascade: true })
  variants: ProductVariant[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
