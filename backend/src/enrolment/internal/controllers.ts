import { Controller, HttpCode, Injectable, Put, Req, type OnModuleInit } from '@nestjs/common';
import type { Request } from 'express';
import { ChronoUnit, type Instant } from '@js-joda/core';
import { Post } from '../../shared/web/routing.js';
import { BusinessRuleException, NotFoundException } from '../../shared/error/errors.js';
import { Roles } from '../../shared/security/current-user.js';
import { currentUser } from '../../shared/web/http.js';
import { F, pathUuid, readBody, V, validate } from '../../shared/web/input.js';
import { PhoneNumbers } from '../../shared/domain/domain.js';
import { isHeavy } from '../../shared/domain/licence.js';
import { Thresholds, type ScheduledJob } from '../../shared/jobs/jobs.js';
import { JobScheduler } from '../../shared/jobs/scheduler.js';
import { BusinessZone } from '../../shared/time/time.js';
import { SchoolDirectory, type SchoolView } from '../../tenancy/api.js';
import { Learners } from '../../learners/api.js';
import { PackageDirectory } from '../../catalogue/api.js';
import { LicenceRules } from '../../platform/api.js';
import { Notifier, Phrase, Sms } from '../../notifications/api.js';
import { balance, Enrolments } from '../api.js';
import { enrolmentJson } from '../json.js';
import { EnrolmentService } from './enrolment.service.js';

@Controller()
export class EnrolmentController {
  constructor(private readonly service: EnrolmentService) {}

  /** Enrol online (after verifying my phone); returns the deposit checkout */
  @Post('me/enrolments')
  @HttpCode(201)
  async enrolOnline(@Req() req: Request) {
    const b = readBody(req, {
      schoolSlug: F.string(),
      packageId: F.uuid(),
      name: F.string(),
      nic: F.string(),
      dob: F.localDate(),
      language: F.string(),
      instructorPreference: F.string(),
      town: F.string(),
      guardianName: F.string(),
      guardianPhone: F.string(),
      consent: F.bool(),
      startStage: F.string(),
      medicalDate: F.localDate(),
      permitDate: F.localDate(),
      priorCategory: F.string(),
      priorLicenceDate: F.localDate(),
    });
    validate(b, { schoolSlug: [V.notBlank()], packageId: [V.notNull()] });
    return this.service.enrolOnline(currentUser(), { ...b, schoolSlug: b.schoolSlug!, packageId: b.packageId! });
  }

  /** Enrol a walk-in student at the front desk */
  @Post('schools/:schoolId/enrolments')
  @HttpCode(201)
  async walkIn(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const b = readBody(req, {
      name: F.string(),
      phone: F.string(),
      nic: F.string(),
      dob: F.localDate(),
      packageId: F.uuid(),
      deposit: F.decimal(),
      method: F.string(),
      startStage: F.string(),
      medicalDate: F.localDate(),
      permitDate: F.localDate(),
      priorCategory: F.string(),
      priorLicenceDate: F.localDate(),
    });
    validate(b, { name: [V.notBlank()], phone: [V.notBlank()], packageId: [V.notNull()] });
    return this.service.enrolWalkIn(currentUser(), schoolId, { ...b, name: b.name!, phone: b.phone!, packageId: b.packageId! });
  }

  /** Record the next licence stage: medical done (with its date), start training, move to trial */
  @Post('schools/:schoolId/enrolments/:enrolmentId/stage')
  async stage(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const enrolmentId = pathUuid(req, 'enrolmentId');
    const b = readBody(req, { to: F.string(), on: F.localDate() });
    validate(b, { to: [V.notBlank()] });
    return enrolmentJson(await this.service.advanceStage(currentUser(), schoolId, enrolmentId, b.to!, b.on));
  }

  /** Change the instructor new lessons are booked with */
  @Put('schools/:schoolId/enrolments/:enrolmentId/instructor')
  async instructor(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const enrolmentId = pathUuid(req, 'enrolmentId');
    const b = readBody(req, { instructorId: F.uuid() });
    return enrolmentJson(await this.service.changeInstructor(currentUser(), schoolId, enrolmentId, b.instructorId));
  }

  /** Move the student to another package; the balance is recalculated */
  @Put('schools/:schoolId/enrolments/:enrolmentId/package')
  async pkg(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const enrolmentId = pathUuid(req, 'enrolmentId');
    const b = readBody(req, { packageId: F.uuid() });
    return enrolmentJson(await this.service.changePackage(currentUser(), schoolId, enrolmentId, b.packageId));
  }

  /** Cancel an enrolment: nothing more is owed and upcoming lessons are cancelled */
  @Post('schools/:schoolId/enrolments/:enrolmentId/cancel')
  async cancel(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const enrolmentId = pathUuid(req, 'enrolmentId');
    const b = readBody(req, { reason: F.string() });
    return enrolmentJson(await this.service.cancel(currentUser(), schoolId, enrolmentId, b.reason));
  }

  /** Record a DMT written test or trial result on its date (pass moves the stage on, fail counts the attempt) */
  @Post('schools/:schoolId/enrolments/:enrolmentId/result')
  async result(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const enrolmentId = pathUuid(req, 'enrolmentId');
    const b = readBody(req, { test: F.string(), passed: F.booleanObj(), on: F.localDate(), faults: F.list(F.string()), note: F.string() });
    return enrolmentJson(await this.service.result(currentUser(), schoolId, enrolmentId, b.test, b.passed === true, b.on, (b.faults ?? []).filter((x): x is string => x != null), b.note));
  }

  /** After the attempt limit: record the student's new DMT application, so re-sits can be booked again */
  @Post('schools/:schoolId/enrolments/:enrolmentId/reapply')
  async reapply(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const enrolmentId = pathUuid(req, 'enrolmentId');
    const b = readBody(req, { test: F.string() });
    return enrolmentJson(await this.service.reapply(currentUser(), schoolId, enrolmentId, b.test));
  }
}

@Controller()
export class ReminderController {
  constructor(
    private readonly enrolments: Enrolments,
    private readonly learners: Learners,
    private readonly schools: SchoolDirectory,
    private readonly sms: Notifier,
  ) {}

  /** Student file "Send SMS": the balance if one is due, otherwise their next step. */
  @Post('schools/:schoolId/enrolments/:enrolmentId/reminder')
  async remind(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const enrolmentId = pathUuid(req, 'enrolmentId');
    const user = currentUser();
    user.requireSchool(schoolId, Roles.OFFICE);
    const e = await this.enrolments.byId(enrolmentId);
    if (!e || e.schoolId !== schoolId) throw new NotFoundException('enrolment', enrolmentId);
    const student = await this.learners.byId(e.studentId);
    if (!student) throw new NotFoundException('student', e.studentId);
    const school = await this.schools.byId(schoolId);
    if (!school) throw new Error('No value present');
    const phone = PhoneNumbers.normalizeMobile(student.phone);
    if (phone === null) throw new BusinessRuleException('no-mobile', 'This student has no mobile number on file.');
    if (!(await this.learners.sharesWith(student.id, schoolId))) throw new BusinessRuleException('not-shared', 'This student has stopped sharing their contact details with your school.');
    const due = balance(e);
    const base = due.gt(0) ? Sms.to(phone, 'enrolment.reminder.balance').param('amount', due) : Sms.to(phone, 'enrolment.reminder.step').param('step', new Phrase('step.' + e.stage)).param('phone', school.phone);
    const outcome = await this.sms.sms(base.withLocale(student.language).param('school', school.name).school(schoolId).withKind('SCHOOL'));
    if (outcome === 'OVER_ALLOWANCE') throw new BusinessRuleException('sms-allowance-used', "Your plan's SMS for this month are used up.");
    return { sent: 1, phone: student.phone };
  }
}

/**
 * Licence deadlines (the student journey's "key dates"): the medical certificate expiring before the
 * learner's permit is issued, and the permit expiring before the trial. SMS at 30, 14 and 3 days
 * before, once per step, between 08:00 and 20:00 Colombo time, each also in the student's in-app
 * notifications; plus an in-app "your trial is near" a week before the earliest trial date.
 */
@Injectable()
export class DeadlineReminderJob implements ScheduledJob, OnModuleInit {
  static readonly STEPS = [30, 14, 3];
  /** In-app "your trial is near": a week before the earliest trial date, and on the day. */
  static readonly TRIAL_STEPS = [7, 0];

  constructor(
    private readonly enrolments: Enrolments,
    private readonly packages: PackageDirectory,
    private readonly learners: Learners,
    private readonly schools: SchoolDirectory,
    private readonly rules: LicenceRules,
    private readonly notifier: Notifier,
    private readonly scheduler: JobScheduler,
    private readonly zone: BusinessZone,
  ) {}

  onModuleInit() {
    this.scheduler.register(this, '0 5 8-20 * * *');
  }

  name() {
    return 'deadline-reminders';
  }

  async run(now: Instant): Promise<number> {
    const today = this.zone.dateOf(now);
    const schoolCache = new Map<string, SchoolView | null>();
    let queued = 0;
    for (const e of await this.enrolments.all()) {
      if (e.status !== 'active' || e.stage === 'licensed' || e.medicalDate == null) continue;
      if (!schoolCache.has(e.schoolId)) schoolCache.set(e.schoolId, await this.schools.byId(e.schoolId));
      const school = schoolCache.get(e.schoolId);
      if (!school || school.status !== 'active') continue;
      const pkg = await this.packages.byId(e.packageId);
      const cls = pkg?.cls ?? null;
      const student = await this.learners.byId(e.studentId);
      if (student == null) continue;
      // In-app (no SMS): the trial is near, 7 days before the earliest trial date and on the day.
      if (e.stage === 'training' && e.permitDate != null) {
        let from = e.permitDate.plusMonths(await this.rules.intValue(LicenceRules.MIN_WAIT_AFTER_PERMIT_MONTHS, e.schoolId, cls, today));
        if (student.dob != null) {
          const ofAge = student.dob.plusYears(await this.rules.intValue(pkg && isHeavy(pkg) ? LicenceRules.MIN_AGE_HEAVY : LicenceRules.MIN_AGE_TRIAL, e.schoolId, cls, today));
          if (ofAge.isAfter(from)) from = ofAge;
        }
        const near = Thresholds.step(today.until(from, ChronoUnit.DAYS), ...DeadlineReminderJob.TRIAL_STEPS);
        if (near !== null) {
          await this.notifier.notice({
            audience: 'student',
            ownerId: e.studentId,
            kind: 'trial',
            tone: 'success',
            title: 'notice.trial.eligible',
            template: 'trial.eligible',
            params: new Map<string, unknown>([['school', school.name], ['date', from]]),
            locale: student.language,
            dedupeKey: `notice:trial:${e.id}:${from.toString()}:${near}`,
          });
        }
      }
      let kind: string;
      let date;
      if (e.permitDate == null) {
        kind = 'medical';
        date = e.medicalDate.plusMonths(await this.rules.intValue(LicenceRules.MEDICAL_VALID_MONTHS, e.schoolId, cls, today));
      } else {
        kind = 'permit';
        date = e.permitDate.plusMonths(await this.rules.intValue(LicenceRules.PERMIT_VALID_MONTHS, e.schoolId, cls, today));
      }
      const days = today.until(date, ChronoUnit.DAYS);
      const step = Thresholds.step(days, ...DeadlineReminderJob.STEPS);
      if (step === null) continue;
      const spec = { audience: 'student', ownerId: e.studentId, kind: 'deadline', tone: 'warning', title: 'notice.deadline.' + kind } as const;
      const dedupe = `deadline:${e.id}:${kind}:${date.toString()}:${step}`;
      const phone = PhoneNumbers.normalizeMobile(student.phone);
      if (phone === null) {
        // No mobile on file: the reminder still reaches the app.
        await this.notifier.notice({ ...spec, template: 'deadline.' + kind, params: new Map<string, unknown>([['school', school.name], ['date', date], ['days', days]]), locale: student.language, dedupeKey: `sms:${dedupe}` });
        continue;
      }
      const outcome = await this.notifier.sms(
        Sms.to(phone, 'deadline.' + kind)
          .withLocale(student.language)
          .param('school', school.name)
          .param('date', date)
          .param('days', days)
          .school(e.schoolId)
          .user(student.userId)
          .withKind('REMINDER')
          .dedupe(dedupe)
          .notice(spec),
      );
      if (outcome === 'QUEUED') queued++;
    }
    return queued;
  }
}
