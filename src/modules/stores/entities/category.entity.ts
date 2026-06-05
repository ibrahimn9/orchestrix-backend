import { Entity, Column, PrimaryGeneratedColumn, ManyToMany } from 'typeorm';
import { Store } from './store.entity';

@Entity('categories')
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;

  @Column({ default: true })
  isDefault: boolean;

  @ManyToMany(() => Store, (store) => store.categories)
  stores: Store[];
}
