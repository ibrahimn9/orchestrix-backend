import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { Customer } from '../../customers/entities/customer.entity';
import { OrderItem } from './order-item.entity';
import { Conversation } from '../../conversation-engine/entities/conversation.entity';

export enum OrderStatus {
  PENDING    = 'pending',    // Created, awaiting confirmation
  CONFIRMED  = 'confirmed',  // Confirmed by operator
  PREPARING  = 'preparing',  // Being packed/prepared
  SHIPPED    = 'shipped',    // Out for delivery
  DELIVERED  = 'delivered',  // Successfully delivered
  CANCELLED  = 'cancelled',  // Cancelled (before delivery)
  RETURNED   = 'returned',   // Returned after delivery
  REFUNDED   = 'refunded',   // Money returned to customer
  MODIFIED   = 'modified',   // Order was changed
}

export enum DeliveryType {
  HOME   = 'a_domicile',  // Home delivery
  OFFICE = 'au_bureau',   // Office/pickup delivery
}

export class DeliveryLocation {
  wilayaId: number;
  wilayaName: string;
  communeId: number;
  communeName: string;
  street?: string;
  additionalInfo?: string;
}

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  orderNumber: string; // Human-readable: ORD-2024-00001

  @Column({
    type: 'varchar',
    default: OrderStatus.PENDING,
  })
  status: string;

  @Column({
    type: 'enum',
    enum: DeliveryType,
  })
  deliveryType: DeliveryType;

  @Column({ type: 'jsonb', nullable: true })
  deliveryLocation: DeliveryLocation;

  // Financial summary (snapshotted at order time)
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  subtotal: number; // Before discount

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  totalDiscount: number; // Total discount applied

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  totalAmount: number; // Final amount customer pays

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  deliveryFee: number;

  // Internal notes & history
  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'text', nullable: true })
  cancellationReason: string | null;

  @Column({ type: 'text', nullable: true })
  returnReason: string | null;

  // Status timestamps for tracking
  @Column({ type: 'timestamp', nullable: true })
  confirmedAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  shippedAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  deliveredAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  cancelledAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  returnedAt: Date;

  // Customer stats: have we already counted this order?
  @Column({ default: false })
  statsRecorded: boolean; // true once delivery is confirmed
  
  @Column({ default: false })
  returnRecorded: boolean; // true once return is processed

  @Column({ nullable: true })
  shopifyOrderId: string;

  @Column({ type: 'varchar', nullable: true })
  source: string | null; // 'storefront', 'chatbot', null (legacy chatbot orders)

  // ── Relations ─────────────────────────────────────────────────────────────
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'storeId' })
  store: Store;

  @Column()
  storeId: string;

  @ManyToOne(() => Customer, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'customerId' })
  customer: Customer;

  @Column({ nullable: true })
  customerId: string | null;

  @OneToMany(() => OrderItem, (item) => item.order, { cascade: true, eager: true })
  items: OrderItem[];

  @OneToOne(() => Conversation, (conv: Conversation) => conv.order, { nullable: true })
  conversation: Conversation;

  @Column({ nullable: true })
  conversationId: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
