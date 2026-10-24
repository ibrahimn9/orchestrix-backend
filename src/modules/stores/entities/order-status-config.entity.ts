import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Store } from './store.entity';

@Entity('order_status_configs')
export class OrderStatusConfig {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'storeId' })
  store: Store;

  @Column()
  storeId: string;

  @Column()
  key: string; // Internal key (e.g., 'pending', 'confirmed', 'problem')

  @Column()
  labelEn: string;

  @Column()
  labelFr: string;

  @Column()
  labelAr: string;

  @Column({ default: '#94a3b8' })
  color: string; // Hex color for the badge

  @Column({ default: 0 })
  position: number; // For reordering

  @Column({ default: false })
  isProblem: boolean; // Flag for problem state

  @Column({ default: false })
  canTransitionFromAnywhere: boolean; // Flag for problem state or other universal states

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
