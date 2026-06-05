import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, OneToMany } from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { Product } from './product.entity';

@Entity('rayons')
export class Rayon {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  store: Store;

  @OneToMany(() => Product, (product) => product.rayon)
  products: Product[];
}
