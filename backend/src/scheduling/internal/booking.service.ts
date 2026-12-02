/**
 * Booking, cancelling, attendance and lesson results. Every booking locks the instructor, vehicle and
 * student rows (always in that order, so concurrent bookings can't deadlock), re-reads the clashing
 * events and only then inserts: two people can't take the same slot.
 */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Duration, LocalTime, type Instant, type LocalDate } from '@js-joda/core';
import { Db } from '../../shared/persistence/db.js';
import { AppClock, BusinessZone } from '../../shared/time/time.js';
import { Events } from '../../shared/events.js';
import { BusinessRuleException, ForbiddenException, InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { dayLabel, isBlank, PhoneNumbers, strip, type VehicleClass } from '../../shared/domain/domain.js';
import { vehicleTypes } from '../../shared/domain/licence.js';
import { Roles, type CurrentUser } from '../../shared/security/current-user.js';
import { SchoolDirectory } from '../../tenancy/api.js';
import { PackageDirectory, type PackageView } from '../../catalogue/api.js';
import { InstructorDirectory, type InstructorView } from '../../instructors/api.js';
import { Fleet, type VehicleView } from '../../fleet/api.js';
import { Learners } from '../../learners/api.js';
import { balance, EnrolmentCancelled, Enrolments, type EnrolmentView } from '../../enrolment/api.js';
import { Notifier, Phrase, Sms, type NoticeSpec } from '../../notifications/api.js';
import type { EventView } from '../api.js';
import { CalendarEvent, CalendarEventRepository } from './calendar-event.js';
import { check } from './slot-rules.js';

/** Start times offered in the student app (same as src/app/student/book). */
export const STUDENT_TIMES = [
  LocalTime.of(6, 30),
  LocalTime.of(7, 30),
  LocalTime.of(8, 30),
  LocalTime.of(9, 30),
  LocalTime.of(10, 30),
  LocalTime.of(11, 30),
  LocalTime.of(13, 0),
  LocalTime.of(14, 0),
  LocalTime.of(15, 0),
  LocalTime.of(16, 0),
  LocalTime.of(17, 0),
  LocalTime.of(18, 0),
];

export interface Slot {
  start: Instant;
  end: Instant;
  ok: boolean;
  problems: string[];
}

/** Messages to a student that also go to their in-app notifications (the bell). */
const IN_APP = new Map<string, Omit<NoticeSpec, 'audience' | 'ownerId'>>([
  ['exam.booked', { kind: 'exam', tone: 'info', title: 'notice.exam.booked' }],
  ['lesson.cancelled', { kind: 'lesson', tone: 'warning', title: 'notice.lesson.cancelled' }],
  ['lesson.moved', { kind: 'lesson', tone: 'info', title: 'notice.lesson.moved' }],
]);

export const APPOINTMENT_TITLES = new Map([
  ['theory', 'Theory class'],
  ['written', 'DMT written test'],
  ['trial', 'DMT practical trial'],
  ['medical', 'NTMI medical'],
]);

export interface Appointment {
  type: string | null;
  enrolmentId: string | null;
  start: Instant | null;
  minutes: number | null;
  instructorId: string | null;
  vehicleId: string | null;
  branchId: string | null;
  title: string | null;
  note: string | null;
  capacity: number | null;
  enrolmentIds: (string | null)[] | null;
}

type Access = 'STUDENT' | 'OFFICE' | 'INSTRUCTOR';

@Injectable()
export class BookingService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly events: CalendarEventRepository,
    private readonly enrolments: Enrolments,
    private readonly packages: PackageDirectory,
    private readonly instructors: InstructorDirectory,
    private readonly fleet: Fleet,
    private readonly learners: Learners,
    private readonly schools: SchoolDirectory,
    private readonly sms: Notifier,
    private readonly bus: Events,
    private readonly zone: BusinessZone,
    private readonly clock: AppClock,
  ) {}

  onModuleInit() {
    // EnrolmentCancellations: a cancelled enrolment's upcoming lessons and appointments are
    // cancelled with it (no SMS: the school tells the student).
    this.bus.on(EnrolmentCancelled, (e) => this.onEnrolmentCancelled(e));
  }

  private tx<T>(fn: () => Promise<T>) {
    return this.db.tx(fn);
  }

  /* --------------------------------- booking --------------------------------- */

  /** Front desk books a lesson, choosing instructor and vehicle. */
  async bookForSchool(user: CurrentUser, schoolId: string, enrolmentId: string, start: Instant, instructorId: string | null, vehicleId: string | null): Promise<EventView> {
    return this.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const e = await this.enrolmentOfSchool(enrolmentId, schoolId);
      return this.book(e, start, instructorId ?? e.instructorId, vehicleId, null, user.userId);
    });
  }

  /** Student books with their regular instructor and the school's matching car. */
  async bookForStudent(user: CurrentUser, enrolmentId: string, start: Instant): Promise<EventView> {
    return this.tx(async () => {
      const e = await this.ownEnrolment(user, enrolmentId);
      const pkg = await this.pkg(e);
      const car = await this.defaultVehicle(e.schoolId, pkg);
      if (!car) throw new BusinessRuleException('no-vehicle', 'The school has no vehicle for your course available right now.');
      const town = (await this.learners.byId(e.studentId))?.town ?? '';
      return this.book(e, start, e.instructorId, car.id, isBlank(town) ? null : town + ' junction', user.userId);
    });
  }

  /** Which of the day's start times the student can book (server-side: it sees every school booking). */
  async studentSlots(user: CurrentUser, enrolmentId: string, day: LocalDate): Promise<Slot[]> {
    return this.db.tx(
      async () => {
        const e = await this.ownEnrolment(user, enrolmentId);
        const pkg = await this.pkg(e);
        const teacher = await this.instructor(e.instructorId, e.schoolId);
        const car = await this.defaultVehicle(e.schoolId, pkg);
        const minutes = (await this.schools.settingsOf(e.schoolId)).lessonMinutes;
        const out: Slot[] = [];
        for (const t of STUDENT_TIMES) {
          const s = day.atTime(t).atZone(this.zone.id);
          const start = s.toInstant();
          const end = s.plusMinutes(minutes).toInstant();
          if (!car) {
            out.push({ start, end, ok: false, problems: ['vehicle_class'] });
            continue;
          }
          const problems = await this.problems(e, pkg, teacher, car, start, end, null);
          out.push({ start, end, ok: problems.length === 0, problems });
        }
        return out;
      },
      { readOnly: true },
    );
  }

  private async book(e: EnrolmentView, start: Instant, instructorId: string, vehicleId: string | null, pickup: string | null, bookedBy: string | null): Promise<EventView> {
    if (e.status !== 'active') throw new BusinessRuleException('enrolment-not-active', 'Lessons can only be booked for an active enrolment.');
    if (vehicleId == null) throw new InvalidParameterException('vehicleId', 'Choose a vehicle.');
    const pkg = await this.pkg(e);
    const teacher = await this.instructor(instructorId, e.schoolId);
    const found = await this.fleet.byId(vehicleId);
    const car = found && found.schoolId === e.schoolId ? found : null;
    if (!car) throw new NotFoundException('vehicle', vehicleId);
    await this.instructors.lock(teacher.id);
    await this.fleet.lock(car.id);
    await this.learners.lock(e.studentId);
    const minutes = (await this.schools.settingsOf(e.schoolId)).lessonMinutes;
    const end = start.plus(Duration.ofMinutes(minutes));
    const problems = await this.problems(e, pkg, teacher, car, start, end, null);
    if (problems.length) throw new BusinessRuleException('slot-unavailable', "That lesson can't be booked.", { problems });
    const ev = this.events.persist(CalendarEvent.lesson(e.schoolId, title(car.cls), start, end, e.studentId, e.id, teacher.id, car.id, e.branchId, pickup, bookedBy));
    await this.notifyStudent(e.studentId, e.schoolId, 'lesson.booked', [
      ['when', start],
      ['instructor', teacher.name],
    ]);
    return ev.toView();
  }

  private async problems(e: EnrolmentView, pkg: PackageView, teacher: InstructorView, car: VehicleView, start: Instant, end: Instant, ignore: string | null): Promise<string[]> {
    const settings = await this.schools.settingsOf(e.schoolId);
    const startZ = start.atZone(this.zone.id);
    const busy = (await this.events.overlapping(start, end, teacher.id, car.id, e.studentId)).map((x) => ({
      eventId: x.id,
      status: x.status,
      start: x.startAt,
      end: x.endAt,
      instructorId: x.instructorId,
      vehicleId: x.vehicleId,
      studentId: x.studentId,
    }));
    return check(
      { start, end, day: startZ.toLocalDate() },
      { studentId: e.studentId, permitDate: e.permitDate, balance: balance(e) },
      { cls: pkg.cls, transmission: pkg.transmission, types: vehicleTypes(pkg) },
      { id: teacher.id, licenceExpiry: teacher.licenceExpiry },
      { id: car.id, cls: car.cls, transmission: car.transmission, status: car.status, revenueExpiry: car.revenueExpiry, insuranceExpiry: car.insuranceExpiry },
      busy,
      this.clock.instant(),
      settings.bookingBalanceLimit,
      ignore,
      await this.instructors.unavailableReason(teacher.id, startZ, end.atZone(this.zone.id)),
    );
  }

  /* ------------------------------- appointments ------------------------------- */

  /**
   * Calendar "New appointment": a theory class for several students, or one student's DMT written
   * test, DMT trial or NTMI medical. Office staff. The instructor, vehicle and student(s) must be
   * free; the student gets an SMS now and the reminder job's SMS a day before.
   */
  async createAppointment(user: CurrentUser, schoolId: string, a: Appointment): Promise<EventView> {
    return this.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const type = a.type == null ? '' : a.type;
      if (!APPOINTMENT_TITLES.has(type)) throw new InvalidParameterException('type', 'Choose a theory class, written test, trial or medical.');
      const now = this.clock.instant();
      if (a.start == null || !a.start.isAfter(now)) throw new InvalidParameterException('start', 'Choose a date and time in the future.');
      const minutes = a.minutes == null ? (type === 'theory' ? 120 : 60) : a.minutes;
      if (minutes < 15 || minutes > 480) throw new InvalidParameterException('minutes', 'Choose 15 minutes to 8 hours.');
      const end = a.start.plus(Duration.ofMinutes(minutes));
      const ttl = a.title == null || isBlank(a.title) ? APPOINTMENT_TITLES.get(type)! : strip(a.title);
      const note = a.note == null || isBlank(a.note) ? null : strip(a.note);
      if (ttl.length > 160 || (note != null && note.length > 200)) throw new InvalidParameterException(ttl.length > 160 ? 'title' : 'note', "That's too long.");
      let teacher: InstructorView | null = null;
      if (a.instructorId != null) {
        const i = await this.instructors.byId(a.instructorId);
        if (!i || i.schoolId !== schoolId || !i.active) throw new InvalidParameterException('instructorId', 'Choose one of your instructors.');
        teacher = i;
      }
      let car: VehicleView | null = null;
      if (a.vehicleId != null) {
        const v = await this.fleet.byId(a.vehicleId);
        if (!v || v.schoolId !== schoolId || v.status !== 'active') throw new InvalidParameterException('vehicleId', 'Choose one of your vehicles in service.');
        car = v;
      }
      let ev: CalendarEvent;
      if (type === 'theory') {
        const branch = a.branchId;
        if (branch == null || !(await this.schools.branchesOf([schoolId])).some((b) => b.id === branch)) throw new InvalidParameterException('branchId', 'Choose the branch where the class is held.');
        const who: EnrolmentView[] = [];
        for (const id of [...new Set(a.enrolmentIds ?? [])]) who.push(await this.enrolmentOfSchool(id as string, schoolId));
        const capacity = a.capacity == null ? Math.max(who.length, 20) : a.capacity;
        if (capacity < 1 || capacity > 100 || capacity < who.length) throw new InvalidParameterException('capacity', 'Seats must be 1 to 100, and at least the number of students added.');
        if (teacher != null) {
          await this.instructors.lock(teacher.id);
          await this.clash(a.start, end, teacher.id, null, null, null);
        }
        ev = this.events.persist(CalendarEvent.appointment(schoolId, type, ttl, a.start, end, null, null, teacher?.id ?? null, null, branch, capacity, who.map((e) => e.studentId), note, user.userId));
        for (const e of who) {
          await this.notifyStudent(e.studentId, schoolId, 'theory.booked', [
            ['when', a.start],
            ['note', note ?? ''],
            ['school', await this.schoolName(schoolId)],
          ]);
        }
      } else {
        if (a.enrolmentId == null) throw new InvalidParameterException('enrolmentId', 'Choose the student.');
        const e = await this.enrolmentOfSchool(a.enrolmentId, schoolId);
        if (e.status !== 'active') throw new BusinessRuleException('enrolment-not-active', 'Appointments can only be booked for an active enrolment.');
        if (teacher != null) await this.instructors.lock(teacher.id);
        if (car != null) await this.fleet.lock(car.id);
        await this.learners.lock(e.studentId);
        await this.clash(a.start, end, teacher?.id ?? null, car?.id ?? null, e.studentId, null);
        // Re-sits: not before the waiting period after a fail, and not past the attempt limit.
        if (type === 'written' || type === 'trial') await this.enrolments.checkRetake(e.id, type, a.start.atZone(this.zone.id).toLocalDate());
        ev = this.events.persist(CalendarEvent.appointment(schoolId, type, ttl, a.start, end, e.studentId, e.id, teacher?.id ?? null, car?.id ?? null, e.branchId, null, [], note, user.userId));
        if (type === 'trial') await this.enrolments.trialBooked(e.id, a.start.atZone(this.zone.id).toLocalDate());
        await this.notifyStudent(e.studentId, schoolId, 'exam.booked', [
          ['when', a.start],
          ['exam', new Phrase('exam.' + type)],
          ['note', note ?? ''],
          ['school', await this.schoolName(schoolId)],
        ]);
      }
      return ev.toView();
    });
  }

  /** Anyone in [start, end) who is already busy: 422 slot-unavailable with the frontend's codes. */
  private async clash(start: Instant, end: Instant, instructorId: string | null, vehicleId: string | null, studentId: string | null, ignore: string | null) {
    const problems: string[] = [];
    for (const x of await this.events.overlapping(start, end, instructorId, vehicleId, studentId)) {
      if (x.id === ignore || x.status === 'cancelled') continue;
      if (instructorId != null && instructorId === x.instructorId && !problems.includes('instructor_busy')) problems.push('instructor_busy');
      if (vehicleId != null && vehicleId === x.vehicleId && !problems.includes('vehicle_busy')) problems.push('vehicle_busy');
      if (studentId != null && studentId === x.studentId && !problems.includes('student_busy')) problems.push('student_busy');
    }
    if (problems.length) throw new BusinessRuleException('slot-unavailable', "That time isn't free.", { problems });
  }

  private async schoolName(schoolId: string): Promise<string> {
    return (await this.schools.byId(schoolId))?.name ?? '';
  }

  /**
   * Move a lesson or appointment to a new start (same length). Office staff any time; a student moves
   * their own lesson only outside the free-cancellation cut-off.
   */
  async reschedule(user: CurrentUser, eventId: string, start: Instant | null): Promise<EventView> {
    return this.tx(async () => {
      const ev = await this.event(eventId);
      const who = this.access(user, ev);
      const now = this.clock.instant();
      if (ev.status !== 'scheduled' || ev.startAt.isBefore(now)) throw new BusinessRuleException('not-movable', 'Only upcoming lessons and appointments can be moved.');
      if (start == null || !start.isAfter(now)) throw new InvalidParameterException('start', 'Choose a date and time in the future.');
      if (who === 'INSTRUCTOR' || (who === 'STUDENT' && ev.type !== 'lesson')) throw new ForbiddenException('Ask the school office to move this.');
      if (who === 'STUDENT') await this.cutoff(ev, now);
      const end = start.plus(Duration.between(ev.startAt, ev.endAt));
      if (ev.type === 'lesson') {
        const e = await this.enrolments.byId(ev.enrolmentId!);
        if (!e) throw new NotFoundException('enrolment', ev.enrolmentId);
        const teacher = await this.instructor(ev.instructorId!, ev.schoolId);
        const car = await this.fleet.byId(ev.vehicleId!);
        if (!car) throw new NotFoundException('vehicle', ev.vehicleId);
        await this.instructors.lock(teacher.id);
        await this.fleet.lock(car.id);
        await this.learners.lock(e.studentId);
        const problems = await this.problems(e, await this.pkg(e), teacher, car, start, end, ev.id);
        if (problems.length) throw new BusinessRuleException('slot-unavailable', "The lesson can't be moved there.", { problems });
        ev.move(start, end);
        await this.notifyStudent(ev.studentId, ev.schoolId, 'lesson.moved', [
          ['when', start],
          ['instructor', teacher.name],
        ]);
      } else {
        await this.clash(start, end, ev.instructorId, ev.vehicleId, ev.studentId, ev.id);
        // A re-sit can't be moved earlier than the waiting period after a fail allows.
        if ((ev.type === 'written' || ev.type === 'trial') && ev.enrolmentId != null) await this.enrolments.checkRetake(ev.enrolmentId, ev.type, start.atZone(this.zone.id).toLocalDate());
        ev.move(start, end);
        if (ev.type === 'trial' && ev.enrolmentId != null) await this.enrolments.trialBooked(ev.enrolmentId, start.atZone(this.zone.id).toLocalDate());
        if (ev.studentId != null) {
          await this.notifyStudent(ev.studentId, ev.schoolId, 'exam.booked', [
            ['when', start],
            ['exam', new Phrase('exam.' + ev.type)],
            ['note', ''],
            ['school', await this.schoolName(ev.schoolId)],
          ]);
        }
      }
      return ev.toView();
    });
  }

  private async cutoff(ev: CalendarEvent, now: Instant) {
    const cutoff = (await this.schools.settingsOf(ev.schoolId)).cancelCutoffHours;
    if (Duration.between(now, ev.startAt).toMinutes() <= cutoff * 60) {
      throw new BusinessRuleException('inside-cutoff', `Less than ${cutoff} hours to go: call the school to change this lesson.`, { cutoffHours: cutoff });
    }
  }

  /**
   * The office records a written test, trial or medical result on its calendar entry, from that day on;
   * the licence stage follows with the entry's date. A medical "not passed" only closes the entry.
   */
  async result(user: CurrentUser, eventId: string, passed: boolean, faults: string[] | null = null, note: string | null = null): Promise<EventView> {
    return this.tx(async () => {
      const ev = await this.event(eventId);
      if (this.access(user, ev) !== 'OFFICE') throw new ForbiddenException('The school office records results.');
      if (!['written', 'trial', 'medical'].includes(ev.type) || ev.enrolmentId == null) throw new BusinessRuleException('not-an-exam', 'Results are recorded on written tests, trials and medicals.');
      const what = ev.type === 'trial' ? 'trial' : ev.type === 'medical' ? 'medical' : 'test';
      if (ev.status !== 'scheduled') throw new BusinessRuleException('not-markable', `This ${what} was already ${ev.status}.`);
      const day = ev.startAt.atZone(this.zone.id).toLocalDate();
      if (day.isAfter(this.zone.dateOf(this.clock.instant()))) throw new BusinessRuleException('exam-not-yet', `This ${what} is on ${dayLabel(day)}. Record the result from that day.`, { on: day.toString() });
      if (ev.type === 'medical') {
        if (passed) await this.enrolments.recordMedical(ev.enrolmentId, day, user.userId);
      } else {
        await this.enrolments.recordResult(ev.enrolmentId, ev.type, passed, day, user.userId, faults, note);
      }
      ev.status = 'completed';
      return ev.toView();
    });
  }

  /* ------------------------------- cancel / attend ------------------------------- */

  async cancel(user: CurrentUser, eventId: string): Promise<EventView> {
    return this.tx(async () => {
      const ev = await this.event(eventId);
      const who = this.access(user, ev); // tenant check first: another school's event is simply not found
      const now = this.clock.instant();
      // Students cancel their lessons; the office cancels anything (theory classes, exams, medicals too).
      if (ev.status !== 'scheduled' || (who !== 'OFFICE' && ev.type !== 'lesson')) throw new BusinessRuleException('not-cancellable', 'Only upcoming lessons can be cancelled.');
      if (ev.endAt.isBefore(now)) throw new BusinessRuleException('lesson-in-past', 'This lesson has already happened.');
      if (who === 'STUDENT') await this.cutoff(ev, now);
      ev.cancel(now);
      if (who !== 'STUDENT' && ev.type === 'lesson') await this.notifyStudent(ev.studentId, ev.schoolId, 'lesson.cancelled', [['when', ev.startAt]]);
      return ev.toView();
    });
  }

  /** Office staff or the lesson's instructor mark it completed or no-show. */
  async attendance(user: CurrentUser, eventId: string, status: string): Promise<EventView> {
    return this.tx(async () => {
      if (status !== 'completed' && status !== 'no_show') throw new InvalidParameterException('status', 'status must be completed or no_show.');
      const ev = await this.event(eventId);
      if (this.access(user, ev) === 'STUDENT') throw new ForbiddenException("Students can't mark attendance.");
      if (ev.type !== 'lesson' || ev.status !== 'scheduled') throw new BusinessRuleException('not-markable', 'Attendance can only be recorded once, on a scheduled lesson.');
      ev.status = status;
      return ev.toView();
    });
  }

  /** Instructor finishes a lesson: present, today's skill ratings and a note for the student. */
  async complete(user: CurrentUser, eventId: string, skills: Map<string, number | null>, note: string | null): Promise<EventView> {
    return this.tx(async () => {
      const ev = await this.event(eventId);
      const g = user.requireInstructor();
      if (g.instructorId !== ev.instructorId) throw new NotFoundException('lesson', eventId);
      if (ev.type !== 'lesson') throw new BusinessRuleException('not-a-lesson', 'Only lessons have results.');
      if (ev.status === 'completed') return ev.toView(); // repeated sync from the car: already saved
      if (ev.status !== 'scheduled') throw new BusinessRuleException('not-markable', `This lesson was ${ev.status}.`);
      await this.enrolments.rateSkills(ev.enrolmentId!, skills);
      for (const [k, v] of skills) await this.db.update('INSERT INTO lesson_skill_rating (event_id, skill_key, score) VALUES (?::uuid, ?, ?)', [eventId, k, v]);
      if (note != null && !isBlank(note)) await this.db.update('INSERT INTO lesson_note (event_id, note, created_at) VALUES (?::uuid, ?, ?)', [eventId, strip(note), this.clock.instant()]);
      ev.status = 'completed';
      return ev.toView();
    });
  }

  private async onEnrolmentCancelled(e: EnrolmentCancelled) {
    await this.tx(async () => {
      const now = this.clock.instant();
      for (const ev of await this.events.byEnrolments([e.enrolmentId])) {
        if (ev.status === 'scheduled' && ev.startAt.isAfter(now)) ev.cancel(now);
      }
    });
  }

  /* ------------------------------------------------------------------ */

  private access(user: CurrentUser, ev: CalendarEvent): Access {
    if (user.grants.some((g) => ev.schoolId === g.schoolId && Roles.OFFICE.has(g.role))) return 'OFFICE';
    if (user.grants.some((g) => g.role === 'INSTRUCTOR' && g.instructorId != null && g.instructorId === ev.instructorId)) return 'INSTRUCTOR';
    const sid = user.studentId();
    if (sid != null && sid === ev.studentId) return 'STUDENT';
    throw new NotFoundException('event', ev.id);
  }

  private async event(id: string): Promise<CalendarEvent> {
    const e = await this.events.findById(id);
    if (!e) throw new NotFoundException('event', id);
    return e;
  }

  private async ownEnrolment(user: CurrentUser, enrolmentId: string): Promise<EnrolmentView> {
    const studentId = user.requireStudent();
    const e = await this.enrolments.byId(enrolmentId);
    if (!e || e.studentId !== studentId) throw new NotFoundException('enrolment', enrolmentId);
    return e;
  }

  private async enrolmentOfSchool(enrolmentId: string, schoolId: string): Promise<EnrolmentView> {
    const e = await this.enrolments.byId(enrolmentId);
    if (!e || e.schoolId !== schoolId) throw new NotFoundException('enrolment', enrolmentId);
    return e;
  }

  private async pkg(e: EnrolmentView): Promise<PackageView> {
    const p = await this.packages.byId(e.packageId);
    if (!p) throw new NotFoundException('package', e.packageId);
    return p;
  }

  private async instructor(id: string, schoolId: string): Promise<InstructorView> {
    const i = await this.instructors.byId(id);
    if (!i || i.schoolId !== schoolId) throw new NotFoundException('instructor', id);
    return i;
  }

  /** Same choice as the student app: an active vehicle of the class, the package's transmission first. */
  private async defaultVehicle(schoolId: string, pkg: PackageView): Promise<VehicleView | null> {
    const ofClass = (await this.fleet.ofSchool(schoolId)).filter((v) => v.cls === pkg.cls && v.status === 'active');
    return ofClass.find((v) => v.transmission === pkg.transmission) ?? ofClass[0] ?? null;
  }

  private async notifyStudent(studentId: string | null, schoolId: string, template: string, params: [string, unknown][]) {
    if (studentId == null) return;
    const s = await this.learners.byId(studentId);
    if (!s) return;
    const phone = PhoneNumbers.normalizeMobile(s.phone);
    if (phone === null) return;
    let m = Sms.to(phone, template).withLocale(s.language).school(schoolId).user(s.userId);
    for (const [k, v] of params) m = m.param(k, v);
    const inApp = IN_APP.get(template);
    if (inApp) m = m.notice({ audience: 'student', ownerId: studentId, ...inApp });
    await this.sms.sms(m);
  }
}

export function title(cls: VehicleClass): string {
  switch (cls) {
    case 'A':
      return 'Motorcycle lesson';
    case 'B1':
      return 'Three-wheeler lesson';
    case 'C':
      return 'Heavy vehicle lesson';
    case 'B':
      return 'Car lesson';
  }
}

