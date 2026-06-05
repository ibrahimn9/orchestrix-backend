import { Entity, Column, PrimaryGeneratedColumn, ManyToOne } from 'typeorm';
import { Exclude } from 'class-transformer';
import { Product } from './product.entity';

@Entity('product_variants')
export class ProductVariant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'jsonb' })
  characteristics: {
    color?: string;
    storage?: string;
    size?: string;
    [key: string]: any;
  };

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: number;

  @Column({ default: 0 })
  quantity: number;

  @Column({ nullable: true })
  img?: string;

  @Column({ default: true })
  available: boolean;

  @Column({ nullable: true })
  shopifyVariantId: string;

  @Exclude()
  @ManyToOne(() => Product, (product) => product.variants, { onDelete: 'CASCADE' })
  product: Product;
}
