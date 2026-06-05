import { Entity, Column, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('whatsapp_usage')
export class WhatsappUsage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  phoneNumber: string;

  @Column({ default: 0 })
  messageCount: number;

  @Column({ type: 'date' })
  lastMessageDate: string; // YYYY-MM-DD

  @UpdateDateColumn()
  updatedAt: Date;
}
