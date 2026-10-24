import { Entity, Column, PrimaryGeneratedColumn, ManyToOne } from 'typeorm';
import { Exclude } from 'class-transformer';
import { Product } from './product.entity';

@Entity('product_variants')
export class ProductVariant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Option values keyed by option name, e.g. { Taille: 'M', Couleur: 'Noir' }. Empty for the default variant. */
  @Column({ type: 'jsonb' })
  characteristics: Record<string, string>;

  /** Display order (also keeps the AI agent's variant refs stable) */
  @Column({ default: 0 })
  position: number;

  /** Selling price in DA */
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: number;

  /** Old price shown crossed out ("prix barré"); only kept when higher than price */
  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  compareAtPrice: number | null;

  /** What the seller pays per item; private, used for margin and profit */
  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  costPrice: number | null;

  @Column({ type: 'varchar', nullable: true })
  sku: string | null;

  @Column({ default: 0 })
  quantity: number;

  @Column({ nullable: true })
  img?: string;

  /** Derived: !product.trackInventory || quantity > 0. Kept as a column for consumers. */
  @Column({ default: true })
  available: boolean;

  @Column({ nullable: true })
  shopifyVariantId: string;

  @Exclude()
  @ManyToOne(() => Product, (product) => product.variants, { onDelete: 'CASCADE', orphanedRowAction: 'delete' })
  product: Product;
}
