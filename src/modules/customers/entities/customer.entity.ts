import { 
  Entity, 
  Column, 
  PrimaryGeneratedColumn, 
  ManyToOne, 
  OneToMany,
  CreateDateColumn, 
  UpdateDateColumn,
  JoinColumn
} from 'typeorm';
import { Exclude } from 'class-transformer';
import { Store } from '../../stores/entities/store.entity';
import { Conversation } from '../../conversation-engine/entities/conversation.entity';

export class CustomerAddress {
  wilayaId: number;
  wilayaName: string;
  communeId: number;
  communeName: string;
  street?: string;
}

@Entity('customers')
export class Customer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  phone: string;

  @Column({ nullable: true })
  email: string;

  @Column({ type: 'jsonb', nullable: true })
  address: CustomerAddress;

  @Column({ nullable: true })
  shopifyCustomerId: string;

  // ── Stats ─────────────────────────────────────────────────────────────────
  @Column({ default: 0 })
  totalOrders: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  totalSpent: number;

  @Column({ default: 0 })
  totalReturns: number;

  @Column({ default: true })
  isActive: boolean;

  // ── Relations ─────────────────────────────────────────────────────────────
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'storeId' })
  store: Store;

  @Column()
  storeId: string;

  @OneToMany(() => Conversation, (conv: Conversation) => conv.customer)
  conversations: Conversation[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
