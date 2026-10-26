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

  /** Gallery description in each language */
  @Column({ type: 'jsonb', nullable: true })
  descriptions: { en: string; fr: string; ar: string } | null;

  /** Order in the gallery */
  @Column({ type: 'int', default: 0 })
  position: number;

  @Column({ type: 'jsonb' })
  config: any;
}
