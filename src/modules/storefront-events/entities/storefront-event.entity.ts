import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

export enum StorefrontEventType {
  VISIT = 'visit',
  PRODUCT_VIEW = 'product_view',
}

/**
 * One row per storefront analytics event (a visit or a product view).
 *
 * IMPORTANT: this is the ONLY source of storefront view/visit data. It is kept
 * completely separate from product.numberOfSales / product.numberOfAskAbout,
 * which are CHATBOT stats and must not be reused for storefront analytics.
 */
@Entity('storefront_events')
@Index(['storeId', 'type', 'createdAt'])
export class StorefrontEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar' })
  type: string; // 'visit' | 'product_view'

  @Index()
  @Column()
  storeId: string;

  // Only set for product_view events.
  @Column({ type: 'uuid', nullable: true })
  productId: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
