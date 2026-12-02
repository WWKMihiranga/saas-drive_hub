/** Notifications: SMS outbox, templates, reminder preferences (WhatsApp / push later). */
import { Inject, Module } from '@nestjs/common';
import { CONFIG } from '../shared/config/token.js';
import type { AppConfig } from '../shared/config/config.js';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { NotificationPrefs, Notices, Notifier, SmsUsage } from './api.js';
import { Templates } from './internal/templates.js';
import { JdbcNotificationPrefs, JdbcSmsUsage, LogSmsGateway, OutboxDispatcher, OutboxNotifier, SmsAllowance, SmsGateway } from './internal/outbox.js';
import { NotificationPrefsController } from './internal/controllers.js';
import { JdbcNotices, NoticesController } from './internal/notices.js';

@Module({
  imports: [TenancyModule, PlatformModule],
  providers: [
    Templates,
    JdbcNotificationPrefs,
    SmsAllowance,
    OutboxDispatcher,
    { provide: SmsGateway, useClass: LogSmsGateway },
    { provide: Notifier, useClass: OutboxNotifier },
    { provide: NotificationPrefs, useExisting: JdbcNotificationPrefs },
    { provide: SmsUsage, useClass: JdbcSmsUsage },
    { provide: Notices, useClass: JdbcNotices },
  ],
  controllers: [NotificationPrefsController, NoticesController],
  exports: [Notifier, Notices, NotificationPrefs, SmsUsage, OutboxDispatcher, Templates, JdbcNotificationPrefs],
})
export class NotificationsModule {
  constructor(@Inject(CONFIG) config: AppConfig) {
    // drivehub.sms.gateway: "log" is the only gateway until an SMS provider is contracted.
    if (config.sms.gateway !== 'log') throw new Error(`No SMS gateway '${config.sms.gateway}' (drivehub.sms.gateway); only 'log' exists yet`);
  }
}
