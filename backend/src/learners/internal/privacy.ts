import { Controller, HttpCode, Inject, Patch, Put, Req, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Request } from 'express';
import type { Instant } from '@js-joda/core';
import { Post } from '../../shared/web/routing.js';
import { Db } from '../../shared/persistence/db.js';
import { AppClock, BusinessZone } from '../../shared/time/time.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { CONFIG } from '../../shared/config/token.js';
import type { AppConfig } from '../../shared/config/config.js';
import type { ScheduledJob } from '../../shared/jobs/jobs.js';
import { JobScheduler } from '../../shared/jobs/scheduler.js';
import { InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { PhoneNumbers } from '../../shared/domain/domain.js';
import { currentUser } from '../../shared/web/http.js';
import { F, pathUuid, readBody, V, validate } from '../../shared/web/input.js';
import { Memberships } from '../../identity/api.js';
import { NotificationPrefs, Notifier, Sms } from '../../notifications/api.js';
import { Learners, ownChanges } from '../api.js';
import { learnerJson } from '../json.js';
import { ConsentStore, DataRequests } from './stores.js';
import { JpaLearners } from './learners.service.js';

/**
 * Profile page privacy: per-school sharing and "Delete my account". A deletion waits for
 * drivehub.privacy.deletion-grace (default 7 days, so a mistaken tap can be undone by support),
 * then this job erases the student's details and closes the account. Enrolments and payments
 * stay, because schools must keep them by law.
 */
@Injectable()
export class PrivacyService implements ScheduledJob, OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly learners: JpaLearners,
    private readonly consents: ConsentStore,
    private readonly requests: DataRequests,
    private readonly memberships: Memberships,
    private readonly prefs: NotificationPrefs,
    private readonly notifier: Notifier,
    private readonly audit: AuditTrail,
    private readonly scheduler: JobScheduler,
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly clock: AppClock,
    private readonly zone: BusinessZone,
  ) {}

  onModuleInit() {
    this.scheduler.register(this, '0 20 * * * *');
  }

  async setSharing(studentId: string, schoolId: string, share: boolean): Promise<boolean> {
    return this.db.tx(async () => {
      const changed = await this.consents.set(studentId, schoolId, share, this.clock.instant());
      if (changed) await this.audit.record(share ? 'consent.grant' : 'consent.withdraw', 'student', studentId, schoolId, {});
      return changed;
    });
  }

  /** Idempotent: a second tap returns the deletion already scheduled. */
  async requestDeletion(studentId: string): Promise<Instant> {
    return this.db.tx(async () => {
      const s = await this.learners.lockStudent(studentId);
      if (!s) throw new NotFoundException('student', studentId);
      const pending = await this.requests.pendingDeletion(studentId);
      if (pending) return pending;
      const now = this.clock.instant();
      const due = now.plus(this.config.privacy.deletionGrace);
      await this.requests.requestDeletion(studentId, now, due);
      await this.audit.record('account.delete-requested', 'student', studentId, null, { dueAt: due.toString() });
      const r = s.toRecord(null);
      const phone = PhoneNumbers.normalizeMobile(r.phone);
      if (phone !== null) {
        await this.notifier.sms(Sms.to(phone, 'privacy.delete-received').withLocale(s.language).param('date', this.zone.dateOf(due)).user(r.userId).dedupe('delete-received:' + studentId));
      }
      return due;
    });
  }

  name(): string {
    return 'account-deletion';
  }

  async run(now: Instant): Promise<number> {
    let done = 0;
    for (;;) {
      const n = await this.db.tx(() => this.eraseBatch(now));
      if (n === 0) return done;
      done += n;
    }
  }

  private async eraseBatch(now: Instant): Promise<number> {
    const due = await this.requests.lockDue(now, 20);
    for (const d of due) {
      const s = await this.learners.lockStudent(d.studentId);
      if (s != null && !s.anonymised()) {
        const r = s.toRecord(null);
        const userId = r.userId;
        const phone = PhoneNumbers.normalizeMobile(r.phone);
        if (phone !== null) await this.notifier.sms(Sms.to(phone, 'privacy.deleted').withLocale(s.language));
        await this.consents.withdrawAll(s.id, now);
        const g = await this.learners.guardianOf(s.id);
        if (g) this.db.remove(g);
        s.anonymise(now);
        if (userId != null) {
          await this.prefs.forget(userId);
          await this.memberships.closeAccount(userId);
        }
        await this.audit.record('account.deleted', 'student', s.id, null, { requestId: d.id });
      }
      await this.requests.complete(d.id, now);
    }
    await this.db.flush();
    return due.length;
  }
}

/** Profile page "What each school can see" and "Delete my account". ("Download my data" is GET /me/data-export.) */
@Controller()
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  /** Share (or stop sharing) my details with a school I enrolled with */
  @Put('me/consents/:schoolId')
  async consent(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, { share: F.booleanObj() });
    validate(body, { share: [V.notNull()] });
    const user = currentUser();
    await this.privacy.setSharing(user.requireStudent(), schoolId, body.share!);
    return { schoolId, share: body.share };
  }

  /** Ask for my account to be deleted (runs after a grace period; confirmed by SMS) */
  @Post('me/data-requests')
  @HttpCode(202)
  async request(@Req() req: Request) {
    const body = readBody(req, { type: F.string() });
    validate(body, { type: [V.notNull(), V.pattern('export|delete')] });
    const user = currentUser();
    if (body.type !== 'delete') throw new InvalidParameterException('type', 'Use GET /me/data-export to download your data.');
    const due = await this.privacy.requestDeletion(user.requireStudent());
    return { type: 'delete', status: 'received', dueAt: due };
  }
}

/** Profile page: the student's own name, app and SMS language, and home town. */
@Controller()
export class ProfileController {
  constructor(private readonly learners: Learners) {}

  /** Change my name, language (app and SMS) or home town */
  @Patch('me/profile')
  async update(@Req() req: Request) {
    const body = readBody(req, { name: F.string(), language: F.string(), town: F.string() });
    const user = currentUser();
    return learnerJson(await this.learners.update(user.requireStudent(), ownChanges(body.name, body.language, body.town)));
  }
}
