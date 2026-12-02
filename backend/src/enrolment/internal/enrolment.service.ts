import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Period, type LocalDate } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { Db } from '../../shared/persistence/db.js';
import { AppClock, BusinessZone } from '../../shared/time/time.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { Events } from '../../shared/events.js';
import { BusinessRuleException, ConflictException, InvalidParameterException, NotFoundException, UnauthorizedException } from '../../shared/error/errors.js';
import { dayLabel, isBlank, javaRound, JS, Money, PhoneNumbers, strip, type VehicleClass } from '../../shared/domain/domain.js';
import { isHeavy, PRIOR_LICENCE_CATEGORIES } from '../../shared/domain/licence.js';
import { Roles, type CurrentUser } from '../../shared/security/current-user.js';
import { uuid4 } from '../../shared/persistence/uuid.js';
import { writeJson } from '../../shared/json.js';
import { collectionsLoaded, markCollectionsLoaded, placeholders } from '../../shared/persistence/collections.js';
import { SchoolDirectory, type SchoolView } from '../../tenancy/api.js';
import { PackageDirectory, type PackageView } from '../../catalogue/api.js';
import { InstructorDirectory } from '../../instructors/api.js';
import { Learners, type GuardianRecord } from '../../learners/api.js';
import { Memberships } from '../../identity/api.js';
import { Billing, PaymentReceived, PaymentRefunded, type PaymentStart } from '../../billing/api.js';
import { LicenceRules } from '../../platform/api.js';
import { Notifier, Phrase, Sms } from '../../notifications/api.js';
import { EnrolmentCancelled, Enrolments, SKILL_KEYS, type AttemptView, type EnrolmentView, type ExamHistory } from '../api.js';
import { LocalDate as JodaDate } from '@js-joda/core';
import type { Prisma } from '../../generated/prisma/client.js';
import { Enrolment, EnrolmentSchema } from './enrolment.entity.js';

export const STAGES = ['medical', 'written', 'permit', 'training', 'trial', 'licensed'];
const NIC = /^(\d{9}[vVxX]|\d{12})$/;
/** Vehicle classes as learners say them, for messages. */
const CLASS_NAME: Record<string, string> = { B: 'car', A: 'motorcycle', B1: 'three-wheeler', C: 'heavy vehicle' };
/** Below this many trial results the school's own (imported) pass rate is kept. */
const PASS_RATE_MIN_RESULTS = 10;

/** Stages a learner can register at (stage-wise registration). Earlier stages were done before enrolling. */
export const START_STAGES = ['medical', 'written', 'training', 'trial'];

/** Where the learner is in the licence process when they register. All optional: default `medical`. */
export interface StartPoint {
  startStage: string | null;
  medicalDate: LocalDate | null;
  permitDate: LocalDate | null;
}

/** A checked later start. */
interface LaterStart {
  stage: 'written' | 'training' | 'trial';
  medicalDate: LocalDate;
  permitDate: LocalDate | null;
}

/** Heavy vehicle courses: the applicant's light licence (from the back of their licence card). */
export interface PriorLicence {
  priorCategory: string | null;
  priorLicenceDate: LocalDate | null;
}

export interface OnlineEnrolment extends StartPoint, PriorLicence {
  schoolSlug: string;
  packageId: string;
  name: string | null;
  nic: string | null;
  dob: LocalDate | null;
  language: string | null;
  instructorPreference: string | null;
  town: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  consent: boolean;
}

export interface WalkIn extends StartPoint, PriorLicence {
  name: string;
  phone: string;
  nic: string | null;
  dob: LocalDate | null;
  packageId: string;
  deposit: Decimal | null;
  method: string | null;
}

export interface Started {
  enrolmentId: string;
  studentId: string;
  deposit: number | null;
  payment: PaymentStart | null;
}

@Injectable()
export class EnrolmentService extends Enrolments implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly schools: SchoolDirectory,
    private readonly packages: PackageDirectory,
    private readonly instructors: InstructorDirectory,
    private readonly learners: Learners,
    private readonly memberships: Memberships,
    private readonly billing: Billing,
    private readonly rules: LicenceRules,
    private readonly sms: Notifier,
    private readonly events: Events,
    private readonly audit: AuditTrail,
    private readonly zone: BusinessZone,
    private readonly clock: AppClock,
  ) {
    super();
  }

  onModuleInit() {
    this.events.on(PaymentReceived, (p) => this.onPaymentReceived(p));
    this.events.on(PaymentRefunded, (p) => this.onPaymentRefunded(p));
  }

  private tx<T>(fn: () => Promise<T>) {
    return this.db.tx(fn);
  }

  private find(id: string): Promise<Enrolment | null> {
    return this.db.repo(EnrolmentSchema).findUnique(id).then((e) => (e ? this.hydrate([e]).then(() => e) : null));
  }

  /** Loads the skills element collection. */
  private async hydrate(list: Enrolment[]): Promise<Enrolment[]> {
    for (const e of list) this.db.track(e);
    const need = list.filter((e) => !collectionsLoaded(e));
    if (need.length === 0) return list;
    const ids = need.map((e) => e.id);
    const rows = await this.db.query<{ enrolment_id: string; skill_key: string; score: number }>(`SELECT enrolment_id, skill_key, score FROM enrolment_skill WHERE enrolment_id IN (${placeholders(ids.length)})`, ids);
    for (const e of need) {
      e.skills = new Map(rows.filter((r) => r.enrolment_id === e.id).map((r) => [r.skill_key, r.score]));
      markCollectionsLoaded(e);
    }
    return list;
  }

  /* --------------------------- online (marketplace) --------------------------- */

  /**
   * The signed-in learner (they verified their phone in the previous step) enrols. The enrolment is
   * `pending` until the deposit is paid.
   */
  async enrolOnline(user: CurrentUser, r: OnlineEnrolment): Promise<Started> {
    return this.tx(async () => {
      const phone = await this.memberships.phoneOf(user.userId);
      if (phone == null) throw new UnauthorizedException('phone-not-verified', 'Verify your mobile number first.');
      const school = await this.schools.activeBySlug(r.schoolSlug);
      if (!school) throw new NotFoundException('school', r.schoolSlug);
      const pkg = await this.packageOf(school.id, r.packageId, true);
      const today = this.today();
      // Same checks as the enrolment form, so the API can't be used to skip them.
      if (r.name == null || strip(r.name).split(new RegExp(`${JS}+`)).length < 2) throw new InvalidParameterException('name', 'Enter your full name as on your NIC.');
      if (r.nic == null || !NIC.test(r.nic.replace(/[ \t\n\x0B\f\r]/g, ''))) throw new InvalidParameterException('nic', 'Use 9 digits + V/X, or the new 12-digit NIC.');
      if (r.dob == null) throw new InvalidParameterException('dob', 'Enter your date of birth.');
      const age = Period.between(r.dob, today).years();
      if (age < (await this.rules.intValue(LicenceRules.MIN_AGE_WRITTEN, school.id, pkg.cls, today))) throw new BusinessRuleException('too-young', 'You must be 17 or older to register for the written test.');
      let guardian: GuardianRecord | null = null;
      if (age < 18) {
        const gPhone = PhoneNumbers.normalizeMobile(r.guardianPhone);
        if (r.guardianName == null || isBlank(r.guardianName) || gPhone == null) throw new InvalidParameterException('guardianName', 'A parent or guardian is required for students under 18.');
        guardian = { name: strip(r.guardianName), phone: gPhone, relation: 'Guardian' };
      }
      if (!r.consent) throw new InvalidParameterException('consent', 'Please agree so the school can see your details.');
      const language = r.language != null && ['en', 'si', 'ta'].includes(r.language) ? r.language : 'si';
      const preference = r.instructorPreference === 'female' ? 'female' : 'any';
      const start = await this.startPoint(r, r.dob, school.id, pkg, today);
      const prior = await this.priorLicence(r, r.dob, school.id, pkg, today);
      const studentId = await this.learners.findOrCreate({
        name: strip(r.name),
        nic: r.nic,
        dob: r.dob,
        phone,
        email: null,
        language,
        gender: null,
        town: r.town == null || isBlank(r.town) ? school.town : strip(r.town),
        guardian,
        userId: user.userId,
      });
      await this.oneOpenCourse(studentId, school, pkg, 'online', user.userId);
      await this.checkIntake(school.id, pkg);
      const e = await this.create(studentId, school, pkg, preference, 'pending', 'online', today);
      if (start) await this.joinAt(e, start, 'online', user.userId);
      if (prior) e.recordPriorLicence(prior.category, prior.date);
      await this.learners.grantConsent(studentId, school.id);
      const settings = await this.schools.settingsOf(school.id);
      const deposit = depositOf(pkg.price, settings.depositPercent, settings.depositRoundTo);
      await this.billing.openAccount(e.id, school.id, studentId, [
        { label: 'Deposit', amount: deposit, dueDate: today },
        { label: 'Balance', amount: pkg.price.minus(deposit), dueDate: today.plusDays(30) },
      ]);
      let payment: PaymentStart | null = null;
      if (deposit.gt(0)) payment = await this.billing.startOnlinePayment(e.id, school.id, studentId, deposit, 'Deposit');
      else e.addPaid(new Decimal(0)); // nothing to pay up front: active straight away
      return { enrolmentId: e.id, studentId, deposit: Money.forJson(deposit), payment };
    });
  }

  /* ------------------------------ walk-in (desk) ------------------------------ */

  async enrolWalkIn(user: CurrentUser, schoolId: string, r: WalkIn): Promise<Started> {
    return this.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const school = await this.schools.byId(schoolId);
      if (!school) throw new NotFoundException('school', schoolId);
      if (r.name == null || strip(r.name).length <= 3) throw new InvalidParameterException('name', "Enter the student's full name.");
      const phone = PhoneNumbers.normalizeMobile(r.phone);
      if (phone === null) throw new InvalidParameterException('phone', 'Enter a Sri Lankan mobile number, e.g. 077 123 4567.');
      if (r.nic != null && !isBlank(r.nic) && !NIC.test(r.nic.replace(/[ \t\n\x0B\f\r]/g, ''))) throw new InvalidParameterException('nic', 'Use 9 digits + V/X, or the new 12-digit NIC.');
      const pkg = await this.packageOf(schoolId, r.packageId, false);
      const deposit = r.deposit ?? new Decimal(0);
      if (deposit.lt(0) || deposit.gt(pkg.price)) throw new InvalidParameterException('deposit', 'The deposit must be between 0 and the package price.');
      const today = this.today();
      const start = await this.startPoint(r, r.dob, schoolId, pkg, today);
      const prior = await this.priorLicence(r, r.dob, schoolId, pkg, today);
      const userId = await this.memberships.userIdForPhone(phone);
      const studentId = await this.learners.findOrCreate({ name: strip(r.name), nic: r.nic, dob: r.dob, phone, email: null, language: 'si', gender: null, town: school.town, guardian: null, userId });
      await this.oneOpenCourse(studentId, school, pkg, 'desk', user.userId);
      await this.checkIntake(schoolId, pkg);
      const e = await this.create(studentId, school, pkg, 'any', 'active', 'desk', today);
      if (start) await this.joinAt(e, start, 'desk', user.userId);
      if (prior) e.recordPriorLicence(prior.category, prior.date);
      await this.learners.grantConsent(studentId, schoolId);
      await this.billing.openAccount(e.id, schoolId, studentId, [
        { label: 'Deposit', amount: deposit, dueDate: today },
        { label: 'Balance', amount: pkg.price.minus(deposit), dueDate: today.plusDays(30) },
      ]);
      if (deposit.gt(0)) await this.billing.recordDeskPayment(e.id, schoolId, studentId, deposit, r.method ?? 'cash', 'Deposit', user.userId);
      await this.sms.sms(Sms.to(phone, 'enrolment.invite').withLocale('si').param('school', school.name).school(schoolId));
      return { enrolmentId: e.id, studentId, deposit: Money.forJson(deposit), payment: null };
    });
  }

  /* ------------------------------- licence journey ------------------------------- */

  /**
   * Student file "Record medical", "Start training", "Move to trial". Each step is recorded on the day
   * it really happened: the medical with its date (`on`, default today), the trial stage only once the
   * student may sit it. A written test or trial pass comes with its result (recordResult), so the
   * permit and licence dates are the exam days.
   */
  async advanceStage(user: CurrentUser, schoolId: string, enrolmentId: string, to: string, on: LocalDate | null = null): Promise<EnrolmentView> {
    return this.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const e = await this.find(enrolmentId);
      if (!e || e.schoolId !== schoolId) throw new NotFoundException('enrolment', enrolmentId);
      if (to === 'permit') throw new BusinessRuleException('record-exam-result', 'Record the written test result instead: a pass issues the permit on the exam day.');
      if (to === 'licensed') throw new BusinessRuleException('record-exam-result', 'Record the trial result instead: a pass records the licence on the trial day.');
      const at = STAGES.indexOf(e.stage);
      if (at < 0 || at === STAGES.length - 1 || STAGES[at + 1] !== to) {
        throw new BusinessRuleException('stage-out-of-order', `A student moves one stage at a time (${e.stage} to ${at + 1 < STAGES.length ? STAGES[at + 1] : 'done'}).`);
      }
      const today = this.today();
      const day = on ?? today;
      if (to === 'written') await this.checkMedicalDate(e, day, today);
      if (to === 'trial') {
        const from = await this.earliestTrial(e, today);
        if (from != null && from.isAfter(today)) throw new BusinessRuleException('trial-not-yet', `The student can sit the trial from ${dayLabel(from)}.`, { from: from.toString() });
      }
      const from = e.stage;
      const patch = e.advance(to, to === 'written' ? day : today);
      await this.transition(enrolmentId, from, to, patch, user.userId);
      return e.toView();
    });
  }

  async recordMedical(enrolmentId: string, on: LocalDate, byUser: string | null): Promise<EnrolmentView> {
    return this.tx(async () => {
      const e = await this.find(enrolmentId);
      if (!e) throw new NotFoundException('enrolment', enrolmentId);
      if (e.stage !== 'medical') throw new BusinessRuleException('stage-out-of-order', `This student isn't at the medical stage (they are at ${e.stage}).`);
      await this.checkMedicalDate(e, on, this.today());
      const patch = e.advance('written', on);
      await this.transition(enrolmentId, 'medical', 'written', patch, byUser);
      return e.toView();
    });
  }

  /** A medical date: not in the future, and still valid today. */
  private async checkMedicalDate(e: Enrolment, on: LocalDate, today: LocalDate) {
    if (on.isAfter(today)) throw new InvalidParameterException('on', "The medical date can't be in the future.");
    const valid = await this.rules.intValue(LicenceRules.MEDICAL_VALID_MONTHS, e.schoolId, await this.classOf(e), today);
    if (on.plusMonths(valid).isBefore(today)) throw new InvalidParameterException('on', `A medical is valid for ${valid} months, so that one has expired. Book a new medical.`);
  }

  /** The first day the student may sit the DMT trial: the wait after the permit, and the minimum age. Null before a permit. */
  private async earliestTrial(e: Enrolment, today: LocalDate): Promise<LocalDate | null> {
    if (e.permitDate == null) return null;
    const pkg = await this.packages.byId(e.packageId);
    const cls = pkg?.cls ?? null;
    let from = e.permitDate.plusMonths(await this.rules.intValue(LicenceRules.MIN_WAIT_AFTER_PERMIT_MONTHS, e.schoolId, cls, today));
    const dob = (await this.learners.byId(e.studentId))?.dob ?? null;
    if (dob != null) {
      // Heavy vehicles: the licence age is higher (21).
      const ofAge = dob.plusYears(await this.rules.intValue(pkg && isHeavy(pkg) ? LicenceRules.MIN_AGE_HEAVY : LicenceRules.MIN_AGE_TRIAL, e.schoolId, cls, today));
      if (ofAge.isAfter(from)) from = ofAge;
    }
    return from;
  }

  private async classOf(e: Enrolment): Promise<VehicleClass | null> {
    return (await this.packages.byId(e.packageId))?.cls ?? null;
  }

  private async transition(enrolmentId: string, from: string, to: string, patch: Map<string, unknown>, byUser: string | null) {
    await this.db.update(
      'INSERT INTO stage_transition (id, enrolment_id, from_stage, to_stage, payload, by_user_id, transitioned_at) VALUES (?::uuid, ?::uuid, ?, ?, ?::jsonb, ?::uuid, ?)',
      [uuid4(), enrolmentId, from, to, writeJson(patch), byUser, this.clock.instant()],
    );
  }

  /* ------------------------------- changes by the office ------------------------------- */

  /** Student file "Change instructor": the instructor new lessons are booked with. */
  async changeInstructor(user: CurrentUser, schoolId: string, enrolmentId: string, instructorId: string | null): Promise<EnrolmentView> {
    return this.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const e = await this.open(schoolId, enrolmentId);
      const found = instructorId == null ? null : await this.instructors.byId(instructorId);
      const ins = found && found.schoolId === schoolId && found.active ? found : null;
      if (ins == null) throw new InvalidParameterException('instructorId', 'Choose one of your instructors.');
      const pkg = await this.packages.byId(e.packageId);
      if (!pkg) throw new NotFoundException('package', e.packageId);
      if (!ins.classes.includes(pkg.cls)) throw new BusinessRuleException('instructor-class', `${ins.name} doesn't teach this class.`);
      e.assignInstructor(ins.id, ins.branchId);
      await this.audit.record('enrolment.instructor', 'enrolment', enrolmentId, schoolId, { instructor: ins.name });
      return e.toView();
    });
  }

  /**
   * Student file "Change package": the new package's price is the new total and its lessons the new
   * allowance. What was paid stays paid; the rest is one balance due in 30 days.
   */
  async changePackage(user: CurrentUser, schoolId: string, enrolmentId: string, packageId: string | null): Promise<EnrolmentView> {
    return this.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const e = await this.open(schoolId, enrolmentId);
      const found = packageId == null ? null : await this.packages.byId(packageId);
      const pkg = found && found.schoolId === schoolId ? found : null;
      if (pkg == null) throw new InvalidParameterException('packageId', 'Choose one of your packages.');
      if (pkg.id === e.packageId) return e.toView();
      if (pkg.price.lt(e.paid)) throw new BusinessRuleException('package-below-paid', 'The student has already paid more than this package costs. Refund the difference first.');
      const current = await this.instructors.byId(e.instructorId);
      const teaches = current != null && current.active && current.classes.includes(pkg.cls);
      if (!teaches) {
        const next = await this.instructors.assign(schoolId, pkg.cls, e.instructorPreference === 'female');
        if (next == null || !next.classes.includes(pkg.cls)) throw new BusinessRuleException('no-instructor', 'None of your instructors teaches this class yet.');
        e.assignInstructor(next.id, next.branchId);
      }
      e.changePackage(pkg.id, pkg.price, pkg.lessons);
      await this.billing.rebalance(enrolmentId, schoolId, e.studentId, pkg.price.minus(e.paid), this.today().plusDays(30));
      await this.audit.record('enrolment.package', 'enrolment', enrolmentId, schoolId, { package: pkg.name, total: pkg.price });
      return e.toView();
    });
  }

  /** Student file "Cancel enrolment": nothing more is owed and upcoming lessons and appointments are cancelled. */
  async cancel(user: CurrentUser, schoolId: string, enrolmentId: string, reason: string | null): Promise<EnrolmentView> {
    return this.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const e = await this.open(schoolId, enrolmentId);
      const why = reason == null ? '' : strip(reason);
      if (why === '' || why.length > 200) throw new InvalidParameterException('reason', 'Say why (up to 200 characters), for example “Moved abroad”.');
      e.cancel(why);
      await this.billing.rebalance(enrolmentId, schoolId, e.studentId, new Decimal(0), this.today());
      await this.events.publish(new EnrolmentCancelled(enrolmentId, schoolId, e.studentId));
      await this.audit.record('enrolment.cancel', 'enrolment', enrolmentId, schoolId, { reason: why });
      return e.toView();
    });
  }

  private async open(schoolId: string, enrolmentId: string): Promise<Enrolment> {
    const e = await this.find(enrolmentId);
    if (!e || e.schoolId !== schoolId) throw new NotFoundException('enrolment', enrolmentId);
    if (!['active', 'pending'].includes(e.status)) throw new ConflictException('enrolment-closed', `This enrolment is ${e.status}.`);
    return e;
  }

  async recordResult(enrolmentId: string, test: string | null, passed: boolean, on: LocalDate, byUser: string | null, faults: string[] | null = null, note: string | null = null): Promise<EnrolmentView> {
    return this.tx(async () => {
      const e = await this.find(enrolmentId);
      if (!e) throw new NotFoundException('enrolment', enrolmentId);
      let need: string;
      switch (String(test)) {
        case 'written':
          need = 'written';
          break;
        case 'trial':
          need = 'trial';
          break;
        default:
          throw new InvalidParameterException('test', 'test must be written or trial.');
      }
      if (need !== e.stage) throw new BusinessRuleException('stage-out-of-order', `This student isn't at the ${need} stage (they are at ${e.stage}).`);
      // A result is recorded on or after the exam day, and the exam can't come before what it needs.
      if (on.isAfter(this.today())) throw new BusinessRuleException('exam-not-yet', `The ${need === 'written' ? 'written test' : 'trial'} is on ${dayLabel(on)}. Record the result from that day.`, { on: on.toString() });
      if (need === 'written' && on.isBefore(e.medicalDate)) throw new InvalidParameterException('on', `The written test can't be before the medical (${dayLabel(e.medicalDate)}).`);
      if (need === 'trial') {
        const earliest = await this.earliestTrial(e, this.today());
        if (earliest != null && on.isBefore(earliest)) throw new InvalidParameterException('on', `The trial can't be before ${dayLabel(earliest)}, the earliest trial date.`);
      }
      const from = e.stage;
      let patch: Map<string, unknown>;
      if (passed) {
        patch = e.advance(need === 'written' ? 'permit' : 'licensed', on);
      } else {
        if (need === 'written') e.failWritten(on);
        else e.failTrial(on);
        // What the examiner faulted (trial) and their note, for the retraining plan.
        const faulted = [...new Set(faults ?? [])];
        if (faulted.some((f) => !SKILL_KEYS.includes(f))) throw new InvalidParameterException('faults', 'Faults are skills from the progress list.');
        const remark = note == null || isBlank(note) ? null : strip(note);
        if (remark != null && remark.length > 300) throw new InvalidParameterException('note', 'Keep the note to 300 characters.');
        patch = new Map<string, unknown>([
          ['result', 'fail'],
          ['test', need],
          ['on', on.toString()],
        ]);
        if (faulted.length) patch.set('faults', faulted);
        if (remark) patch.set('note', remark);
      }
      await this.transition(enrolmentId, from, e.stage, patch, byUser);
      if (!passed) await this.tellFailed(e, need as 'written' | 'trial', on);
      if (need === 'trial') {
        await this.db.flush();
        const rows = await this.db.query<{ sat: string; first: string | null }>(
          "SELECT COUNT(*) AS sat, SUM(CASE WHEN stage = 'licensed' AND trial_attempts = 1 THEN 1 ELSE 0 END) AS first FROM enrolment WHERE school_id = ?::uuid AND trial_attempts > 0",
          [e.schoolId],
        );
        const sat = Number(rows[0].sat);
        const first = rows[0].first == null ? 0 : Number(rows[0].first);
        if (sat >= PASS_RATE_MIN_RESULTS) await this.schools.recordPassRate(e.schoolId, javaRound((100.0 * first) / sat));
      }
      return e.toView();
    });
  }

  /* ------------------------------- failed tests: re-sits ------------------------------- */

  async histories(enrolmentIds: Iterable<string>): Promise<Map<string, ExamHistory>> {
    const ids = [...new Set(enrolmentIds)];
    const out = new Map<string, ExamHistory>(ids.map((id) => [id, { attempts: [], reapplied: [] }]));
    if (ids.length === 0) return out;
    const rows = await this.db.query<{ enrolment_id: string; to_stage: string; payload: Record<string, unknown> | string | null }>(
      `SELECT enrolment_id, to_stage, payload FROM stage_transition WHERE enrolment_id IN (${placeholders(ids.length)}) ORDER BY transitioned_at, id`,
      ids,
    );
    for (const r of rows) {
      const p = (typeof r.payload === 'string' ? JSON.parse(r.payload) : (r.payload ?? {})) as Record<string, unknown>;
      const h = out.get(r.enrolment_id)!;
      const date = (v: unknown) => JodaDate.parse(String(v));
      if (p.result === 'fail' && (p.test === 'written' || p.test === 'trial')) {
        h.attempts.push({ test: p.test, on: date(p.on), passed: false, faults: Array.isArray(p.faults) ? (p.faults as string[]) : [], note: typeof p.note === 'string' ? p.note : null });
      } else if (r.to_stage === 'permit' && p.writtenDate && !p.joinedAt) {
        h.attempts.push({ test: 'written', on: date(p.writtenDate), passed: true, faults: [], note: null });
      } else if (r.to_stage === 'licensed' && p.licensedDate) {
        h.attempts.push({ test: 'trial', on: date(p.licensedDate), passed: true, faults: [], note: null });
      } else if (p.reapplied === 'written' || p.reapplied === 'trial') {
        h.reapplied.push({ test: p.reapplied, on: date(p.on) });
      }
    }
    return out;
  }

  /** Fails since the last new application, attempts left, and the first re-sit day. */
  private async retakeState(e: Enrolment, test: 'written' | 'trial', today: LocalDate) {
    const h = (await this.histories([e.id])).get(e.id)!;
    const since = h.reapplied.filter((x) => x.test === test).at(-1)?.on ?? null;
    // Fails after the latest new application count (the one that used the last attempt doesn't).
    const fails = h.attempts.filter((a) => a.test === test && !a.passed && (since == null || a.on.isAfter(since)));
    const cls = await this.classOf(e);
    const rule = (key: string) => this.rules.intValue(key, e.schoolId, cls, today);
    const allowed = await rule(test === 'written' ? LicenceRules.MAX_WRITTEN_ATTEMPTS : LicenceRules.MAX_TRIAL_ATTEMPTS);
    const wait = await rule(test === 'written' ? LicenceRules.WRITTEN_RETAKE_WAIT_DAYS : LicenceRules.TRIAL_RETAKE_WAIT_DAYS);
    const lastFail = fails.at(-1)?.on ?? null;
    return { fails: fails.length, allowed, left: Math.max(0, allowed - fails.length), limit: fails.length >= allowed, retakeFrom: lastFail ? lastFail.plusDays(wait) : null };
  }

  async checkRetake(enrolmentId: string, test: string, on: LocalDate): Promise<void> {
    if (test !== 'written' && test !== 'trial') return;
    await this.tx(async () => {
      const e = await this.find(enrolmentId);
      if (!e) throw new NotFoundException('enrolment', enrolmentId);
      const s = await this.retakeState(e, test, this.today());
      const name = test === 'written' ? 'written test' : 'trial';
      if (s.limit) {
        throw new BusinessRuleException('attempt-limit', `All ${s.allowed} ${name} attempts are used. Record a new DMT application on the student file first.`, { allowed: s.allowed });
      }
      if (s.retakeFrom != null && on.isBefore(s.retakeFrom)) {
        throw new BusinessRuleException('retake-too-soon', `After a failed ${name} the re-sit is from ${dayLabel(s.retakeFrom)}.`, { from: s.retakeFrom.toString() });
      }
    });
  }

  /** The office records a new DMT application after the attempt limit: the count starts again. */
  async reapply(user: CurrentUser, schoolId: string, enrolmentId: string, test: string | null): Promise<EnrolmentView> {
    return this.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const e = await this.open(schoolId, enrolmentId);
      if (test !== 'written' && test !== 'trial') throw new InvalidParameterException('test', 'test must be written or trial.');
      if (e.stage !== test) throw new BusinessRuleException('stage-out-of-order', `This student isn't at the ${test} stage (they are at ${e.stage}).`);
      const s = await this.retakeState(e, test, this.today());
      if (!s.limit) throw new BusinessRuleException('attempts-left', `They still have ${s.left} attempt${s.left === 1 ? '' : 's'} on this application.`);
      await this.transition(enrolmentId, e.stage, e.stage, new Map<string, unknown>([['reapplied', test], ['on', this.today().toString()]]), user.userId);
      await this.audit.record('enrolment.reapply', 'enrolment', enrolmentId, schoolId, { test });
      return e.toView();
    });
  }

  /** SMS and in-app notice after a fail: when they can re-sit, and how many attempts are left. */
  private async tellFailed(e: Enrolment, test: 'written' | 'trial', on: LocalDate) {
    const student = await this.learners.byId(e.studentId);
    const school = await this.schools.byId(e.schoolId);
    if (!student || !school) return;
    const s = await this.retakeState(e, test, this.today());
    const params = new Map<string, unknown>([
      ['school', school.name],
      ['exam', new Phrase('exam.' + test)],
      ['date', on],
      ['from', s.retakeFrom ?? on],
      ['left', s.left],
    ]);
    const template = s.limit ? 'exam.failed.limit' : 'exam.failed';
    const spec = { audience: 'student', ownerId: e.studentId, kind: 'exam', tone: 'warning', title: 'notice.exam.failed' } as const;
    const phone = PhoneNumbers.normalizeMobile(student.phone);
    if (phone == null) {
      await this.sms.notice({ ...spec, template, params, locale: student.language, dedupeKey: null });
      return;
    }
    let m = Sms.to(phone, template).withLocale(student.language).school(e.schoolId).user(student.userId).notice(spec);
    for (const [k, v] of params) m = m.param(k, v);
    await this.sms.sms(m);
  }

  async trialBooked(enrolmentId: string, on: LocalDate): Promise<void> {
    await this.tx(async () => {
      (await this.find(enrolmentId))?.bookTrial(on);
    });
  }

  /** Student file "Record written test fail" / "Record trial fail" (and passes), without a calendar entry. */
  async result(user: CurrentUser, schoolId: string, enrolmentId: string, test: string | null, passed: boolean, on: LocalDate | null = null, faults: string[] | null = null, note: string | null = null): Promise<EnrolmentView> {
    return this.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      await this.open(schoolId, enrolmentId);
      const day = on ?? this.today();
      // Without a calendar entry the booking checks didn't run: the waiting period and limit apply here.
      if (test === 'written' || test === 'trial') await this.checkRetake(enrolmentId, test, day);
      return this.recordResult(enrolmentId, test, passed, day, user.userId, faults, note);
    });
  }

  private async onPaymentRefunded(p: PaymentRefunded) {
    await this.tx(async () => {
      (await this.find(p.enrolmentId))?.subtractPaid(p.amount);
    });
  }

  /** Money in: keep the enrolment's paid total in step and activate a pending (online) enrolment. */
  private async onPaymentReceived(p: PaymentReceived) {
    await this.tx(async () => {
      (await this.find(p.enrolmentId))?.addPaid(p.amount);
    });
  }

  /* ------------------------------- Enrolments API ------------------------------- */

  /** ORDER BY created_at; equal timestamps in primary-key order, as MySQL's index returned them. */
  private async list(where: Prisma.EnrolmentWhereInput, orderBy: Prisma.EnrolmentOrderByWithRelationInput[] = [{ createdAt: 'asc' }, { id: 'asc' }]): Promise<EnrolmentView[]> {
    return this.db.tx(async () => (await this.hydrate(await this.db.repo(EnrolmentSchema).findMany({ where, orderBy }))).map((e) => e.toView()), { readOnly: true });
  }

  async byId(enrolmentId: string): Promise<EnrolmentView | null> {
    return this.db.tx(async () => (await this.find(enrolmentId))?.toView() ?? null, { readOnly: true });
  }

  async byIds(ids: Iterable<string>): Promise<EnrolmentView[]> {
    const list = [...ids];
    if (list.length === 0) return [];
    // findAllById: rows in primary-key order, as MySQL (InnoDB) returned an IN list.
    return this.list({ id: { in: list } }, [{ id: 'asc' }]);
  }

  ofSchool(schoolId: string) {
    return this.list({ schoolId });
  }

  ofStudent(studentId: string) {
    return this.list({ studentId });
  }

  ofInstructor(instructorId: string) {
    return this.list({ instructorId });
  }

  all() {
    return this.list({});
  }

  async rateSkills(enrolmentId: string, skills: Map<string, number | null>): Promise<void> {
    await this.tx(async () => {
      for (const [k, v] of skills) {
        if (!SKILL_KEYS.includes(k) || v == null || v < 0 || v > 5) throw new InvalidParameterException('skills', 'Each skill is rated 0 to 5.');
      }
      const e = await this.find(enrolmentId);
      if (!e) throw new NotFoundException('enrolment', enrolmentId);
      e.setSkills(skills as Map<string, number>);
    });
  }

  /* ------------------------------------------------------------------ */

  private async create(studentId: string, school: SchoolView, pkg: PackageView, preference: string, status: string, channel: string, today: LocalDate): Promise<Enrolment> {
    const instructor = await this.instructors.assign(school.id, pkg.cls, preference === 'female');
    if (!instructor) throw new BusinessRuleException('no-instructor', 'This school has no instructor for that course yet.');
    return this.db.persist(Enrolment.create(studentId, school.id, pkg.id, instructor.id, instructor.branchId, preference, status, channel, today, pkg.price, pkg.lessons));
  }

  /**
   * Stage-wise registration: checks a later start against the licence rules (same wording as the
   * enrolment forms). Null for a learner starting from the medical.
   */
  private async startPoint(r: StartPoint, dob: LocalDate | null, schoolId: string, pkg: PackageView, today: LocalDate): Promise<LaterStart | null> {
    const cls = pkg.cls;
    const stage = r.startStage == null || isBlank(r.startStage) ? 'medical' : r.startStage;
    if (!START_STAGES.includes(stage)) throw new InvalidParameterException('startStage', 'Choose where the student is in the licence process.');
    if (stage === 'medical') return null;
    const months = (key: string) => this.rules.intValue(key, schoolId, cls, today);
    const start: LaterStart = { stage: stage as LaterStart['stage'], medicalDate: today, permitDate: null };
    if (stage === 'written') {
      if (r.medicalDate == null) throw new InvalidParameterException('medicalDate', 'Enter the date of the medical.');
      if (r.medicalDate.isAfter(today)) throw new InvalidParameterException('medicalDate', "The medical date can't be in the future.");
      const valid = await months(LicenceRules.MEDICAL_VALID_MONTHS);
      if (r.medicalDate.plusMonths(valid).isBefore(today)) throw new InvalidParameterException('medicalDate', `A medical is valid for ${valid} months, so this one has expired. Start from the beginning instead.`);
      start.medicalDate = r.medicalDate;
      return start;
    }
    if (r.permitDate == null) throw new InvalidParameterException('permitDate', "Enter the date on the learner's permit.");
    if (r.permitDate.isAfter(today)) throw new InvalidParameterException('permitDate', "The permit date can't be in the future.");
    const valid = await months(LicenceRules.PERMIT_VALID_MONTHS);
    if (r.permitDate.plusMonths(valid).isBefore(today)) throw new InvalidParameterException('permitDate', `A learner's permit is valid for ${valid} months, so this one has expired. Start from the beginning instead.`);
    if (r.medicalDate != null && r.medicalDate.isAfter(r.permitDate)) throw new InvalidParameterException('medicalDate', "The medical comes before the learner's permit. Check the dates.");
    if (stage === 'trial' && dob != null) {
      const min = await months(isHeavy(pkg) ? LicenceRules.MIN_AGE_HEAVY : LicenceRules.MIN_AGE_TRIAL);
      if (Period.between(dob, today).years() < min) throw new InvalidParameterException('startStage', `The DMT trial is from age ${min}. Choose "I have my learner's permit" instead.`);
    }
    start.permitDate = r.permitDate;
    // Without a medical date the permit date stands in (the medical expiry no longer matters once the permit is issued).
    start.medicalDate = r.medicalDate ?? r.permitDate;
    return start;
  }

  /**
   * Heavy vehicle courses (lorries, buses): the applicant must hold a light licence (B or B1) for the
   * required years, and be old enough for the learner's permit (a year before the licence age).
   * Null for other courses.
   */
  private async priorLicence(r: PriorLicence, dob: LocalDate | null, schoolId: string, pkg: PackageView, today: LocalDate): Promise<{ category: string; date: LocalDate } | null> {
    if (!isHeavy(pkg)) return null;
    const rule = (key: string) => this.rules.intValue(key, schoolId, pkg.cls, today);
    const years = await rule(LicenceRules.HEAVY_PRIOR_LICENCE_YEARS);
    if (r.priorCategory == null || !(PRIOR_LICENCE_CATEGORIES as readonly string[]).includes(r.priorCategory)) {
      throw new InvalidParameterException('priorCategory', 'A heavy vehicle course needs a car (B) or three-wheeler (B1) licence. Choose the one held.');
    }
    if (r.priorLicenceDate == null) throw new InvalidParameterException('priorLicenceDate', 'Enter the date that licence was issued (column 10 on the back of the card).');
    if (r.priorLicenceDate.isAfter(today)) throw new InvalidParameterException('priorLicenceDate', "The licence date can't be in the future.");
    const from = r.priorLicenceDate.plusYears(years);
    if (from.isAfter(today)) {
      throw new InvalidParameterException('priorLicenceDate', `Heavy vehicle courses need a light licence held for ${years} years. You can join from ${dayLabel(from)}.`);
    }
    if (dob != null) {
      const age = await rule(LicenceRules.MIN_AGE_HEAVY);
      if (Period.between(dob, today).years() < age - 1) throw new InvalidParameterException('dob', `Heavy vehicle courses are from age ${age - 1} (the licence itself from ${age}).`);
    }
    return { category: r.priorCategory, date: r.priorLicenceDate };
  }

  /** Applies a later start to a new enrolment and records it in the stage history. */
  private async joinAt(e: Enrolment, start: LaterStart, declared: 'online' | 'desk', byUser: string) {
    const patch = e.startAt(start.stage, start.medicalDate, start.permitDate);
    patch.set('declared', declared);
    await this.transition(e.id, 'medical', start.stage, patch, byUser);
  }

  /**
   * A learner has one open course per vehicle class at a school: a second car course while the first
   * is running is a mistake (paid twice, two instructors, two sets of DMT dates). An online enrolment
   * left unpaid at checkout is replaced instead, so going back and trying again never piles them up.
   */
  private async oneOpenCourse(studentId: string, school: SchoolView, pkg: PackageView, channel: 'online' | 'desk', by: string) {
    await this.schools.lock(school.id);
    const open = await this.db.query<{ id: string; status: string; paid: string; channel: string }>(
      "SELECT e.id, e.status, e.paid, e.channel FROM enrolment e JOIN training_package p ON p.id = e.package_id WHERE e.student_id = ?::uuid AND e.school_id = ?::uuid AND p.cls = ? AND e.status IN ('pending', 'active')",
      [studentId, school.id, pkg.cls],
    );
    const abandoned = (r: (typeof open)[number]) => r.status === 'pending' && r.channel === 'online' && new Decimal(r.paid).isZero();
    if (open.some((r) => !abandoned(r))) {
      const course = CLASS_NAME[pkg.cls] ?? 'this kind of';
      throw new ConflictException(
        'already-enrolled',
        channel === 'online'
          ? `You're already enrolled at ${school.name} for a ${course} course. You'll find it on your dashboard.`
          : `This student already has an open ${course} course here. Open their file instead of enrolling them again.`,
      );
    }
    for (const r of open) {
      const e = await this.find(r.id);
      if (!e) continue;
      e.cancel('Replaced by a new enrolment (the deposit was never paid).');
      await this.billing.rebalance(e.id, school.id, studentId, new Decimal(0), this.today());
      await this.events.publish(new EnrolmentCancelled(e.id, school.id, studentId));
      await this.audit.record('enrolment.replace', 'enrolment', e.id, school.id, { by, channel });
    }
  }

  /** DMT cap on new learners per school per calendar month (Asia/Colombo). Serialised per school. */
  private async checkIntake(schoolId: string, pkg: PackageView) {
    await this.schools.lock(schoolId);
    const today = this.today();
    const from = today.withDayOfMonth(1).atStartOfDay(this.zone.id);
    const rows = await this.db.query<{ n: string }>(
      "SELECT COUNT(*) AS n FROM enrolment WHERE school_id = ?::uuid AND status <> 'cancelled' AND created_at >= ? AND created_at < ?",
      [schoolId, from.toInstant(), from.plusMonths(1).toInstant()],
    );
    const count = Number(rows[0].n);
    const cap = await this.rules.intValue(LicenceRules.NOVICE_MONTHLY_CAP, schoolId, pkg.cls, today);
    if (count >= cap) throw new BusinessRuleException('intake-cap-reached', `This school has reached its ${cap} new learners for this month. Try again next month.`, { cap, intake: count });
  }

  private async packageOf(schoolId: string, packageId: string, mustBeVisible: boolean): Promise<PackageView> {
    const p = await this.packages.byId(packageId);
    if (!p || p.schoolId !== schoolId || (mustBeVisible && !p.visible)) throw new NotFoundException('package', packageId);
    return p;
  }

  private today(): LocalDate {
    return this.zone.dateOf(this.clock.instant());
  }
}

/** Same as the enrolment page: price × percent, rounded to the nearest 500 (half up). */
export function depositOf(price: Decimal, percent: number, roundTo: Decimal): Decimal {
  const raw = price.times(percent).dividedBy(100);
  const rounded = raw.dividedBy(roundTo).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).times(roundTo);
  return Decimal.min(rounded, price);
}
