/** Enrolment: a student's course at one school, and their licence journey. */
import { Module } from '@nestjs/common';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { CatalogueModule } from '../catalogue/catalogue.module.js';
import { InstructorsModule } from '../instructors/instructors.module.js';
import { LearnersModule } from '../learners/learners.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { Enrolments } from './api.js';
import { EnrolmentService } from './internal/enrolment.service.js';
import { DeadlineReminderJob, EnrolmentController, ReminderController } from './internal/controllers.js';

@Module({
  imports: [TenancyModule, CatalogueModule, InstructorsModule, LearnersModule, IdentityModule, BillingModule, PlatformModule, NotificationsModule],
  providers: [EnrolmentService, DeadlineReminderJob, { provide: Enrolments, useExisting: EnrolmentService }],
  controllers: [EnrolmentController, ReminderController],
  exports: [Enrolments],
})
export class EnrolmentModule {}
