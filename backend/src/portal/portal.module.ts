/**
 * Portal: the frontend's read models (DemoData per area), admin approval, data export and the
 * actions that need several modules at once (reviews, roster changes, student edits, school
 * registration).
 */
import { Module } from '@nestjs/common';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { InstructorsModule } from '../instructors/instructors.module.js';
import { FleetModule } from '../fleet/fleet.module.js';
import { CatalogueModule } from '../catalogue/catalogue.module.js';
import { LearnersModule } from '../learners/learners.module.js';
import { EnrolmentModule } from '../enrolment/enrolment.module.js';
import { SchedulingModule } from '../scheduling/scheduling.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ExpensesModule } from '../expenses/expenses.module.js';
import { PortalService } from './portal.service.js';
import { DataExportController, PortalController, ReviewController, RosterController, SchoolApplicationController, SchoolApprovalController, StudentEditController } from './controllers.js';

@Module({
  imports: [TenancyModule, PlatformModule, IdentityModule, InstructorsModule, FleetModule, CatalogueModule, LearnersModule, EnrolmentModule, SchedulingModule, BillingModule, NotificationsModule, ExpensesModule],
  providers: [PortalService],
  controllers: [PortalController, ReviewController, RosterController, SchoolApplicationController, SchoolApprovalController, StudentEditController, DataExportController],
})
export class PortalModule {}
