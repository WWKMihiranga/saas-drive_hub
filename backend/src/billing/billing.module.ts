/** Billing: instalments, payments (desk and online), allocations, refunds, reminders and PayHere. */
import { Module } from '@nestjs/common';
import { CONFIG } from '../shared/config/token.js';
import type { AppConfig } from '../shared/config/config.js';
import { LearnersModule } from '../learners/learners.module.js';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { Billing } from './api.js';
import { BillingService, gatewayFor, PaymentGateway } from './internal/billing.service.js';
import { DeskPaymentController, OverdueReminderController, OverdueReminderJob, PaymentController, PayHereWebhookController } from './internal/controllers.js';

@Module({
  imports: [LearnersModule, TenancyModule, NotificationsModule],
  providers: [{ provide: PaymentGateway, useFactory: (c: AppConfig) => gatewayFor(c), inject: [CONFIG] }, BillingService, OverdueReminderJob, { provide: Billing, useExisting: BillingService }],
  controllers: [DeskPaymentController, PaymentController, OverdueReminderController],
  exports: [Billing, BillingService],
})
export class BillingModule {}

/** The PayHere notify_url exists only with drivehub.payments.gateway=payhere. */
@Module({ imports: [BillingModule], providers: [{ provide: PaymentGateway, useFactory: (c: AppConfig) => gatewayFor(c), inject: [CONFIG] }], controllers: [PayHereWebhookController] })
export class PayHereModule {}
