import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Stock photos found through Unsplash/Pexels searches. Every search result is
 * kept, so the theme image library grows with use and later requests are
 * served from here without calling the provider again.
 */
@Entity('stock_images')
@Index(['provider', 'providerId'], { unique: true })
export class StockImage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  provider: 'unsplash' | 'pexels';

  @Column()
  providerId: string;

  /** Image URL without size parameters (the size is added when used) */
  @Column()
  baseUrl: string;

  @Column({ type: 'varchar', nullable: true })
  description: string | null;

  /** The search that found it */
  @Column()
  query: string;

  @Index()
  @Column({ type: 'varchar', default: 'general' })
  sector: string;

  @Column({ type: 'varchar', default: 'landscape' })
  orientation: 'landscape' | 'portrait' | 'squarish';

  @Column({ type: 'varchar', nullable: true })
  photographer: string | null;

  @Column({ type: 'varchar', nullable: true })
  photographerUrl: string | null;

  /** Provider page of the photo (attribution) */
  @Column({ type: 'varchar', nullable: true })
  sourceUrl: string | null;

  /** Unsplash asks apps to ping this when a photo is used */
  @Column({ type: 'varchar', nullable: true })
  downloadLocation: string | null;

  @Column({ type: 'int', default: 0 })
  usedCount: number;

  @CreateDateColumn()
  createdAt: Date;
}
