import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminController } from './admin/admin.controller.js';
import { AuditService } from './audit/audit.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import { ConsoleOtpSender, OTP_SENDER, WhatsAppOtpSender } from './auth/otp.provider.js';
import { OtpService } from './auth/otp.service.js';
import { CatalogController } from './catalog/catalog.controller.js';
import { AllExceptionsFilter } from './common/exception.filter.js';
import { ENV, type Env } from './config/env.js';
import { HealthController } from './health.controller.js';
import { IntegrationsController } from './integrations/integrations.controller.js';
import { IntegrationsService } from './integrations/integrations.service.js';
import { MaintenanceScheduler } from './jobs/maintenance.scheduler.js';
import { MaintenanceService } from './jobs/maintenance.service.js';
import { NotificationsService } from './notifications/notifications.service.js';
import { MockPaymentProvider, PAYMENT_PROVIDER } from './payments/payment.provider.js';
import { PaymentsController } from './payments/payments.controller.js';
import { PaymentsService } from './payments/payments.service.js';
import { PrismaService } from './prisma/prisma.service.js';
import { OffersService } from './rfqs/offers.service.js';
import { RfqsController } from './rfqs/rfqs.controller.js';
import { RfqsService } from './rfqs/rfqs.service.js';
import { SupplierController } from './rfqs/supplier.controller.js';
import { SalesService } from './sales/sales.service.js';
import { SettingsController } from './settings/settings.controller.js';
import { SettingsService } from './settings/settings.service.js';
import { SuppliersController } from './suppliers/suppliers.controller.js';
import { SuppliersService } from './suppliers/suppliers.service.js';
import { WhatsAppInbound } from './whatsapp/inbound.service.js';
import { OfferFlowService } from './whatsapp/offer-flow.service.js';
import { WhatsAppOutbox } from './whatsapp/outbox.service.js';
import { SignedTokens } from './whatsapp/signed-token.js';
import { SupplierLinkController } from './whatsapp/supplier-link.controller.js';
import { WhatsAppConfig } from './whatsapp/whatsapp.config.js';
import { WhatsAppController } from './whatsapp/whatsapp.controller.js';
import {
  CloudApiTransport,
  MockWhatsAppTransport,
  WHATSAPP_TRANSPORT,
  WhatsAppTransportRouter,
} from './whatsapp/whatsapp.transport.js';

/**
 * Modular Monolith: كل مجال في مجلد مستقل، والوحدة الجذرية تربطها.
 * الإعدادات تُمرَّر صراحة حتى تستطيع الاختبارات تشغيل التطبيق بإعداداتها.
 */
@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [
        JwtModule.register({
          secret: env.JWT_SECRET,
          signOptions: { expiresIn: env.JWT_EXPIRES_IN as `${number}d` },
        }),
        ThrottlerModule.forRoot({
          throttlers: [
            { name: 'default', ttl: 60_000, limit: env.NODE_ENV === 'test' ? 10_000 : 120 },
          ],
          skipIf: () => env.NODE_ENV === 'test',
        }),
      ],
      controllers: [
        HealthController,
        AuthController,
        CatalogController,
        RfqsController,
        SupplierController,
        PaymentsController,
        SuppliersController,
        SettingsController,
        IntegrationsController,
        AdminController,
        WhatsAppController,
        SupplierLinkController,
      ],
      providers: [
        { provide: ENV, useValue: env },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        // مزوّدو الخدمات الخارجية
        {
          provide: OTP_SENDER,
          useClass: env.OTP_PROVIDER === 'whatsapp' ? WhatsAppOtpSender : ConsoleOtpSender,
        },
        WhatsAppConfig,
        CloudApiTransport,
        MockWhatsAppTransport,
        { provide: WHATSAPP_TRANSPORT, useClass: WhatsAppTransportRouter },
        WhatsAppOutbox,
        SignedTokens,
        WhatsAppInbound,
        OfferFlowService,
        { provide: PAYMENT_PROVIDER, useClass: MockPaymentProvider },
        PrismaService,
        AuditService,
        SettingsService,
        IntegrationsService,
        NotificationsService,
        OtpService,
        SuppliersService,
        RfqsService,
        OffersService,
        PaymentsService,
        SalesService,
        MaintenanceService,
        MaintenanceScheduler,
      ],
    };
  }
}
