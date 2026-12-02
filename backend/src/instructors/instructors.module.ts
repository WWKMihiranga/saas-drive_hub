/** Instructors: people who teach, their DMT instructor licence, weekly hours and leave. */
import { Module } from '@nestjs/common';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { InstructorDirectory } from './api.js';
import { InstructorAdminService, InstructorLicenceAlerts, InstructorRepository, InstructorSelfService, JpaInstructorDirectory } from './internal/services.js';
import { InstructorAdminController, InstructorSelfController, LeaveDecisionController } from './internal/controllers.js';

@Module({
  imports: [TenancyModule, NotificationsModule],
  providers: [InstructorRepository, InstructorAdminService, InstructorSelfService, InstructorLicenceAlerts, { provide: InstructorDirectory, useClass: JpaInstructorDirectory }],
  controllers: [InstructorAdminController, InstructorSelfController, LeaveDecisionController],
  exports: [InstructorDirectory],
})
export class InstructorsModule {}
