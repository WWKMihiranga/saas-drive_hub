import { Injectable, type OnModuleInit } from '@nestjs/common';
import { LocalTime, type Instant, type LocalDate, type ZonedDateTime } from '@js-joda/core';
import { Db } from '../../shared/persistence/db.js';
import { dbValue } from '../../shared/persistence/entity.js';
import { AppClock, BusinessZone } from '../../shared/time/time.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { Events } from '../../shared/events.js';
import { BusinessRuleException, ConflictException, InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { collectionsLoaded, markCollectionsLoaded, placeholders } from '../../shared/persistence/collections.js';
import { PhoneNumbers, squash, strip, type VehicleClass } from '../../shared/domain/domain.js';
import type { CurrentUser, Role } from '../../shared/security/current-user.js';
import { SchoolAccessChanged } from '../../shared/security/school-access-changed.js';
import type { ScheduledJob } from '../../shared/jobs/jobs.js';
import { JobScheduler } from '../../shared/jobs/scheduler.js';
import { SchoolDirectory } from '../../tenancy/api.js';
import { Notifier, Sms } from '../../notifications/api.js';
import { alert, ownerPhones } from '../../notifications/owner-alerts.js';
import { InstructorDirectory, WeeklyGrid, type InstructorView, type LeaveView, type PublicInstructor } from '../api.js';
import { AvailabilityWindow, Instructor, Leave, type InstructorDetails, AvailabilityWindowSchema, InstructorSchema, LeaveSchema } from './entities.js';

const OWNER = new Set<Role>(['SCHOOL_OWNER']);
const LOCALES = new Set(['si', 'ta', 'en']);

/** InstructorRepository / AvailabilityRepository / LeaveRepository. */
@Injectable()
export class InstructorRepository {
  constructor(private readonly db: Db) {}

  async findById(id: string): Promise<Instructor | null> {
    const i = await this.db.repo(InstructorSchema).findUnique(id);
    if (i) await this.hydrate([i]);
    return i;
  }

  /** Active roster, oldest first. */
  async roster(schoolId: string): Promise<Instructor[]> {
    return this.hydrate(await this.db.repo(InstructorSchema).findMany({ where: { schoolId, active: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }));
  }

  async lockById(id: string): Promise<Instructor | null> {
    const rows = await this.db.query('SELECT id FROM instructor WHERE id = ?::uuid FOR UPDATE', [id]);
    return rows.length ? this.findById(id) : null;
  }

  async existsByLicenceNo(licenceNo: string, notId: string | null = null): Promise<boolean> {
    return (await this.db.repo(InstructorSchema).count({ where: notId ? { licenceNo, id: { not: notId } } : { licenceNo } })) > 0;
  }

  async existsActivePhone(schoolId: string, phone: string, notId: string | null = null): Promise<boolean> {
    return (await this.db.repo(InstructorSchema).count({ where: notId ? { schoolId, phone, active: true, id: { not: notId } } : { schoolId, phone, active: true } })) > 0;
  }

  async hydrate(list: Instructor[]): Promise<Instructor[]> {
    for (const i of list) this.db.track(i);
    const need = list.filter((i) => !collectionsLoaded(i));
    if (need.length === 0) return list;
    const ids = need.map((i) => i.id);
    const ph = placeholders(ids.length);
    const langs = await this.db.query<{ instructor_id: string; locale: string }>(`SELECT instructor_id, locale FROM instructor_language WHERE instructor_id IN (${ph}) ORDER BY instructor_id, sort`, ids);
    const classes = await this.db.query<{ instructor_id: string; cls: VehicleClass }>(`SELECT instructor_id, cls FROM instructor_class WHERE instructor_id IN (${ph}) ORDER BY instructor_id, sort`, ids);
    for (const i of need) {
      i.languages = langs.filter((r) => r.instructor_id === i.id).map((r) => r.locale);
      i.classes = classes.filter((r) => r.instructor_id === i.id).map((r) => r.cls);
      markCollectionsLoaded(i);
    }
    return list;
  }

  async windows(instructorId: string, weekday?: number): Promise<AvailabilityWindow[]> {
    return this.db.repo(AvailabilityWindowSchema).findMany({ where: weekday === undefined ? { instructorId } : { instructorId, weekday }, orderBy: weekday === undefined ? [{ weekday: 'asc' }, { startTime: 'asc' }] : [{ startTime: 'asc' }] });
  }

  async leaveOn(instructorId: string, date: LocalDate): Promise<Leave | null> {
    return this.db.repo(LeaveSchema).findFirst({ where: { instructorId, leaveDate: dbValue.date(date) } });
  }
}

@Injectable()
export class JpaInstructorDirectory extends InstructorDirectory {
  static readonly UNAVAILABLE = 'instructor_unavailable';
  static readonly ON_LEAVE = 'instructor_leave';

  constructor(
    private readonly db: Db,
    private readonly instructors: InstructorRepository,
    private readonly events: Events,
    private readonly audit: AuditTrail,
  ) {
    super();
  }

  private read<T>(fn: () => Promise<T>) {
    return this.db.tx(fn, { readOnly: true });
  }

  async publicProfilesOf(schoolId: string): Promise<PublicInstructor[]> {
    return this.read(async () => (await this.instructors.roster(schoolId)).map((i) => i.toPublic()));
  }

  async ofSchool(schoolId: string): Promise<InstructorView[]> {
    return this.read(async () => (await this.instructors.roster(schoolId)).map((i) => i.toView()));
  }

  async byId(instructorId: string): Promise<InstructorView | null> {
    return this.read(async () => (await this.instructors.findById(instructorId))?.toView() ?? null);
  }

  async assign(schoolId: string, cls: VehicleClass | null, preferFemale: boolean): Promise<InstructorView | null> {
    return this.read(async () => {
      const all = await this.instructors.roster(schoolId);
      const teaching = all.filter((i) => i.teaches(cls));
      if (preferFemale) {
        const female = teaching.find((i) => i.isFemale());
        if (female) return female.toView();
      }
      // Nobody teaches this class: no one is assigned (the enrolment is refused), rather than a
      // car-only instructor ending up with a motorcycle learner.
      return teaching[0]?.toView() ?? null;
    });
  }

  async leaveOf(schoolId: string, from: LocalDate): Promise<LeaveView[]> {
    return this.read(async () => (await this.db.repo(LeaveSchema).findMany({ where: { schoolId, leaveDate: { gte: dbValue.date(from) } }, orderBy: [{ leaveDate: 'asc' }, { id: 'asc' }] })).map((l) => l.toView()));
  }

  async lock(instructorId: string): Promise<void> {
    await this.db.tx(async () => {
      if (!(await this.instructors.lockById(instructorId))) throw new NotFoundException('instructor', instructorId);
    });
  }

  async unavailableReason(instructorId: string, start: ZonedDateTime, end: ZonedDateTime): Promise<string | null> {
    return this.read(async () => {
      const ins = await this.instructors.findById(instructorId);
      if (!ins || !ins.active) return JpaInstructorDirectory.UNAVAILABLE; // no longer on the roster
      const day = start.toLocalDate();
      const leaveDay = await this.instructors.leaveOn(instructorId, day);
      if (leaveDay && leaveDay.status === 'approved') return JpaInstructorDirectory.ON_LEAVE;
      if (!end.toLocalDate().equals(day) && !end.toLocalTime().equals(LocalTime.MIDNIGHT)) return JpaInstructorDirectory.UNAVAILABLE; // lessons don't run past midnight
      const windows = await this.instructors.windows(instructorId, day.dayOfWeek().value());
      return covered(windows, start.toLocalTime(), end.toLocalDate().equals(day) ? end.toLocalTime() : LocalTime.MAX) ? null : JpaInstructorDirectory.UNAVAILABLE;
    });
  }

  async deactivate(schoolId: string, instructorId: string): Promise<void> {
    await this.db.tx(async () => {
      const i = await this.instructors.findById(instructorId);
      if (!i || i.schoolId !== schoolId || !i.active) throw new NotFoundException('instructor', instructorId);
      i.deactivate();
      if (i.phone != null) await this.events.publish(SchoolAccessChanged.revoke(schoolId, 'INSTRUCTOR', i.phone));
      await this.audit.record('instructor.deactivate', 'instructor', instructorId, schoolId, { name: i.name });
    });
  }
}

/** True when one continuous run of (touching or overlapping) windows contains [from, to). */
export function covered(windows: { start: LocalTime; end: LocalTime }[], from: LocalTime, to: LocalTime): boolean {
  let runStart: LocalTime | null = null;
  let runEnd: LocalTime | null = null;
  for (const w of [...windows].sort((a, b) => a.start.compareTo(b.start))) {
    if (runEnd != null && !w.start.isAfter(runEnd)) {
      if (w.end.isAfter(runEnd)) runEnd = w.end;
    } else {
      if (runStart != null && !from.isBefore(runStart) && !to.isAfter(runEnd!)) return true;
      runStart = w.start;
      runEnd = w.end;
    }
  }
  return runStart != null && !from.isBefore(runStart) && !to.isAfter(runEnd!);
}

/**
 * Instructors page "Add instructor" / "Edit" (owner only). An instructor with a mobile number signs
 * in to the instructor app with the usual SMS code. New instructors work Monday to Saturday, 6 am
 * to 7 pm until they change their hours in the app.
 */
@Injectable()
export class InstructorAdminService {
  constructor(
    private readonly db: Db,
    private readonly instructors: InstructorRepository,
    private readonly schools: SchoolDirectory,
    private readonly events: Events,
    private readonly audit: AuditTrail,
    private readonly clock: AppClock,
    private readonly zone: BusinessZone,
  ) {}

  async create(user: CurrentUser, schoolId: string, input: InstructorDetails): Promise<InstructorView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const d = await this.checked(schoolId, input);
      if (await this.instructors.existsByLicenceNo(d.licenceNo!)) throw duplicateLicence(d.licenceNo!);
      if (d.phoneE164 != null && (await this.instructors.existsActivePhone(schoolId, d.phoneE164))) throw duplicatePhone(d.phoneE164);
      const i = this.db.persist(Instructor.create(schoolId, d));
      await this.db.flush();
      for (let day = 1; day <= 6; day++) {
        for (const slot of WeeklyGrid.SLOTS) this.db.persist(AvailabilityWindow.create(i.id, day, slot.start, slot.end));
      }
      if (d.phoneE164 != null) await this.events.publish(SchoolAccessChanged.grant(schoolId, 'INSTRUCTOR', d.phoneE164, d.name, i.id));
      await this.audit.record('instructor.create', 'instructor', i.id, schoolId, { name: d.name });
      return i.toView();
    });
  }

  /** A new licence expiry after renewal, classes, languages, branch, phone. A phone change moves the sign-in to the new number. */
  async update(user: CurrentUser, schoolId: string, instructorId: string, input: InstructorDetails): Promise<InstructorView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const i = await this.instructors.findById(instructorId);
      if (!i || i.schoolId !== schoolId || !i.active) throw new NotFoundException('instructor', instructorId);
      const d = await this.checked(schoolId, input);
      if (await this.instructors.existsByLicenceNo(d.licenceNo!, instructorId)) throw duplicateLicence(d.licenceNo!);
      if (d.phoneE164 != null && (await this.instructors.existsActivePhone(schoolId, d.phoneE164, instructorId))) throw duplicatePhone(d.phoneE164);
      const before = i.phone;
      i.update(d);
      if (before != null && before !== d.phoneE164) await this.events.publish(SchoolAccessChanged.revoke(schoolId, 'INSTRUCTOR', before));
      if (d.phoneE164 != null) await this.events.publish(SchoolAccessChanged.grant(schoolId, 'INSTRUCTOR', d.phoneE164, d.name, instructorId));
      await this.audit.record('instructor.update', 'instructor', instructorId, schoolId, { name: d.name });
      return i.toView();
    });
  }

  private async checked(schoolId: string, d: InstructorDetails): Promise<InstructorDetails> {
    const name = d.name == null ? '' : squash(d.name);
    if (name === '' || name.length > 120) throw new InvalidParameterException('name', 'Enter their name (up to 120 characters).');
    if (!['female', 'male'].includes(String(d.gender))) throw new InvalidParameterException('gender', 'Choose female or male. Learners can ask for a female instructor.');
    let phone: string | null = null;
    if (d.phoneE164 != null && strip(d.phoneE164) !== '') {
      phone = PhoneNumbers.normalizeMobile(d.phoneE164);
      if (phone === null) throw new InvalidParameterException('phone', 'Enter their mobile number, for example 077 123 4567.');
    }
    if (d.branchId == null || !(await this.schools.branchesOf([schoolId])).some((b) => b.id === d.branchId)) throw new InvalidParameterException('branchId', 'Choose one of your branches.');
    const licence = d.licenceNo == null ? '' : strip(d.licenceNo).replace(/[ \t\n\x0B\f\r]+/g, '').toUpperCase();
    if (!/^[A-Z0-9/-]{3,30}$/.test(licence)) throw new InvalidParameterException('licenceNo', 'Enter their DMT instructor licence number, for example DI-WP-1182.');
    const today = this.zone.dateOf(this.clock.instant());
    if (d.licenceExpiry == null || d.licenceExpiry.isBefore(today.minusYears(5)) || d.licenceExpiry.isAfter(today.plusYears(15))) throw new InvalidParameterException('licenceExpiry', 'Enter the licence expiry date.');
    if (d.years < 0 || d.years > 60) throw new InvalidParameterException('years', 'Enter 0 to 60 years of experience.');
    const languages = d.languages == null ? [] : [...new Set(d.languages)];
    if (languages.length === 0 || !languages.every((l) => l != null && LOCALES.has(l))) throw new InvalidParameterException('languages', 'Choose at least one language they teach in.');
    const classes = d.classes == null ? [] : [...new Set(d.classes)];
    if (classes.length === 0 || classes.includes(null)) throw new InvalidParameterException('classes', 'Choose at least one vehicle class they teach.');
    return { branchId: d.branchId, name, gender: d.gender, phoneE164: phone, licenceNo: licence, licenceExpiry: d.licenceExpiry, years: d.years, languages, classes };
  }
}

function duplicateLicence(licence: string) {
  return new ConflictException('duplicate-licence', `An instructor with licence ${licence} is already registered.`);
}

function duplicatePhone(phone: string) {
  return new ConflictException('duplicate-instructor', `${PhoneNumbers.display(phone)} is already one of your instructors.`);
}

/** The instructor app's Availability page: weekly hours and leave requests. */
@Injectable()
export class InstructorSelfService {
  constructor(
    private readonly db: Db,
    private readonly instructors: InstructorRepository,
    private readonly zone: BusinessZone,
    private readonly clock: AppClock,
  ) {}

  async grid(user: CurrentUser): Promise<boolean[][]> {
    return this.db.tx(
      async () => {
        const id = user.requireInstructor().instructorId!;
        const windows = await this.instructors.windows(id);
        const open: boolean[][] = [];
        for (let d = 0; d < WeeklyGrid.DAYS; d++) {
          const weekday = d + 1;
          const ofDay = windows.filter((w) => w.weekday === weekday);
          open.push(WeeklyGrid.SLOTS.map((slot) => covered(ofDay, slot.start, slot.end)));
        }
        return open;
      },
      { readOnly: true },
    );
  }

  /** Replaces Monday-Saturday hours with the open cells of the grid. */
  async saveGrid(user: CurrentUser, open: (boolean[] | null)[] | null): Promise<boolean[][]> {
    return this.db.tx(async () => {
      const id = user.requireInstructor().instructorId!;
      if (open == null || open.length !== WeeklyGrid.DAYS) throw new InvalidParameterException('open', 'Send 6 days (Monday to Saturday).');
      await this.db.update('DELETE FROM instructor_availability WHERE instructor_id = ?::uuid AND weekday BETWEEN 1 AND 6', [id]);
      for (let d = 0; d < WeeklyGrid.DAYS; d++) {
        const row = open[d];
        if (row == null || row.length !== WeeklyGrid.SLOTS.length) throw new InvalidParameterException('open', `Each day needs ${WeeklyGrid.SLOTS.length} day parts.`);
        for (let s = 0; s < row.length; s++) {
          if (row[s]) {
            const slot = WeeklyGrid.SLOTS[s];
            this.db.persist(AvailabilityWindow.create(id, d + 1, slot.start, slot.end));
          }
        }
      }
      await this.db.flush();
      return this.grid(user);
    });
  }

  async requestLeave(user: CurrentUser, date: LocalDate, reason: string | null): Promise<string> {
    return this.db.tx(async () => {
      const grant = user.requireInstructor();
      if (date.isBefore(this.zone.dateOf(this.clock.instant()))) throw new BusinessRuleException('leave-in-past', 'Pick today or a later day.');
      if (await this.instructors.leaveOn(grant.instructorId!, date)) throw new ConflictException('leave-exists', "You've already asked for that day.");
      if (!(await this.instructors.findById(grant.instructorId!))) throw new NotFoundException('instructor', grant.instructorId);
      return this.db.persist(Leave.create(grant.instructorId!, grant.schoolId!, date, reason)).id;
    });
  }
}

/**
 * Driving instructor licence expiry: SMS to the school's owners at 30, 14 and 3 days before, and
 * once when it has expired (lessons with that instructor can't be booked then).
 */
@Injectable()
export class InstructorLicenceAlerts implements ScheduledJob, OnModuleInit {
  static readonly STEPS = [30, 14, 3];

  constructor(
    private readonly instructors: InstructorDirectory,
    private readonly schools: SchoolDirectory,
    private readonly notifier: Notifier,
    private readonly scheduler: JobScheduler,
    private readonly zone: BusinessZone,
  ) {}

  onModuleInit() {
    this.scheduler.register(this, '0 30 7-20 * * *');
  }

  name(): string {
    return 'instructor-licence-alerts';
  }

  async run(now: Instant): Promise<number> {
    const today = this.zone.dateOf(now);
    let queued = 0;
    for (const school of await this.schools.activeSchools()) {
      const owners = await ownerPhones(this.schools, school.id);
      // No owner mobile: no SMS, but the alert still reaches the school's in-app notifications.
      for (const i of await this.instructors.ofSchool(school.id)) {
        if (i.licenceExpiry != null) {
          queued += await alert(this.notifier, owners, school, 'alert.instructor-licence', i.licenceExpiry, today, 'licence:' + i.id, InstructorLicenceAlerts.STEPS, (m) => m.param('instructor', i.name));
        }
      }
    }
    return queued;
  }
}
