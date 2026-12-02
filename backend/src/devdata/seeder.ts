/**
 * Loads the demo catalogue once, into an empty database (drivehub.seed.enabled=true; local profile).
 * Day-relative values are computed from "today" in Asia/Colombo the same way the frontend seed does:
 * review dates, the pending school's application date, and the one vehicle whose insurance is about
 * to expire. To reload: start with --drivehub.seed.reset-on-start=true, or drop the database.
 * Same rows, ids and timestamps as the Java DemoSeeder.
 */
import { Controller, Get, Inject, Injectable, Logger } from '@nestjs/common';
import { ChronoUnit, Duration, Instant, LocalDate } from '@js-joda/core';
import { Db } from '../shared/persistence/db.js';
import { AppClock, BusinessZone } from '../shared/time/time.js';
import { uuid4 } from '../shared/persistence/uuid.js';
import { PhoneNumbers } from '../shared/domain/domain.js';
import { CONFIG } from '../shared/config/token.js';
import type { AppConfig } from '../shared/config/config.js';
import { PasswordEncoder } from '../shared/security/password.js';
import { WeeklyGrid } from '../instructors/api.js';
import { DemoIds, loadCatalogue, type Catalogue } from './catalogue.js';
import { DemoGenerator, type Generated } from './generator.js';

const RESET_TABLES = [
  'payment_allocation', 'payment', 'instalment', 'gateway_notification', 'lesson_note', 'lesson_skill_rating', 'event_focus', 'event_attendee',
  'calendar_event', 'stage_transition', 'enrolment_skill', 'review', 'enrolment', 'consent', 'data_request', 'guardian', 'membership',
  'refresh_token', 'otp_challenge', 'notification_pref', 'notification_outbox', 'notice', 'idempotency_key', 'student', 'staff_member',
  'instructor_leave', 'instructor_availability', 'instructor_class', 'instructor_language', 'instructor', 'vehicle_document', 'vehicle',
  'training_package', 'school_settings', 'school_photo', 'school_class', 'school_language', 'branch', 'school', 'sales_lead', 'user_account',
  'event_publication', 'event_publication_archive', 'audit_log',
];

/**
 * When each demo school went live, so the admin "Live schools" chart looks like the browser demo
 * (1, 2, 3, 4, 6, 7 over six months).
 */
const APPROVED_MONTHS_AGO = [5, 4, 3, 2, 1, 1, 0];

export const OWNER_PHONE = '+94771000001';
export const INSTRUCTOR_PHONE = '+94771000002';
export const FRONT_DESK_PHONE = '+94771000003';
export const ADMIN_EMAIL = 'admin@drivehub.lk';
export const ADMIN_PASSWORD = 'drivehub-admin';

function e164(display: string): string {
  const m = PhoneNumbers.normalizeMobile(display);
  if (m === null) throw new Error('Not a mobile number: ' + display);
  return m;
}

/**
 * Sign-in accounts for the demo story. Phones sign in with the local fixed code (246810); the admin
 * signs in with email and password. Local profile only.
 */
@Injectable()
export class DemoAccounts {
  constructor(
    private readonly db: Db,
    private readonly passwords: PasswordEncoder,
    private readonly clock: AppClock,
  ) {}

  /** The accounts as shown on the local login page. */
  async list() {
    const rows = await this.db.query<{ phone: string }>('SELECT phone FROM student WHERE id = ?::uuid', [DemoIds.of('stu-01')]);
    if (rows.length !== 1) throw new Error(`Incorrect result size: expected 1, actual ${rows.length}`);
    return [
      { role: 'student', name: 'Dilini Fernando', phone: rows[0].phone, email: null, password: null },
      { role: 'owner', name: 'Pradeep Rodrigo', phone: OWNER_PHONE, email: null, password: null },
      { role: 'instructor', name: 'Chandani Perera', phone: INSTRUCTOR_PHONE, email: null, password: null },
      { role: 'admin', name: 'Nadia (DriveHub)', phone: null, email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    ];
  }

  async seed(people: Generated) {
    const now = this.clock.instant();
    const school = DemoIds.of('sch-01');
    // Dilini (student): her account owns her learner profile.
    const dilini = people.students[0];
    const diliniUser = await this.user(e164(dilini.phone), null, null, dilini.name, now);
    await this.db.update('UPDATE student SET user_id = ?::uuid WHERE id = ?::uuid', [diliniUser, DemoIds.of(dilini.id)]);
    await this.membership(diliniUser, 'STUDENT', null, DemoIds.of(dilini.id), null, now);
    // Lanka Drive Academy staff (school settings page roster).
    const owner = await this.user(OWNER_PHONE, null, null, 'Pradeep Rodrigo', now);
    await this.membership(owner, 'SCHOOL_OWNER', school, null, null, now);
    await this.staff(school, owner, 'Pradeep Rodrigo', OWNER_PHONE, 'owner', now);
    const desk = await this.user(FRONT_DESK_PHONE, null, null, 'Nirosha Silva', now);
    await this.membership(desk, 'FRONT_DESK', school, null, null, now);
    await this.staff(school, desk, 'Nirosha Silva', FRONT_DESK_PHONE, 'front_desk', now);
    const chandani = await this.user(INSTRUCTOR_PHONE, null, null, 'Chandani Perera', now);
    const ins02 = DemoIds.of('ins-02');
    await this.db.update('UPDATE instructor SET user_id = ?::uuid, phone = ? WHERE id = ?::uuid', [chandani, INSTRUCTOR_PHONE, ins02]);
    await this.membership(chandani, 'INSTRUCTOR', school, null, ins02, now);
    await this.staff(school, chandani, 'Chandani Perera', INSTRUCTOR_PHONE, 'instructor', now);
    await this.staff(school, null, 'Sunil Wickramaratne', null, 'instructor', now);
    await this.staff(school, null, 'Kamal Dias', null, 'accountant', now);
    // The pending application's owner (no account until approved): told by SMS when it is decided.
    await this.staff(DemoIds.of('sch-08'), null, 'Hasitha Bandara', '+94771000008', 'owner', now);
    // Platform admin.
    const admin = await this.user(null, ADMIN_EMAIL, this.passwords.encode(ADMIN_PASSWORD), 'Nadia (DriveHub)', now);
    await this.membership(admin, 'PLATFORM_ADMIN', null, null, null, now);
  }

  private async user(phone: string | null, email: string | null, passwordHash: string | null, name: string, now: Instant): Promise<string> {
    const id = uuid4();
    await this.db.update(
      "INSERT INTO user_account (id, phone, email, password_hash, display_name, locale, status, created_at, updated_at) VALUES (?::uuid, ?, ?, ?, ?, 'en', 'active', ?, ?)",
      [id, phone, email, passwordHash, name, now, now],
    );
    return id;
  }

  private async membership(user: string, role: string, school: string | null, student: string | null, instructor: string | null, now: Instant) {
    await this.db.update('INSERT INTO membership (id, user_id, role, school_id, student_id, instructor_id, created_at) VALUES (?::uuid, ?::uuid, ?, ?::uuid, ?::uuid, ?::uuid, ?)', [uuid4(), user, role, school, student, instructor, now]);
  }

  private async staff(school: string, user: string | null, name: string, phone: string | null, role: string, now: Instant) {
    await this.db.update('INSERT INTO staff_member (id, school_id, user_id, display_name, phone, role, created_at, updated_at) VALUES (?::uuid, ?::uuid, ?::uuid, ?, ?, ?, ?, ?)', [uuid4(), school, user, name, phone, role, now, now]);
  }
}

@Injectable()
export class DemoSeeder {
  private readonly log = new Logger('DemoSeeder');

  constructor(
    private readonly db: Db,
    private readonly clock: AppClock,
    private readonly zone: BusinessZone,
    private readonly accounts: DemoAccounts,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  /** ApplicationRunner#run */
  async run() {
    if (this.config.seed.resetOnStart) await this.db.tx(() => this.reset());
    const c = loadCatalogue();
    if ((await this.count('school')) === 0) {
      await this.db.tx(() => this.seed(c));
      this.log.log(`Demo data: loaded ${c.schools.length} schools, ${c.branches.length} branches, ${c.instructors.length} instructors, ${c.vehicles.length} vehicles, ${c.packages.length} packages, ${c.reviews.length} reviews`);
    }
    if ((await this.count('student')) === 0) {
      const today = this.zone.dateOf(this.clock.instant());
      const people = new DemoGenerator(c, this.zone.id).generate(today);
      await this.db.tx(async () => {
        await this.seedPeople(people);
        await this.seedAvailability(c);
        await this.accounts.seed(people);
      });
      this.log.log(`Demo data: generated ${people.students.length} students, ${people.enrolments.length} enrolments, ${people.events.length} calendar events and ${people.payments.length} payments for ${today.toString()}`);
    }
  }

  private async count(table: string): Promise<number> {
    return Number((await this.db.query<{ n: string }>(`SELECT COUNT(*) AS n FROM ${table}`))[0].n);
  }

  /** Deletes all business data (keeps plans, licence rules and towns) so the next start re-seeds for today. */
  async reset() {
    // SET FOREIGN_KEY_CHECKS = 0 in MySQL; here the foreign keys are deferred to commit, and the
    // delete order leaves no dangling reference by then.
    for (const t of RESET_TABLES) await this.db.update(`DELETE FROM ${t}`);
    await this.db.update('DELETE FROM licence_rule WHERE school_id IS NOT NULL');
    this.log.log('Demo data: cleared (drivehub.seed.reset-on-start=true)');
  }

  async seed(c: Catalogue) {
    const now = this.clock.instant().truncatedTo(ChronoUnit.MICROS);
    const today = this.zone.dateOf(now);
    // Featured order = created_at order, so space rows a minute apart in file order.
    const base = now.minus(Duration.ofDays(365));
    for (let i = 0; i < c.schools.length; i++) {
      const s = c.schools[i];
      const id = DemoIds.of(s.id);
      const created = base.plus(Duration.ofMinutes(i));
      const pending = s.status === 'pending';
      const applied = pending ? this.startOf(today.minusDays(2)) : created;
      const approved = pending ? null : this.approvedAt(i, today, now);
      await this.db.update(
        `INSERT INTO school (id, slug, name, tagline, about, town, district, dmt_reg, verified, status, rating, review_count,
            pass_rate, years_active, female_instructors, phone, monogram, hue, plan_id, applied_at, approved_at, created_at, updated_at)
         VALUES (?::uuid, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT id FROM plan WHERE code = ?), ?, ?, ?, ?)`,
        [id, s.slug, s.name, s.tagline, s.about, s.town, s.district, s.dmtReg, s.verified, s.status, s.rating, s.reviewCount, s.passRate, s.yearsActive, s.femaleInstructors, s.phone, s.monogram, s.hue, s.plan, applied, approved, created, created],
      );
      await this.insertOrdered('school_language', 'school_id', 'locale', id, s.languages);
      await this.insertOrdered('school_class', 'school_id', 'cls', id, s.classes);
      for (let p = 0; p < s.photos.length; p++) await this.db.update('INSERT INTO school_photo (school_id, sort, photo_key) VALUES (?::uuid, ?, ?)', [id, p, s.photos[p]]);
      await this.db.update('INSERT INTO school_settings (school_id, created_at, updated_at) VALUES (?::uuid, ?, ?)', [id, created, created]);
    }
    for (let i = 0; i < c.branches.length; i++) {
      const b = c.branches[i];
      const created = base.plus(Duration.ofMinutes(i));
      await this.db.update('INSERT INTO branch (id, school_id, name, address, town, lat, lon, hours, created_at, updated_at) VALUES (?::uuid, ?::uuid, ?, ?, ?, ?, ?, ?, ?, ?)', [
        DemoIds.of(b.id), DemoIds.of(b.schoolId), b.name, b.address, b.town, b.lat, b.lon, b.hours, created, created,
      ]);
    }
    for (let i = 0; i < c.instructors.length; i++) {
      const x = c.instructors[i];
      const id = DemoIds.of(x.id);
      const created = base.plus(Duration.ofMinutes(i));
      await this.db.update(
        'INSERT INTO instructor (id, school_id, branch_id, name, gender, licence_no, licence_expiry, rating, years, created_at, updated_at) VALUES (?::uuid, ?::uuid, ?::uuid, ?, ?, ?, ?::date, ?, ?, ?, ?)',
        [id, DemoIds.of(x.schoolId), DemoIds.of(x.branchId), x.name, x.gender, x.licenceNo, x.licenceExpiry, x.rating, x.years, created, created],
      );
      await this.insertOrdered('instructor_language', 'instructor_id', 'locale', id, x.languages);
      await this.insertOrdered('instructor_class', 'instructor_id', 'cls', id, x.classes);
    }
    for (let i = 0; i < c.vehicles.length; i++) {
      const v = c.vehicles[i];
      const id = DemoIds.of(v.id);
      const created = base.plus(Duration.ofMinutes(i));
      await this.db.update('INSERT INTO vehicle (id, school_id, branch_id, reg, model, cls, transmission, status, created_at, updated_at) VALUES (?::uuid, ?::uuid, ?::uuid, ?, ?, ?, ?, ?, ?, ?)', [
        id, DemoIds.of(v.schoolId), DemoIds.of(v.branchId), v.reg, v.model, v.cls, v.transmission, v.status, created, created,
      ]);
      // Frontend seed: veh-03's insurance always expires 19 days from today (dashboard alert demo).
      const insurance = v.id === 'veh-03' ? today.plusDays(19) : LocalDate.parse(v.insuranceExpiry);
      await this.insertDocument(id, 'revenue', LocalDate.parse(v.revenueExpiry), now);
      await this.insertDocument(id, 'insurance', insurance, now);
      await this.insertDocument(id, 'emission', LocalDate.parse(v.emissionExpiry), now);
    }
    for (const p of c.packages) {
      const created = base.plus(Duration.ofMinutes(p.sort));
      await this.db.update(
        `INSERT INTO training_package (id, school_id, cls, name, transmission, lessons, theory_hours, duration_weeks, price,
            instalments, trial_vehicle, popular, visible, sort, created_at, updated_at)
         VALUES (?::uuid, ?::uuid, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?, ?)`,
        [DemoIds.of(p.id), DemoIds.of(p.schoolId), p.cls, p.name, p.transmission, p.lessons, p.theoryHours, p.durationWeeks, p.price, p.instalments, p.trialVehicle, p.popular === true, p.sort, created, created],
      );
    }
    // Imported reviews: from before the platform (no enrolment).
    for (const r of c.reviews) {
      const date = this.startOf(today.minusDays(r.daysAgo));
      await this.db.update(
        "INSERT INTO review (id, school_id, enrolment_id, source, author, town, rating, body, cls, status, created_at, updated_at) VALUES (?::uuid, ?::uuid, NULL, 'imported', ?, ?, ?, ?, ?, 'published', ?, ?)",
        [DemoIds.of(r.id), DemoIds.of(r.schoolId), r.author, r.town, r.rating, r.text, r.cls, date, date],
      );
    }
  }

  /** Students, enrolments, lessons and payments from DemoGenerator (day-relative, like the browser demo). */
  async seedPeople(g: Generated) {
    for (const s of g.students) {
      const created = this.clock.instant().truncatedTo(ChronoUnit.MICROS);
      await this.db.update('INSERT INTO student (id, name, nic_masked, dob, phone, email, language, gender, town, created_at, updated_at) VALUES (?::uuid, ?, ?, ?::date, ?, ?, ?, ?, ?, ?, ?)', [
        DemoIds.of(s.id), s.name, s.nic, s.dob, e164(s.phone), s.email, s.language, s.gender, s.town, created, created,
      ]);
      if (s.guardian != null) {
        await this.db.update('INSERT INTO guardian (student_id, name, phone, relation, created_at, updated_at) VALUES (?::uuid, ?, ?, ?, ?, ?)', [DemoIds.of(s.id), s.guardian.name, e164(s.guardian.phone), s.guardian.relation, created, created]);
      }
    }
    for (const e of g.enrolments) {
      const id = DemoIds.of(e.id);
      await this.db.update(
        `INSERT INTO enrolment (id, student_id, school_id, package_id, instructor_id, branch_id, instructor_preference, status, stage,
            channel, medical_date, written_date, written_result, written_attempts, permit_date, trial_date, trial_attempts,
            licensed_date, total, paid, lessons_total, created_at, updated_at)
         VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, ?::uuid, ?::uuid, 'any', ?, ?, 'desk', ?::date, ?::date, ?, ?, ?::date, ?::date, ?, ?::date, ?, ?, ?, ?, ?)`,
        [id, DemoIds.of(e.studentId), DemoIds.of(e.schoolId), DemoIds.of(e.packageId), DemoIds.of(e.instructorId), DemoIds.of(e.branchId), e.status, e.stage, e.medicalDate, e.writtenDate, e.writtenResult, e.writtenAttempts, e.permitDate, e.trialDate, e.trialAttempts, e.licensedDate, e.total, e.paid, e.lessonsTotal, e.createdAt, e.createdAt],
      );
      for (const [k, v] of e.skills) await this.db.update('INSERT INTO enrolment_skill (enrolment_id, skill_key, score) VALUES (?::uuid, ?, ?)', [id, k, v]);
      await this.db.update('INSERT INTO consent (id, student_id, school_id, granted_at) VALUES (?::uuid, ?::uuid, ?::uuid, ?)', [DemoIds.of('consent-' + e.id), DemoIds.of(e.studentId), DemoIds.of(e.schoolId), e.createdAt]);
    }
    const seededAt = this.clock.instant();
    const demo = (x: string | null) => (x == null ? null : DemoIds.of(x));
    for (const ev of g.events) {
      const id = DemoIds.of(ev.id);
      // Booked three days ahead, and never "in the future" (the reminder job skips lessons booked in the last hour).
      let booked = ev.start.minus(Duration.ofDays(3));
      if (booked.isAfter(seededAt)) booked = seededAt.minus(Duration.ofDays(1));
      await this.db.update(
        `INSERT INTO calendar_event (id, school_id, type, title, start_at, end_at, status, student_id, enrolment_id, instructor_id,
            vehicle_id, branch_id, pickup, capacity, note, created_at, updated_at)
         VALUES (?::uuid, ?::uuid, ?, ?, ?, ?, ?, ?::uuid, ?::uuid, ?::uuid, ?::uuid, ?::uuid, ?, ?, ?, ?, ?)`,
        [id, DemoIds.of(ev.schoolId), ev.type, ev.title, ev.start, ev.end, ev.status, demo(ev.studentId), demo(ev.enrolmentId), demo(ev.instructorId), demo(ev.vehicleId), demo(ev.branchId), ev.pickup, ev.capacity, ev.note, booked, booked],
      );
      if (ev.attendees != null) for (const a of new Set(ev.attendees)) await this.db.update('INSERT INTO event_attendee (event_id, student_id) VALUES (?::uuid, ?::uuid)', [id, DemoIds.of(a)]);
      if (ev.focus != null) for (let i = 0; i < ev.focus.length; i++) await this.db.update('INSERT INTO event_focus (event_id, skill_key, sort) VALUES (?::uuid, ?, ?)', [id, ev.focus[i], i]);
    }
    // Each demo payment row becomes an instalment; paid ones also get the payment that settled it.
    for (const p of g.payments) {
      const instalment = DemoIds.of('inst-' + p.id);
      const due = p.date.atZone(this.zone.id).toLocalDate();
      const paid = p.status === 'paid';
      await this.db.update('INSERT INTO instalment (id, enrolment_id, school_id, student_id, label, amount, due_date, status, created_at, updated_at) VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, ?, ?, ?::date, ?, ?, ?)', [
        instalment, DemoIds.of(p.enrolmentId), DemoIds.of(p.schoolId), DemoIds.of(p.studentId), p.label, p.amount, due, paid ? 'paid' : 'due', p.date, p.date,
      ]);
      if (paid) {
        const payment = DemoIds.of(p.id);
        await this.db.update(
          "INSERT INTO payment (id, enrolment_id, school_id, student_id, amount, method, status, ref, label, paid_at, created_at, updated_at) VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, ?, ?, 'paid', ?, ?, ?, ?, ?)",
          [payment, DemoIds.of(p.enrolmentId), DemoIds.of(p.schoolId), DemoIds.of(p.studentId), p.amount, p.method, p.ref, p.label, p.date, p.date, p.date],
        );
        await this.db.update('INSERT INTO payment_allocation (payment_id, instalment_id, amount) VALUES (?::uuid, ?::uuid, ?)', [payment, instalment, p.amount]);
      }
    }
  }

  /** Every demo instructor works Monday to Saturday, 6 am to 7 pm (all four day parts open). */
  async seedAvailability(c: Catalogue) {
    for (const i of c.instructors) {
      for (let day = 1; day <= 6; day++) {
        for (const slot of WeeklyGrid.SLOTS) {
          await this.db.update('INSERT INTO instructor_availability (id, instructor_id, weekday, start_time, end_time) VALUES (?::uuid, ?::uuid, ?, ?::time, ?::time)', [uuid4(), DemoIds.of(i.id), day, slot.start, slot.end]);
        }
      }
    }
  }

  private async insertOrdered(table: string, ownerColumn: string, valueColumn: string, owner: string, values: string[]) {
    for (let i = 0; i < values.length; i++) await this.db.update(`INSERT INTO ${table} (${ownerColumn}, ${valueColumn}, sort) VALUES (?::uuid, ?, ?)`, [owner, values[i], i]);
  }

  private async insertDocument(vehicle: string, type: string, expiry: LocalDate, now: Instant) {
    await this.db.update('INSERT INTO vehicle_document (vehicle_id, doc_type, expiry, updated_at) VALUES (?::uuid, ?, ?::date, ?)', [vehicle, type, expiry, now]);
  }

  private approvedAt(index: number, today: LocalDate, now: Instant): Instant {
    const monthsAgo = index < APPROVED_MONTHS_AGO.length ? APPROVED_MONTHS_AGO[index] : 6;
    const day = today.withDayOfMonth(1).minusMonths(monthsAgo).plusDays(2 + index);
    const t = this.startOf(day).plus(Duration.ofHours(10));
    return t.isAfter(now) ? this.startOf(today.withDayOfMonth(1)) : t;
  }

  private startOf(day: LocalDate): Instant {
    return day.atStartOfDay(this.zone.id).toInstant();
  }
}

/**
 * Local only (drivehub.auth.demo-accounts=true): the demo sign-in accounts, so the login page can
 * offer one-tap sign-in like the browser demo's role picker. Never enable elsewhere.
 */
@Controller()
export class DemoAccountsController {
  constructor(private readonly accounts: DemoAccounts) {}

  /** Local demo accounts (phones use the fixed code 246810) */
  @Get('auth/demo-accounts')
  async list() {
    return (await this.accounts.list()).map((a) => ({ ...a, phone: a.phone == null ? null : PhoneNumbers.display(a.phone) }));
  }
}
