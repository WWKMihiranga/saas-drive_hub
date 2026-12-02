/**
 * Scheduling: one calendar for lessons, theory classes, exams, medicals and simulator sessions; the
 * booking rules (no double bookings, documents, permit, balance, instructor hours and leave);
 * attendance and lesson results.
 */
import { Module } from '@nestjs/common';
import { EnrolmentModule } from '../enrolment/enrolment.module.js';
import { CatalogueModule } from '../catalogue/catalogue.module.js';
import { InstructorsModule } from '../instructors/instructors.module.js';
import { FleetModule } from '../fleet/fleet.module.js';
import { LearnersModule } from '../learners/learners.module.js';
import { TenancyModule } from '../tenancy/tenancy.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { Calendar } from './api.js';
import { CalendarEventRepository, JpaCalendar } from './internal/calendar-event.js';
import { BookingService } from './internal/booking.service.js';
import { LessonReminderJob, SchedulingController } from './internal/controllers.js';

@Module({
  imports: [EnrolmentModule, CatalogueModule, InstructorsModule, FleetModule, LearnersModule, TenancyModule, NotificationsModule],
  providers: [CalendarEventRepository, BookingService, LessonReminderJob, { provide: Calendar, useClass: JpaCalendar }],
  controllers: [SchedulingController],
  exports: [Calendar],
})
export class SchedulingModule {}
