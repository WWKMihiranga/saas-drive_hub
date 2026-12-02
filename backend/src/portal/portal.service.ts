/**
 * The frontend's DemoData, filtered to the caller, plus a few area-specific extras (left out of the
 * JSON where they don't apply).
 */
import { Injectable } from '@nestjs/common';
import { Duration, YearMonth, type Instant } from '@js-joda/core';
import { Db } from '../shared/persistence/db.js';
import { AppClock, BusinessZone } from '../shared/time/time.js';
import { NotFoundException } from '../shared/error/errors.js';
import { javaRound, Money, num, PhoneNumbers } from '../shared/domain/domain.js';
import { Roles, type CurrentUser } from '../shared/security/current-user.js';
import { SchoolDirectory, type SchoolView, type StaffView } from '../tenancy/api.js';
import { branchJson } from '../tenancy/json.js';
import { Leads, LicenceRules, PlanDirectory } from '../platform/api.js';
import { InstructorDirectory } from '../instructors/api.js';
import { Fleet } from '../fleet/api.js';
import { PackageDirectory, Reviews } from '../catalogue/api.js';
import { packageJson, reviewJson } from '../catalogue/json.js';
import { Learners, type StudentRecord } from '../learners/api.js';
import { Enrolments, type EnrolmentView } from '../enrolment/api.js';
import { Calendar, type EventView } from '../scheduling/api.js';
import { Billing } from '../billing/api.js';
import { Expenses } from '../expenses/api.js';
import { Notices, NotificationPrefs, SmsUsage } from '../notifications/api.js';

/** Calendar window sent to portals: 13 weeks back (reports, history) to 17 weeks ahead. */
const BACK = Duration.ofDays(91);
const AHEAD = Duration.ofDays(119);

type Json = Record<string, unknown>;

@Injectable()
export class PortalService {
  constructor(
    private readonly db: Db,
    private readonly schools: SchoolDirectory,
    private readonly plans: PlanDirectory,
    private readonly instructors: InstructorDirectory,
    private readonly fleet: Fleet,
    private readonly packages: PackageDirectory,
    private readonly learners: Learners,
    private readonly enrolments: Enrolments,
    private readonly calendar: Calendar,
    private readonly billing: Billing,
    private readonly leads: Leads,
    private readonly rules: LicenceRules,
    private readonly prefs: NotificationPrefs,
    private readonly smsUsage: SmsUsage,
    private readonly notices: Notices,
    private readonly reviews: Reviews,
    private readonly expenses: Expenses,
    private readonly zone: BusinessZone,
    private readonly clock: AppClock,
  ) {}

  private read<T>(fn: () => Promise<T>): Promise<T> {
    return this.db.tx(fn, { readOnly: true });
  }

  /** Student app: their enrolments at every school, and only their own records. A guardian sees their child's, read-only. */
  async student(user: CurrentUser): Promise<Json> {
    return this.read(async () => {
      const studentId = user.requireStudentOrGuardian();
      const mine = await this.enrolments.ofStudent(studentId);
      const schoolIds = [...new Set(mine.map((e) => e.schoolId))];
      const now = this.clock.instant();
      const events = await this.calendar.ofStudent(studentId, now.minus(BACK), now.plus(AHEAD));
      const instructors: Json[] = [];
      for (const id of schoolIds) {
        for (const i of await this.instructors.publicProfilesOf(id)) {
          instructors.push({ id: i.id, schoolId: i.schoolId, branchId: i.branchId, name: i.name, gender: i.gender, languages: i.languages, classes: i.classes, licenceNo: null, licenceExpiry: null, rating: num(i.rating), years: i.years, phone: null });
        }
      }
      const vehicles = [];
      for (const id of schoolIds) vehicles.push(...(await this.fleet.ofSchool(id)));
      const data = this.base({
        schools: await this.schoolsOf(schoolIds),
        branches: (await this.schools.branchesOf(schoolIds)).map(branchJson),
        instructors,
        vehicles,
        packages: (await this.packages.ofSchools(schoolIds)).map(packageJson),
        students: (await this.learners.byIds([studentId])).map(student),
        enrolments: await this.withHistory(mine),
        events,
        payments: await this.billing.rowsForEnrolments(mine.map((e) => e.id)),
        reviews: (await this.reviews.ofEnrolments(mine.map((e) => e.id))).map(reviewJson),
        leads: [],
        notices: await this.notices.of('student', studentId),
      });
      data.licenceRules = await this.licenceRules();
      data.privacy = {
        sharing: await this.learners.sharingOf(studentId),
        smsReminders: (await this.prefs.of(user.userId)).sms,
        deletionDue: await this.learners.deletionDue(studentId),
      };
      return data;
    });
  }

  /** School portal: everything of one tenant, nothing of any other. */
  async school(user: CurrentUser, schoolId: string): Promise<Json> {
    return this.read(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const school = await this.schools.byId(schoolId);
      if (!school) throw new NotFoundException('school', schoolId);
      const all = await this.enrolments.ofSchool(schoolId);
      const now = this.clock.instant();
      const rules = await this.schools.settingsOf(schoolId);
      const data = this.base({
        schools: await this.schoolsOf([school.id]),
        branches: (await this.schools.branchesOf([schoolId])).map(branchJson),
        instructors: await this.fullInstructors(schoolId, true),
        vehicles: await this.fleet.ofSchool(schoolId),
        packages: (await this.packages.ofSchools([schoolId])).map(packageJson),
        students: await this.studentsFor(schoolId, all.map((e) => e.studentId)),
        enrolments: await this.withHistory(all),
        events: await this.calendar.ofSchool(schoolId, now.minus(BACK), now.plus(AHEAD)),
        payments: await this.billing.rowsForSchool(schoolId),
        reviews: [],
        leads: [],
        notices: await this.notices.of('school', schoolId),
      });
      data.licenceRules = await this.licenceRules();
      data.settings = {
        cancelCutoffHours: rules.cancelCutoffHours,
        depositPercent: rules.depositPercent,
        bookingBalanceLimit: Money.forJson(rules.bookingBalanceLimit),
        lessonMinutes: rules.lessonMinutes,
        maxInstalments: rules.maxInstalments,
      };
      data.staff = await this.roster(schoolId);
      // What the school spends: the owner and accountant only (front desk logs fuel but doesn't see costs).
      if (user.canAt(schoolId, Roles.MONEY)) Object.assign(data, await this.expenses.ofSchool(schoolId));
      data.leave = await this.instructors.leaveOf(schoolId, this.zone.dateOf(now));
      return data;
    });
  }

  /** Instructor app: their lessons, the students and enrolments those involve, and the school's fleet. */
  async instructor(user: CurrentUser): Promise<Json> {
    return this.read(async () => {
      const g = user.requireInstructor();
      const schoolId = g.schoolId!;
      const now = this.clock.instant();
      const events = await this.calendar.ofInstructor(g.instructorId!, now.minus(BACK), now.plus(AHEAD));
      const enrolmentIds = new Set<string>([...(await this.enrolments.ofInstructor(g.instructorId!)).map((e) => e.id), ...events.map((e) => e.enrolmentId).filter((x): x is string => x != null)]);
      const ens = (await this.enrolments.byIds(enrolmentIds)).filter((e) => e.schoolId === schoolId);
      const studentIds = new Set<string>([...ens.map((e) => e.studentId), ...events.map((e) => e.studentId).filter((x): x is string => x != null)]);
      const data = this.base({
        schools: await this.schoolsOf([schoolId]),
        branches: (await this.schools.branchesOf([schoolId])).map(branchJson),
        instructors: await this.fullInstructors(schoolId, false),
        vehicles: await this.fleet.ofSchool(schoolId),
        packages: (await this.packages.ofSchools([schoolId])).map(packageJson),
        students: await this.studentsFor(schoolId, [...studentIds]),
        enrolments: ens,
        events,
        payments: [],
        reviews: [],
        leads: [],
        notices: [],
      });
      data.licenceRules = await this.licenceRules();
      return data;
    });
  }

  /** Platform admin: all schools, enrolment counts (no student details) and leads. */
  async admin(user: CurrentUser): Promise<Json> {
    return this.read(async () => {
      user.requireAdmin();
      const planCodes = await this.plans.codesById();
      const views = await this.schools.all();
      const data = this.base({
        schools: views.map((s) => school(s, planCodes)),
        branches: [],
        instructors: [],
        vehicles: [],
        packages: [],
        students: [],
        enrolments: await this.enrolments.all(),
        events: [],
        payments: [],
        reviews: [],
        leads: await this.leads.all(),
        notices: [],
      });
      data.licenceRules = await this.licenceRules();
      data.plans = (await this.plans.all()).map((p) => ({ code: p.code, name: p.name, price: Money.forJson(p.price), students: p.maxStudents ?? 0, sms: p.smsPerMonth, branches: p.maxBranches ?? 0 }));
      data.platform = await this.platform(views);
      return data;
    });
  }

  private base(d: { schools: unknown[]; branches: unknown[]; instructors: unknown[]; vehicles: unknown[]; packages: unknown[]; students: unknown[]; enrolments: EnrolmentView[]; events: EventView[]; payments: unknown[]; reviews: unknown[]; leads: unknown[]; notices: unknown[] }): Json {
    return { ...d };
  }

  /** Live = active now and approved by then (a school suspended later doesn't count in past months). */
  private async platform(all: SchoolView[]) {
    const now = this.clock.instant();
    const today = this.zone.dateOf(now);
    const live = all.filter((s) => s.status === 'active' && s.approvedAt != null);
    const monthStart = today.withDayOfMonth(1).atStartOfDay(this.zone.id).toInstant();
    const atMonthStart = live.filter((s) => s.approvedAt!.isBefore(monthStart)).length;
    const delta = atMonthStart === 0 ? null : javaRound(((live.length - atMonthStart) * 100.0) / atMonthStart);
    const growth: { label: string; value: number }[] = [];
    for (let back = 5; back >= 0; back--) {
      const month = YearMonth.from(today).minusMonths(back);
      const end: Instant = back === 0 ? now : month.plusMonths(1).atDay(1).atStartOfDay(this.zone.id).toInstant();
      const n = live.filter((s) => !s.approvedAt!.isAfter(end)).length;
      growth.push({ label: MONTHS_EN[month.monthValue() - 1], value: n });
    }
    const planById = new Map((await this.plans.all()).map((p) => [p.id, p]));
    const allowance = live.map((s) => planById.get(s.planId)).filter((p) => p != null).reduce((sum, p) => sum + p!.smsPerMonth, 0);
    return { liveDelta: delta, smsSentThisMonth: await this.smsUsage.sentBetween(monthStart, now.plusSeconds(1)), smsAllowance: allowance, growth };
  }

  /** Enrolments with their written test and trial attempts (pass/fail, faults) and new DMT applications. */
  private async withHistory(list: EnrolmentView[]): Promise<EnrolmentView[]> {
    const h = await this.enrolments.histories(list.map((e) => e.id));
    return list.map((e) => ({ ...e, ...(h.get(e.id) ?? { attempts: [], reapplied: [] }) }));
  }

  private async licenceRules(): Promise<Map<string, number>> {
    return this.rules.defaults(this.zone.dateOf(this.clock.instant()));
  }

  /** Students as this school may see them (details withheld where consent was withdrawn). */
  private async studentsFor(schoolId: string, ids: string[]) {
    return (await this.learners.forSchool([...new Set(ids)], schoolId)).map(student);
  }

  /** `withPhone`: the school office sees instructors' mobile numbers (to edit them); colleagues in the app don't. */
  private async fullInstructors(schoolId: string, withPhone: boolean) {
    return (await this.instructors.ofSchool(schoolId)).map((i) => ({
      id: i.id,
      schoolId: i.schoolId,
      branchId: i.branchId,
      name: i.name,
      gender: i.gender,
      languages: i.languages,
      classes: i.classes,
      licenceNo: i.licenceNo,
      licenceExpiry: i.licenceExpiry,
      rating: num(i.rating),
      years: i.years,
      phone: withPhone ? PhoneNumbers.display(i.phone) : null,
    }));
  }

  /**
   * Settings page "Staff and roles": office staff from the roster, then every active instructor (the
   * Instructors page is where they are managed, so the two lists can't disagree).
   */
  private async roster(schoolId: string): Promise<StaffView[]> {
    const office = (await this.schools.staffOf(schoolId)).filter((s) => s.role !== 'instructor');
    const teachers = (await this.instructors.ofSchool(schoolId)).map((i) => ({ id: i.id, name: i.name, role: 'instructor', phone: PhoneNumbers.display(i.phone), hasAccount: i.phone != null }));
    return [...office, ...teachers];
  }

  private async schoolsOf(ids: string[]) {
    const planCodes = await this.plans.codesById();
    const byId = new Map((await this.schools.byIds(ids)).map((s) => [s.id, s]));
    const out: Json[] = [];
    for (const id of ids) {
      const s = byId.get(id);
      if (s) out.push(school(s, planCodes));
    }
    return out;
  }
}

/** Month#getDisplayName(TextStyle.SHORT, Locale.ENGLISH) */
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function school(s: SchoolView, planCodes: Map<string, string>): Json {
  return {
    id: s.id,
    slug: s.slug,
    name: s.name,
    tagline: s.tagline,
    about: s.about,
    town: s.town,
    district: s.district,
    dmtReg: s.dmtReg,
    verified: s.verified,
    status: s.status,
    rating: num(s.rating),
    reviewCount: s.reviewCount,
    passRate: s.passRate,
    yearsActive: s.yearsActive,
    languages: s.languages,
    classes: s.classes,
    femaleInstructors: s.femaleInstructors,
    phone: s.phone,
    monogram: s.monogram,
    hue: s.hue,
    photos: s.photos,
    plan: planCodes.get(s.planId) ?? null,
    appliedAt: s.appliedAt,
  };
}

function student(s: StudentRecord): Json {
  return {
    id: s.id,
    name: s.name,
    nic: s.nicMasked,
    dob: s.dob,
    phone: s.phone,
    email: s.email,
    language: s.language,
    gender: s.gender,
    town: s.town,
    guardian: s.guardian == null ? null : { name: s.guardian.name, phone: s.guardian.phone, relation: s.guardian.relation },
  };
}
