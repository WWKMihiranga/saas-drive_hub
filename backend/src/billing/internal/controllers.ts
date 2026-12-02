import { Controller, HttpCode, Injectable, Logger, Req, Res, type OnModuleInit } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ChronoUnit, type Instant } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { Post } from '../../shared/web/routing.js';
import { Db } from '../../shared/persistence/db.js';
import { AppClock, BusinessZone } from '../../shared/time/time.js';
import { ForbiddenException, NotFoundException } from '../../shared/error/errors.js';
import { Roles } from '../../shared/security/current-user.js';
import { currentUser } from '../../shared/web/http.js';
import { F, formParams, pathUuid, readBody, V, validate } from '../../shared/web/input.js';
import { PhoneNumbers } from '../../shared/domain/domain.js';
import { javaUuidFromString, uuid4 } from '../../shared/persistence/uuid.js';
import { writeJson } from '../../shared/json.js';
import type { ScheduledJob } from '../../shared/jobs/jobs.js';
import { JobScheduler } from '../../shared/jobs/scheduler.js';
import { FrameworkException } from '../../shared/error/errors.js';
import { Learners } from '../../learners/api.js';
import { SchoolDirectory } from '../../tenancy/api.js';
import { Notifier, Sms } from '../../notifications/api.js';
import { BillingService, LocalGateway, PaymentGateway, PayHereGateway } from './billing.service.js';

const positive = (v: unknown) => (v instanceof Decimal && !v.gt(0) ? 'must be greater than 0' : null);

@Controller()
export class DeskPaymentController {
  constructor(
    private readonly db: Db,
    private readonly billing: BillingService,
  ) {}

  /** Record a payment taken at the desk (cash, bank transfer, card) */
  @Post('schools/:schoolId/enrolments/:enrolmentId/payments')
  @HttpCode(201)
  async record(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const enrolmentId = pathUuid(req, 'enrolmentId');
    const b = readBody(req, { amount: F.decimal(), method: F.string(), label: F.string() });
    validate(b, { amount: [V.notNull(), positive], method: [V.notBlank()] });
    const user = currentUser();
    return this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      if ((await this.billing.schoolOf(enrolmentId)) !== schoolId) throw new NotFoundException('enrolment', enrolmentId);
      const ref = await this.billing.recordDeskPayment(enrolmentId, schoolId, await this.billing.studentOf(enrolmentId), b.amount, b.method!, b.label ?? 'Payment at desk', user.userId);
      return { ref };
    });
  }

  /** Refund or reverse a received payment (owner or accountant); `reopen` (default true): the amount is owed again. */
  @Post('schools/:schoolId/payments/:paymentId/refund')
  async refund(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const paymentId = pathUuid(req, 'paymentId');
    const b = readBody(req, { reason: F.string(), reopen: F.booleanObj() });
    return this.db.tx(async () => this.billing.refund(currentUser(), schoolId, paymentId, b.reason, b.reopen !== false));
  }
}

/** Student pays an instalment online. */
@Controller()
export class PaymentController {
  constructor(
    private readonly db: Db,
    private readonly billing: BillingService,
    private readonly gateway: PaymentGateway,
  ) {}

  /** Start paying part of my balance; returns how to check out */
  @Post('me/payments')
  @HttpCode(201)
  async start(@Req() req: Request) {
    const b = readBody(req, { enrolmentId: F.uuid(), amount: F.decimal(), label: F.string() });
    validate(b, { enrolmentId: [V.notNull()], amount: [V.notNull(), positive] });
    const user = currentUser();
    return this.db.tx(async () => {
      const studentId = user.requireStudent();
      if ((await this.billing.studentOf(b.enrolmentId!)) !== studentId) throw new NotFoundException('enrolment', b.enrolmentId);
      return this.billing.startOnlinePayment(b.enrolmentId!, await this.billing.schoolOf(b.enrolmentId!), studentId, b.amount, b.label ?? 'Instalment');
    });
  }

  /** Local gateway only: confirm the in-app checkout (no PayHere credentials yet) */
  @Post('me/payments/:paymentId/complete-local')
  async completeLocal(@Req() req: Request) {
    const paymentId = pathUuid(req, 'paymentId');
    const b = readBody(req, { method: F.string() });
    validate(b, { method: [V.notBlank()] });
    const user = currentUser();
    return this.db.tx(async () => {
      if (this.gateway.name() !== LocalGateway.NAME) throw new ForbiddenException('Payments go through PayHere in this environment.');
      const p = await this.billing.payment(paymentId);
      if (p.studentId !== user.requireStudent()) throw new NotFoundException('payment', paymentId);
      const received = await this.billing.complete(paymentId, b.method, 'LOCAL-' + paymentId);
      return { paymentId: received.paymentId, ref: received.ref, amount: Number(received.amount.toFixed()) };
    });
  }
}

@Controller()
export class OverdueReminderController {
  constructor(
    private readonly billing: BillingService,
    private readonly learners: Learners,
    private readonly schools: SchoolDirectory,
    private readonly sms: Notifier,
    private readonly zone: BusinessZone,
    private readonly clock: AppClock,
  ) {}

  /** Payments page "Remind N overdue": one SMS per student, with their total overdue amount. */
  @Post('schools/:schoolId/payments/reminders')
  async remind(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const user = currentUser();
    user.requireSchool(schoolId, Roles.OFFICE);
    const school = (await this.schools.byId(schoolId))?.name ?? 'Your driving school';
    const overdue = new Map<string, Decimal>();
    for (const r of await this.billing.rowsForSchool(schoolId)) {
      if (r.status === 'overdue') overdue.set(r.studentId, (overdue.get(r.studentId) ?? new Decimal(0)).plus(r.amount!));
    }
    let sent = 0;
    const today = this.zone.dateOf(this.clock.instant());
    for (const [studentId, amount] of overdue) {
      const student = await this.learners.byId(studentId);
      if (!student) continue;
      const phone = PhoneNumbers.normalizeMobile(student.phone);
      if (phone === null) continue;
      const outcome = await this.sms.sms(
        Sms.to(phone, 'payment.overdue').withLocale(student.language).param('school', school).param('amount', amount).school(schoolId).withKind('SCHOOL').user(student.userId).dedupe(`overdue-manual:${student.id}:${today.toString()}`),
      );
      if (outcome === 'QUEUED') sent++;
    }
    return { sent };
  }
}

/**
 * Overdue instalments. "Overdue" is never stored, so this job only reminds: one SMS the day after
 * the due date and one a week later, between 09:00 and 19:00.
 */
@Injectable()
export class OverdueReminderJob implements ScheduledJob, OnModuleInit {
  constructor(
    private readonly billing: BillingService,
    private readonly schools: SchoolDirectory,
    private readonly learners: Learners,
    private readonly notifier: Notifier,
    private readonly scheduler: JobScheduler,
    private readonly zone: BusinessZone,
  ) {}

  onModuleInit() {
    this.scheduler.register(this, '0 10 9-19 * * *');
  }

  name() {
    return 'overdue-reminders';
  }

  async run(now: Instant): Promise<number> {
    const today = this.zone.dateOf(now);
    let queued = 0;
    for (const school of await this.schools.activeSchools()) {
      for (const r of await this.billing.rowsForSchool(school.id)) {
        if (r.status !== 'overdue') continue;
        const due = this.zone.dateOf(r.date);
        const late = due.until(today, ChronoUnit.DAYS);
        const step = late >= 7 ? 7 : 1;
        if (late >= 14) continue; // two reminders are enough; the school follows up from the payments page
        const student = await this.learners.byId(r.studentId);
        const phone = student == null ? null : PhoneNumbers.normalizeMobile(student.phone);
        if (phone === null || student == null) continue;
        const outcome = await this.notifier.sms(
          Sms.to(phone, 'payment.overdue.auto')
            .withLocale(student.language)
            .param('school', school.name)
            .param('label', r.label)
            .param('amount', new Decimal(r.amount!))
            .param('due', due)
            .school(school.id)
            .user(student.userId)
            .withKind('REMINDER')
            .dedupe(`overdue:${r.id}:${step}`)
            .notice({ audience: 'student', ownerId: r.studentId, kind: 'payment', tone: 'error', title: 'notice.payment.overdue' }),
        );
        if (outcome === 'QUEUED') queued++;
      }
    }
    return queued;
  }
}

/**
 * PayHere server-to-server notification (notify_url). Every call is stored in gateway_notification;
 * only correctly signed ones change a payment. status_code: 2 success, 0 pending, -1 cancelled,
 * -2 failed, -3 charged back.
 */
@Controller()
export class PayHereWebhookController {
  private readonly log = new Logger('PayHereWebhookController');

  constructor(
    private readonly db: Db,
    private readonly gateway: PaymentGateway,
    private readonly billing: BillingService,
    private readonly clock: AppClock,
  ) {}

  /** PayHere notify_url */
  @Post('webhooks/payhere')
  async notify(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const ct = String(req.headers['content-type'] ?? '').toLowerCase();
    if (!ct.startsWith('application/x-www-form-urlencoded')) {
      const shown = req.headers['content-type'] ? String(req.headers['content-type']) : 'application/octet-stream';
      throw new FrameworkException(415, `Content-Type '${shown}' is not supported.`, { Accept: 'application/x-www-form-urlencoded' });
    }
    const payhere = this.gateway as PayHereGateway;
    const p = formParams(req);
    return this.db.tx(async () => {
      const ok = payhere.validNotification(p);
      await this.db.update("INSERT INTO gateway_notification (id, provider, order_id, payload, signature_ok, received_at) VALUES (?::uuid, 'payhere', ?, ?::jsonb, ?, ?)", [
        uuid4(),
        p.get('order_id') ?? null,
        writeJson(p),
        ok,
        this.clock.instant(),
      ]);
      if (!ok) {
        this.log.warn(`Rejected PayHere notification with a bad signature for order ${p.get('order_id')}`);
        res.status(400);
        return undefined;
      }
      const paymentId = javaUuidFromString(p.get('order_id') ?? '');
      if (paymentId === null) throw new Error(`Invalid UUID string: ${p.get('order_id')}`);
      switch (p.get('status_code') ?? '') {
        case '2':
          await this.billing.complete(paymentId, PayHereGateway.method(p.get('method')), p.get('payment_id') ?? null);
          break;
        case '-1':
        case '-2':
          await this.billing.fail(paymentId);
          break;
        default:
          this.log.log(`PayHere status ${p.get('status_code')} for ${paymentId}: no change`);
      }
      return undefined;
    });
  }
}
