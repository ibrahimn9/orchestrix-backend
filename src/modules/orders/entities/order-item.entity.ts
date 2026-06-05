import { Expose } from 'class-transformer';
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Order } from './order.entity';
import { Product } from '../../products/entities/product.entity';
import { ProductVariant } from '../../products/entities/product-variant.entity';

@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  quantity: number;

  // Snapshotted price at order time (price may change later)
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  unitPrice: number;

  // Discount applied to this specific item at order time
  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  discountAmount: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  lineTotal: number; // (unitPrice - discountPerUnit) * quantity

  // Snapshot product info for historical records (in case product is deleted)
  @Column()
  productName: string;

  @Column({ type: 'jsonb', nullable: true })
  variantCharacteristics: Record<string, any> | null; // e.g. { color: 'red', size: 'M' }

  // Was offer/discount active at time of order?
  @Column({ default: false })
  hadOffer: boolean;

  // For return tracking: how many items returned from this line
  @Column({ default: 0 })
  returnedQuantity: number;

  @Expose()
  get totalPrice(): number {
    return this.lineTotal;
  }

  // ── Relations ───────────────────────────────────────────────────────────
  @ManyToOne(() => Order, (order) => order.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId' })
  order: Order;

  @Column()
  orderId: string;

  @ManyToOne(() => Product, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'productId' })
  product: Product;

  @Column({ nullable: true })
  productId: string | null;

  @ManyToOne(() => ProductVariant, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'variantId' })
  variant: ProductVariant;

  @Column({ nullable: true })
  variantId: string | null;
}
