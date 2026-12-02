import { Controller, Delete, Get, HttpCode, Put, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Duration, Instant } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { Post } from '../shared/web/routing.js';
import { Db } from '../shared/persistence/db.js';
import { AppClock, BusinessZone } from '../shared/time/time.js';
import { AuditTrail } from '../shared/audit/audit-trail.js';
import { Events } from '../shared/events.js';
import { BusinessRuleException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '../shared/error/errors.js';
import { Roles, type Role } from '../shared/security/current-user.js';
import { SchoolAccessChanged } from '../shared/security/school-access-changed.js';
import { currentUser, noStore } from '../shared/web/http.js';
import { F, pathUuid, readBody, V, validate } from '../shared/web/input.js';
import { PhoneNumbers, strip } from '../shared/domain/domain.js';
import { JS } from '../shared/domain/domain.js';
import { SchoolDirectory, type SchoolView } from '../tenancy/api.js';
import { PlanDirectory } from '../platform/api.js';
import { Memberships } from '../identity/api.js';
import { InstructorDirectory } from '../instructors/api.js';
import { Fleet } from '../fleet/api.js';
import { PackageDirectory, Reviews } from '../catalogue/api.js';
import { reviewJson } from '../catalogue/json.js';
import { Learners } from '../learners/api.js';
import { learnerJson } from '../learners/json.js';
import { Enrolments } from '../enrolment/api.js';
import { Calendar } from '../scheduling/api.js';
import { Billing } from '../billing/api.js';
import { NotificationPrefs, Notifier, Sms } from '../notifications/api.js';
import { PortalService } from './portal.service.js';

@Controller()
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  /** Student app data (DemoData shape) */
  @Get('me/portal')
  async student(@Res({ passthrough: true }) res: Response) {
    const d = await this.portal.student(currentUser());
    noStore(res);
    return d;
  }

  /** School portal data for one school (DemoData shape) */
  @Get('schools/:schoolId/portal')
  async school(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const schoolId = pathUuid(req, 'schoolId');
    const d = await this.portal.school(currentUser(), schoolId);
    noStore(res);
    return d;
  }

  /** Instructor app data (DemoData shape) */
  @Get('instructor/me/portal')
  async instructor(@Res({ passthrough: true }) res: Response) {
    const d = await this.portal.instructor(currentUser());
    noStore(res);
    return d;
  }

  /** Platform admin data (DemoData shape) */
  @Get('admin/portal')
  async admin(@Res({ passthrough: true }) res: Response) {
    const d = await this.portal.admin(currentUser());
    noStore(res);
    return d;
  }
}

/**
 * Student app "Review your school": after at least one completed lesson (or a finished course), once
 * per enrolment. Published at once under "first name + initial" and the student's town.
 */
@Controller()
export class ReviewController {
  constructor(
    private readonly db: Db,
    private readonly enrolments: Enrolments,
    private readonly calendar: Calendar,
    private readonly learners: Learners,
    private readonly packages: PackageDirectory,
    private readonly reviews: Reviews,
  ) {}

  /** Review the school of one of my courses */
  @Post('me/enrolments/:enrolmentId/review')
  @HttpCode(201)
  async review(@Req() req: Request) {
    const enrolmentId = pathUuid(req, 'enrolmentId');
    const b = readBody(req, { rating: F.integer(), text: F.string() });
    const user = currentUser();
    return this.db.tx(async () => {
      const studentId = user.requireStudent();
      const e = await this.enrolments.byId(enrolmentId);
      if (!e || e.studentId !== studentId) throw new NotFoundException('enrolment', enrolmentId);
      const trained = e.status === 'completed' || (await this.calendar.ofEnrolments([enrolmentId])).some((ev) => ev.type === 'lesson' && ev.status === 'completed');
      if (!trained) throw new BusinessRuleException('too-early', 'You can review your school after your first lesson.');
      const student = await this.learners.byId(studentId);
      if (!student) throw new NotFoundException('student', studentId);
      const pkg = await this.packages.byId(e.packageId);
      if (!pkg) throw new NotFoundException('package', e.packageId);
      return reviewJson(await this.reviews.add(e.schoolId, enrolmentId, author(student.name), student.town, b.rating ?? 0, b.text, pkg.cls));
    });
  }
}

/** "Dilini Fernando" -> "Dilini F." */
export function author(name: string): string {
  const parts = strip(name).split(new RegExp(`${JS}+`));
  return parts.length === 1 ? parts[0] : `${parts[0]} ${String.fromCharCode(parts[parts.length - 1].charCodeAt(0))}.`;
}

/** Instructors page "Remove from roster" and Vehicles page "Retire". */
@Controller()
export class RosterController {
  constructor(
    private readonly db: Db,
    private readonly instructors: InstructorDirectory,
    private readonly calendar: Calendar,
    private readonly enrolments: Enrolments,
    private readonly fleet: Fleet,
    private readonly clock: AppClock,
  ) {}

  /** Remove an instructor from the roster once they have no upcoming lessons or students (owner only) */
  @Delete('schools/:schoolId/instructors/:instructorId')
  @HttpCode(204)
  async remove(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const instructorId = pathUuid(req, 'instructorId');
    const user = currentUser();
    await this.db.tx(async () => {
      user.requireSchool(schoolId, new Set<Role>(['SCHOOL_OWNER']));
      const i = await this.instructors.byId(instructorId);
      if (!i || i.schoolId !== schoolId || !i.active) throw new NotFoundException('instructor', instructorId);
      const now = this.clock.instant();
      const lessons = (await this.calendar.ofInstructor(instructorId, now, now.plus(Duration.ofDays(400)))).filter((e) => e.status === 'scheduled').length;
      const students = (await this.enrolments.ofInstructor(instructorId)).filter((e) => ['active', 'pending'].includes(e.status)).length;
      if (lessons > 0 || students > 0) {
        throw new BusinessRuleException(
          'instructor-in-use',
          `Move their ${students} student${students === 1 ? '' : 's'} to another instructor and their ${lessons} upcoming lesson${lessons === 1 ? '' : 's'} first.`,
          { students, lessons },
        );
      }
      await this.instructors.deactivate(schoolId, instructorId);
    });
  }

  /** Retire a vehicle once it has no upcoming lessons; it leaves the fleet for good (school office) */
  @Delete('schools/:schoolId/vehicles/:vehicleId')
  @HttpCode(204)
  async retire(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const vehicleId = pathUuid(req, 'vehicleId');
    const user = currentUser();
    await this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const v = await this.fleet.byId(vehicleId);
      if (!v || v.schoolId !== schoolId) throw new NotFoundException('vehicle', vehicleId);
      const now = this.clock.instant();
      const lessons = (await this.calendar.ofSchool(schoolId, now, now.plus(Duration.ofDays(400)))).filter((e) => e.vehicleId === vehicleId && e.status === 'scheduled').length;
      if (lessons > 0) throw new BusinessRuleException('vehicle-in-use', `Move its ${lessons} upcoming lesson${lessons === 1 ? '' : 's'} to another vehicle first.`, { lessons });
      await this.fleet.retire(schoolId, vehicleId);
    });
  }
}

/**
 * For Schools "Register your school". The applicant has verified their mobile (signed in by SMS
 * code); they become the pending school's owner and can set it up while the platform team reviews
 * it. It starts on the cheapest plan.
 */
@Controller()
export class SchoolApplicationController {
  constructor(
    private readonly db: Db,
    private readonly schools: SchoolDirectory,
    private readonly plans: PlanDirectory,
    private readonly memberships: Memberships,
  ) {}

  /** Register a new driving school (signed in with the owner's mobile) */
  @Post('me/school-application')
  @HttpCode(201)
  async apply(@Req() req: Request) {
    const b = readBody(req, {
      name: F.string(),
      town: F.string(),
      district: F.string(),
      dmtReg: F.string(),
      phone: F.string(),
      languages: F.list(F.string()),
      ownerName: F.string(),
      address: F.string(),
      location: F.string(),
      hours: F.string(),
    });
    const user = currentUser();
    return this.db.tx(async () => {
      if (user.grants.some((g) => g.role === 'SCHOOL_OWNER')) throw new ConflictException('already-owner', 'You already run a school on DriveHub. Sign in to its office instead.');
      const phone = await this.memberships.phoneOf(user.userId);
      if (phone == null) throw new UnauthorizedException('phone-needed', 'Sign in with your mobile number to register a school.');
      const all = await this.plans.all();
      if (all.length === 0) throw new Error('No value present');
      const plan = all.reduce((min, p) => (p.price.lt(min.price) ? p : min)).id;
      let lat: Decimal | null = null;
      let lon: Decimal | null = null;
      if (b.location != null && b.location.includes(',')) {
        const i = b.location.indexOf(',');
        const a = strip(b.location.substring(0, i));
        const c = strip(b.location.substring(i + 1));
        const num = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
        if (num.test(a) && num.test(c)) {
          lat = new Decimal(a);
          lon = new Decimal(c);
        }
      }
      const id = await this.schools.apply({
        name: b.name,
        town: b.town,
        district: b.district,
        dmtReg: b.dmtReg,
        phone: b.phone,
        languages: b.languages as string[] | null,
        ownerName: b.ownerName,
        ownerPhoneE164: phone,
        planId: plan,
        branchAddress: b.address,
        lat,
        lon,
        hours: b.hours,
      });
      const school = await this.schools.byId(id);
      if (!school) throw new Error('No value present');
      return { schoolId: id, slug: school.slug, status: school.status };
    });
  }
}

/**
 * Admin approval workflow: approve or reject an application, suspend or re-activate a school. Each
 * decision is audited and the school's owner is told by SMS (owner's mobile, else the school's
 * number if it is a mobile).
 */
@Controller()
export class SchoolApprovalController {
  constructor(
    private readonly db: Db,
    private readonly schools: SchoolDirectory,
    private readonly notifier: Notifier,
    private readonly audit: AuditTrail,
    private readonly events: Events,
  ) {}

  /** Approve (active), reject, suspend or re-activate a school */
  @Post('admin/schools/:schoolId/status')
  @HttpCode(204)
  async status(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, { status: F.string() });
    validate(body, { status: [V.notBlank()] });
    const user = currentUser();
    await this.db.tx(async () => {
      user.requireAdmin();
      const to = body.status!;
      const from = await this.schools.setStatus(schoolId, to);
      if (from !== to) {
        const school = await this.schools.byId(schoolId);
        if (!school) throw new NotFoundException('school', schoolId);
        await this.audit.record('school.status', 'school', schoolId, schoolId, { from, to });
        if (to === 'active') {
          // The applicant's owners can sign in from now on (idempotent if they already could).
          for (const s of await this.schools.staffOf(schoolId)) {
            if (s.role !== 'owner') continue;
            const phone = PhoneNumbers.normalizeMobile(s.phone);
            if (phone !== null) await this.events.publish(SchoolAccessChanged.grant(schoolId, 'SCHOOL_OWNER', phone, s.name, null));
          }
        }
        const template = to === 'active' ? (from === 'suspended' ? 'school.reactivated' : 'school.approved') : to === 'rejected' ? 'school.rejected' : to === 'suspended' ? 'school.suspended' : null;
        if (template != null) {
          const phone = await this.ownerPhone(school);
          if (phone !== null) await this.notifier.sms(Sms.to(phone, template).param('school', school.name).school(schoolId));
        }
      }
    });
  }

  private async ownerPhone(school: SchoolView): Promise<string | null> {
    for (const s of await this.schools.staffOf(school.id)) {
      if (s.role !== 'owner') continue;
      const m = PhoneNumbers.normalizeMobile(s.phone);
      if (m !== null) return m;
    }
    return PhoneNumbers.normalizeMobile(school.phone);
  }
}

/**
 * Student file "Edit details": the office corrects a typo in a name, NIC, date of birth, phone or
 * guardian. Only for its own students, and only while the student shares their details with the school.
 */
@Controller()
export class StudentEditController {
  constructor(
    private readonly db: Db,
    private readonly learners: Learners,
    private readonly enrolments: Enrolments,
    private readonly audit: AuditTrail,
  ) {}

  /** Correct a student's details (school office; needs the student's consent to share) */
  @Put('schools/:schoolId/students/:studentId')
  async update(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const studentId = pathUuid(req, 'studentId');
    const b = readBody(req, {
      name: F.string(),
      nic: F.string(),
      dob: F.localDate(),
      phone: F.string(),
      language: F.string(),
      gender: F.string(),
      town: F.string(),
      guardianName: F.string(),
      guardianPhone: F.string(),
      guardianRelation: F.string(),
      removeGuardian: F.booleanObj(),
    });
    const user = currentUser();
    return this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      if (!(await this.enrolments.ofStudent(studentId)).some((e) => e.schoolId === schoolId)) throw new NotFoundException('student', studentId);
      if (!(await this.learners.sharesWith(studentId, schoolId))) throw new ForbiddenException("This student doesn't share their details with your school.");
      const guardian = b.guardianName == null && b.guardianPhone == null ? null : { name: b.guardianName, phone: b.guardianPhone, relation: b.guardianRelation };
      const r = await this.learners.update(studentId, { name: b.name, nic: b.nic, dob: b.dob, phone: b.phone, language: b.language, gender: b.gender, town: b.town, guardian, removeGuardian: b.removeGuardian === true });
      await this.audit.record('student.update', 'student', studentId, schoolId, {});
      return learnerJson(r);
    });
  }
}

/**
 * "Download my data" (PDPA): one JSON file with everything DriveHub holds about the student, across
 * every school, including the full NIC. Each download is logged as a data request.
 */
@Controller()
export class DataExportController {
  constructor(
    private readonly db: Db,
    private readonly learners: Learners,
    private readonly enrolments: Enrolments,
    private readonly calendar: Calendar,
    private readonly billing: Billing,
    private readonly schools: SchoolDirectory,
    private readonly prefs: NotificationPrefs,
    private readonly audit: AuditTrail,
    private readonly zone: BusinessZone,
    private readonly clock: AppClock,
  ) {}

  /** Download everything DriveHub holds about me (JSON file) */
  @Get('me/data-export')
  async export(@Res({ passthrough: true }) res: Response) {
    const user = currentUser();
    const out = await this.db.tx(async () => {
      const studentId = user.requireStudent();
      const now = this.clock.instant();
      const mine = await this.enrolments.ofStudent(studentId);
      const schoolNames = new Map<string, string>();
      for (const s of await this.schools.byIds([...new Set(mine.map((e) => e.schoolId))])) schoolNames.set(s.id, s.name);
      const data = {
        generatedAt: now,
        about: "Your DriveHub data under Sri Lanka's Personal Data Protection Act. Keep this file private: it contains your NIC.",
        profile: await this.learners.personalData(studentId),
        schools: schoolNames,
        enrolments: mine,
        calendar: await this.calendar.ofStudent(studentId, Instant.EPOCH, now.plus(Duration.ofDays(3650))),
        payments: await this.billing.rowsForEnrolments(mine.map((e) => e.id)),
        reminders: await this.prefs.of(user.userId),
      };
      await this.learners.recordExport(studentId);
      await this.audit.record('data.export', 'student', studentId, null, {});
      return { data, file: `drivehub-my-data-${this.zone.dateOf(now).toString()}.json` };
    });
    noStore(res);
    res.setHeader('Content-Disposition', `attachment; filename="${out.file}"`);
    return out.data;
  }
}
