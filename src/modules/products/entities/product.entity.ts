import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, OneToMany, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { ProductCategory } from './product-category.entity';
import { Rayon } from './rayon.entity';
import { ProductVariant } from './product-variant.entity';

export enum DiscountType {
  PERCENTAGE = 'percentage',
  FIXED = 'fixed',
}

@Entity('products')
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: number;

  @Column({ type: 'jsonb', nullable: true, default: [] })
  images: string[];

  @Column({ type: 'text', nullable: true })
  imageDescription: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  discount: number;

  @Column({
    type: 'enum',
    enum: DiscountType,
    nullable: true,
  })
  discountType: DiscountType;

  @Column({ type: 'timestamp', nullable: true })
  discountExpiration: Date;

  @Column({ default: false })
  offer: boolean;

  @Column({ default: 0 })
  numberOfSales: number;

  @Column({ default: 0 })
  numberOfAskAbout: number;

  @Column({ nullable: true })
  shopifyId: string;

  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  store: Store;

  @ManyToOne(() => ProductCategory, (category) => category.products, { nullable: true })
  category: ProductCategory;

  @ManyToOne(() => Rayon, (rayon) => rayon.products, { nullable: true })
  rayon: Rayon;

  @ManyToOne(() => User)
  creator: User;

  @OneToMany(() => ProductVariant, (variant) => variant.product, { cascade: true })
  variants: ProductVariant[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
