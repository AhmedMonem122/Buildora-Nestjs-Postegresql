import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { ApiResponseInterceptor } from './common/interceptors/api-response.interceptor.js';
import { RateLimitGuard } from './common/rate-limit/rate-limit.guard.js';
import { PostgresRateLimitStore } from './common/rate-limit/postgres-rate-limit.store.js';
import { RateLimitService } from './common/rate-limit/rate-limit.service.js';
import { RateLimitStore } from './common/rate-limit/rate-limit.store.js';
import type { AuthConfig } from './config/configuration.js';
import { configuration } from './config/configuration.js';
import { validateEnvironment } from './config/environment.validation.js';
import { PrismaModule } from './infrastructure/database/prisma.module.js';
import { buildLoggerParams } from './infrastructure/logging/logger.config.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { VendorsModule } from './modules/vendors/vendors.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { JobsModule } from './modules/jobs/jobs.module.js';
import { StorageModule } from './modules/storage/storage.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { MessagingModule } from './modules/messaging/messaging.module.js';
import { RfqModule } from './modules/rfq/rfq.module.js';
import { CartModule } from './modules/cart/cart.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { ShippingModule } from './modules/shipping/shipping.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { CouponsModule } from './modules/coupons/coupons.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { ContactModule } from './modules/contact/contact.module.js';

const nodeEnvironment = process.env.NODE_ENV ?? 'development';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      expandVariables: true,
      envFilePath: [`.env.${nodeEnvironment}.local`, '.env.local', '.env'],
      load: [configuration],
      validate: validateEnvironment,
    }),
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: buildLoggerParams,
    }),
    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    VendorsModule,
    CatalogModule,
    InventoryModule,
    NotificationsModule,
    JobsModule,
    StorageModule,
    RealtimeModule,
    MessagingModule,
    RfqModule,
    CartModule,
    OrdersModule,
    ShippingModule,
    ReviewsModule,
    CouponsModule,
    PaymentsModule,
    AdminModule,
    ContactModule,
  ],
  providers: [
    RateLimitService,
    PostgresRateLimitStore,
    {
      provide: RateLimitStore,
      inject: [ConfigService, RateLimitService, PostgresRateLimitStore],
      useFactory: (
        configService: ConfigService,
        memoryStore: RateLimitService,
        postgresStore: PostgresRateLimitStore,
      ): RateLimitStore => {
        const auth = configService.getOrThrow<AuthConfig>('auth');
        return auth.rateLimitStore === 'postgres' ? postgresStore : memoryStore;
      },
    },
    // Authentication runs first so per-user rate-limit subjects come from the
    // verified guard context rather than an untrusted request body.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: ApiResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
