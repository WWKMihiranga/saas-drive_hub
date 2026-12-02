/**
 * Booking rejections are 422 slot-unavailable with `problems`: the frontend's SlotProblem codes
 * (instructor_busy, balance...).
 */
import { Controller, Get, HttpCode, Injectable, Req, type OnModuleInit } from '@nestjs/common';
import type { Request } from 'express';
import { Duration, type Instant } from '@js-joda/core';
import { Post } from '../../shared/web/routing.js';
import { currentUser } from '../../shared/web/http.js';
import { F, pathUuid, queryLocalDate, readBody, V, validate } from '../../shared/web/input.js';
import { Db } from '../../shared/persistence/db.js';
import { BusinessZone } from '../../shared/time/time.js';
import { instantFromDb } from '../../shared/persistence/types.js';
import { PhoneNumbers } from '../../shared/domain/domain.js';
import type { ScheduledJob } from '../../shared/jobs/jobs.js';
import { JobScheduler } from '../../shared/jobs/scheduler.js';
import { Learners } from '../../learners/api.js';
import { InstructorDirectory } from '../../instructors/api.js';
import { SchoolDirectory, type SchoolView } from '../../tenancy/api.js';
import { Notifier, Phrase, Sms } from '../../notifications/api.js';
import { BookingService } from './booking.service.js';

@Controller()
export class SchedulingController {
  constructor(private readonly booking: BookingService) {}

  /** Book a lesson (checks instructor, vehicle and student together) */
  @Post('schools/:schoolId/lessons')
  @HttpCode(201)
  async book(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const b = readBody(req, { enrolmentId: F.uuid(), start: F.instant(), instructorId: F.uuid(), vehicleId: F.uuid() });
    validate(b, { enrolmentId: [V.notNull()], start: [V.notNull()], vehicleId: [V.notNull()] });
    return this.booking.bookForSchool(currentUser(), schoolId, b.enrolmentId!, b.start!, b.instructorId, b.vehicleId);
  }

  /** Book a theory class, DMT written test, DMT trial or NTMI medical */
  @Post('schools/:schoolId/appointments')
  @HttpCode(201)
  async appointment(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const b = readBody(req, {
      type: F.string(),
      enrolmentId: F.uuid(),
      start: F.instant(),
      minutes: F.integer(),
      instructorId: F.uuid(),
      vehicleId: F.uuid(),
      branchId: F.uuid(),
      title: F.string(),
      note: F.string(),
      capacity: F.integer(),
      enrolmentIds: F.list(F.uuid()),
    });
    return this.booking.createAppointment(currentUser(), schoolId, b);
  }

  /** Bookable start times for a day */
  @Get('me/enrolments/:enrolmentId/slots')
  async slots(@Req() req: Request) {
    const enrolmentId = pathUuid(req, 'enrolmentId');
    const date = queryLocalDate(req, 'date');
    return this.booking.studentSlots(currentUser(), enrolmentId, date);
  }

  /** Book a lesson with my regular instructor */
  @Post('me/lessons')
  @HttpCode(201)
  async bookMine(@Req() req: Request) {
    const b = readBody(req, { enrolmentId: F.uuid(), start: F.instant() });
    validate(b, { enrolmentId: [V.notNull()], start: [V.notNull()] });
    return this.booking.bookForStudent(currentUser(), b.enrolmentId!, b.start!);
  }

  /** Move a lesson or appointment (students: their own lessons, outside the cut-off) */
  @Post('events/:eventId/reschedule')
  async reschedule(@Req() req: Request) {
    const eventId = pathUuid(req, 'eventId');
    const b = readBody(req, { start: F.instant() });
    return this.booking.reschedule(currentUser(), eventId, b.start);
  }

  /** Record a written test, trial or medical result from its day (school office) */
  @Post('events/:eventId/result')
  async result(@Req() req: Request) {
    const eventId = pathUuid(req, 'eventId');
    const b = readBody(req, { passed: F.booleanObj(), faults: F.list(F.string()), note: F.string() });
    return this.booking.result(currentUser(), eventId, b.passed === true, (b.faults ?? []).filter((x): x is string => x != null), b.note);
  }

  /** Cancel an upcoming lesson (students: free up to the school's cut-off) */
  @Post('events/:eventId/cancel')
  async cancel(@Req() req: Request) {
    const eventId = pathUuid(req, 'eventId');
    return this.booking.cancel(currentUser(), eventId);
  }

  /** Mark a lesson completed or no-show (office staff, or the lesson's instructor) */
  @Post('events/:eventId/attendance')
  async attendance(@Req() req: Request) {
    const eventId = pathUuid(req, 'eventId');
    const b = readBody(req, { status: F.string() });
    validate(b, { status: [V.notBlank()] });
    return this.booking.attendance(currentUser(), eventId, b.status!);
  }

  /** Finish a lesson: skill ratings and a note for the student (safe to repeat) */
  @Post('instructor/me/lessons/:eventId/complete')
  async complete(@Req() req: Request) {
    const eventId = pathUuid(req, 'eventId');
    const b = readBody(req, { skills: F.map(F.integer()), note: F.string() });
    validate(b, { skills: [V.notNull()], note: [V.size(0, 1000)] });
    return this.booking.complete(currentUser(), eventId, b.skills!, b.note);
  }
}

const DAY_AHEAD = Duration.ofHours(24);
/** In-app only: DMT tests, trials and NTMI medicals coming up within 3 days. */
const EXAM_AHEAD = Duration.ofHours(72);
const DAY_MIN = Duration.ofHours(3);
const SOON = Duration.ofHours(2);
const JUST_BOOKED = Duration.ofHours(1);

/**
 * "SMS reminders: 24 hours and 2 hours before each lesson" (student profile). Every 5 minutes:
 * 24 h: lessons and DMT/NTMI appointments starting in (3 h, 24 h]; 2 h: lessons starting in (0, 2 h].
 * Not sent for events booked in the last hour, cancelled events, or students who turned SMS
 * reminders off. Dedupe keys make each reminder go once. Exam and medical reminders also go to the
 * student's in-app notifications, plus an in-app (no SMS) one when they are 3 days away.
 */
@Injectable()
export class LessonReminderJob implements ScheduledJob, OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly learners: Learners,
    private readonly instructors: InstructorDirectory,
    private readonly schools: SchoolDirectory,
    private readonly notifier: Notifier,
    private readonly scheduler: JobScheduler,
    private readonly zone: BusinessZone,
  ) {}

  onModuleInit() {
    this.scheduler.register(this, '0 */5 * * * *');
  }

  name() {
    return 'lesson-reminders';
  }

  async run(now: Instant): Promise<number> {
    const due = await this.db.query<Record<string, string | null>>(
      `SELECT id, school_id, type, start_at, student_id, instructor_id, created_at FROM calendar_event
       WHERE status = 'scheduled' AND student_id IS NOT NULL AND type IN ('lesson', 'simulator', 'written', 'trial', 'medical')
         AND start_at > ? AND start_at <= ?
       ORDER BY start_at`,
      [now, now.plus(EXAM_AHEAD)],
    );
    const schoolCache = new Map<string, SchoolView | null>();
    let queued = 0;
    for (const r of due) {
      const e = { id: r.id!, schoolId: r.school_id!, type: r.type!, start: instantFromDb(r.start_at)!, studentId: r.student_id!, instructorId: r.instructor_id, createdAt: instantFromDb(r.created_at)! };
      if (e.createdAt.isAfter(now.minus(JUST_BOOKED)) && !e.createdAt.isAfter(now)) continue;
      const lesson = e.type === 'lesson' || e.type === 'simulator';
      const left = Duration.between(now, e.start);
      if (left.compareTo(DAY_AHEAD) > 0) {
        // 3 days to go: an in-app reminder for exams and medicals (lessons only get the SMS ones).
        if (lesson) continue;
        if (!schoolCache.has(e.schoolId)) schoolCache.set(e.schoolId, await this.schools.byId(e.schoolId));
        const school = schoolCache.get(e.schoolId);
        const student = school?.status === 'active' ? await this.learners.byId(e.studentId) : null;
        if (!school || !student) continue;
        await this.notifier.notice({
          audience: 'student',
          ownerId: e.studentId,
          kind: 'exam',
          tone: 'info',
          title: 'notice.exam.soon',
          template: 'exam.reminder',
          params: new Map<string, unknown>([['school', school.name], ['exam', new Phrase('exam.' + e.type)], ['when', e.start]]),
          locale: student.language,
          dedupeKey: `notice:event:${e.id}:3d`,
        });
        continue;
      }
      const step = left.compareTo(SOON) <= 0 ? '2h' : left.compareTo(DAY_MIN) > 0 ? '24h' : null;
      if (step == null || (step === '2h' && !lesson)) continue;
      if (!schoolCache.has(e.schoolId)) schoolCache.set(e.schoolId, await this.schools.byId(e.schoolId));
      const school = schoolCache.get(e.schoolId);
      if (!school || school.status !== 'active') continue;
      const student = await this.learners.byId(e.studentId);
      const phone = student == null ? null : PhoneNumbers.normalizeMobile(student.phone);
      if (phone === null || student == null) continue;
      let m: Sms;
      if (lesson) {
        const teacher = e.instructorId == null ? '' : ((await this.instructors.byId(e.instructorId))?.name ?? '');
        m =
          step === '2h'
            ? Sms.to(phone, 'lesson.reminder.2h').param('time', e.start.atZone(this.zone.id).toLocalTime())
            : Sms.to(phone, 'lesson.reminder.24h').param('when', e.start).param('cutoff', (await this.schools.settingsOf(e.schoolId)).cancelCutoffHours);
        m = m.param('instructor', teacher);
      } else {
        m = Sms.to(phone, 'exam.reminder')
          .param('when', e.start)
          .param('exam', new Phrase('exam.' + e.type))
          .notice({ audience: 'student', ownerId: e.studentId, kind: 'exam', tone: 'warning', title: 'notice.exam.tomorrow' });
      }
      const outcome = await this.notifier.sms(m.param('school', school.name).withLocale(student.language).school(e.schoolId).user(student.userId).withKind('REMINDER').dedupe(`event:${e.id}:${step}`));
      if (outcome === 'QUEUED') queued++;
    }
    return queued;
  }
}
