import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Store } from '../../stores/entities/store.entity';

export enum TemplateType {
  DEFAULT = 'default',
  MANUAL = 'manual',
  AI = 'ai',
}

@Entity('store_templates')
export class StoreTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  sellerId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'sellerId' })
  seller: User;

  @Column({ type: 'uuid', nullable: true })
  storeId: string;

  @ManyToOne(() => Store, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'storeId' })
  store: Store;

  /** Legacy: storefront addresses now live on the store (`Store.storefrontSlug`). */
  @Column({ type: 'varchar', unique: true, nullable: true })
  slug: string | null;

  /** Theme name shown in the theme library (preset name, "Custom theme", ...). */
  @Column({ type: 'varchar', nullable: true })
  name: string | null;

  @Column({ type: 'varchar', default: 'fr' })
  defaultLanguage: string;

  @Column({
    type: 'enum',
    enum: TemplateType,
  })
  type: TemplateType;

  @Column({ type: 'varchar', nullable: true })
  templateId: string;

  @Column({ type: 'varchar', nullable: true })
  presetId: string;

  @Column({ type: 'jsonb' })
  config: any;

  @Column({ type: 'jsonb', nullable: true })
  aiAnswers: any;

  /** The store's published (live) theme. At most one per store. */
  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
