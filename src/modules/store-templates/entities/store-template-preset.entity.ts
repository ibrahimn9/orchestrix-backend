import { Entity, PrimaryColumn, Column } from 'typeorm';

@Entity('store_template_presets')
export class StoreTemplatePreset {
  @PrimaryColumn('varchar')
  id: string; // e.g., 'aurora', 'sahara'

  @Column()
  name: string;

  @Column({ nullable: true })
  description: string;

  @Column()
  previewImage: string;

  @Column({ type: 'jsonb' })
  config: any;
}
