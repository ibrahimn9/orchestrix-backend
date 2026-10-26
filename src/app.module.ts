import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { StoresModule } from './modules/stores/stores.module';
import { MembersModule } from './modules/members/members.module';
import { MailModule } from './modules/mail/mail.module';
import { ProductsModule } from './modules/products/products.module';
import { CustomersModule } from './modules/customers/customers.module';
import { OrdersModule } from './modules/orders/orders.module';
import { AiAgentsModule } from './modules/ai-agents/ai-agents.module';
import { ConversationEngineModule } from './modules/conversation-engine/conversation-engine.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';
import { TtsModule } from './modules/tts/tts.module';
import { ShopifyModule } from './modules/shopify/shopify.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AdminModule } from './modules/admin/admin.module';
import { StoreTemplatesModule } from './modules/store-templates/store-templates.module';
import { StorefrontEventsModule } from './modules/storefront-events/storefront-events.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', 'uploads'),
      serveRoot: '/uploads',
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('DATABASE_HOST'),
        port: configService.get<number>('DATABASE_PORT'),
        username: configService.get<string>('DATABASE_USER'),
        password: configService.get<string>('DATABASE_PASSWORD'),
        database: configService.get<string>('DATABASE_NAME'),
        entities: [__dirname + '/**/*.entity{.ts,.js}'],
        synchronize: true, // Be careful in production
        // Columns are "timestamp without time zone": the DB session must use the
        // server's zone, or DB-set dates (createdAt/updatedAt) read back shifted.
        extra: { options: `-c timezone=${Intl.DateTimeFormat().resolvedOptions().timeZone}` },
      }),
    }),
    MailModule,
    AuthModule,
    UsersModule,
    StoresModule,
    MembersModule,
    ProductsModule,
    CustomersModule,
    OrdersModule,
    AiAgentsModule,
    ConversationEngineModule,
    WhatsappModule,
    TtsModule,
    ShopifyModule,
    DashboardModule,
    AdminModule,
    StoreTemplatesModule,
    StorefrontEventsModule,
  ],
})
export class AppModule {}
