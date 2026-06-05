import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, OneToOne, JoinColumn } from 'typeorm';
import { Store } from '../../stores/entities/store.entity';

export enum AiAgentLanguage {
  ARABIC = 'arabic',
  FRENCH = 'french',
  ENGLISH = 'english'
}

export enum AiAgentStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive'
}

export enum AiAgentTone {
  PROFESSIONAL = 'professional',
  FRIENDLY = 'friendly',
  CASUAL = 'casual',
  ENTHUSIASTIC = 'enthusiastic'
}

@Entity('ai_agents')
export class AiAgent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({
    type: 'enum',
    enum: AiAgentLanguage,
    default: AiAgentLanguage.FRENCH
  })
  language: AiAgentLanguage;

  @Column({ type: 'text', nullable: true })
  firstMessage: string;

  @Column({
    type: 'enum',
    enum: AiAgentStatus,
    default: AiAgentStatus.ACTIVE
  })
  status: AiAgentStatus;

  @Column({
    type: 'enum',
    enum: AiAgentTone,
    default: AiAgentTone.PROFESSIONAL
  })
  tone: AiAgentTone;

  @Column({ nullable: true })
  whatsappNumber: string;

  // Stat fields
  @Column({ type: 'int', default: 0 })
  totalConversations: number;

  @Column({ type: 'int', default: 0 })
  totalOrdersGenerated: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 0 })
  successRate: number; // percentage (0 - 100)

  @OneToOne(() => Store, (store) => store.aiAgent, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'storeId' })
  store: Store;

  @Column()
  storeId: string;

  @Column({ default: false })
  voiceEnabled: boolean;

  @Column({ nullable: true, default: 'nova' })
  voiceId: string; // alloy | echo | fable | nova | onyx | shimmer

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
