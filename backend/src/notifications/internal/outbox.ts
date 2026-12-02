import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Duration, type Instant } from '@js-joda/core';
import { Db } from '../../shared/persistence/db.js';
import { AppClock, BusinessZone } from '../../shared/time/time.js';
import { uuid4 } from '../../shared/persistence/uuid.js';
import { writeJson } from '../../shared/json.js';
import { CONFIG } from '../../shared/config/token.js';
import type { AppConfig } from '../../shared/config/config.js';
import { RequestContext } from '../../shared/web/request-context.js';
import { SchoolDirectory } from '../../tenancy/api.js';
import { PlanDirectory } from '../../platform/api.js';
import { NotificationPrefs, Notifier, SmsUsage, type InAppNotice, type NoticeSpec, type Outcome, type Prefs, type Sms } from '../api.js';
import { LOCALES, Templates } from './templates.js';

/**
 * Delivers one rendered SMS. Throw to have the dispatcher retry later. Implementations: `log` (now);
 * a provider adapter (e.g. Notify.lk, Dialog) once a contract exists, selected with drivehub.sms.gateway.
 */
export abstract class SmsGateway {
  abstract deliver(phoneE164: string, text: string): Promise<void>;
}

/**
 * Stand-in until an SMS provider is contracted: "delivers" by writing to the log. The outbox row is
 * then marked sent, so the local inbox page (/api/v1/dev/inbox) shows it.
 */
@Injectable()
export class LogSmsGateway extends SmsGateway {
  private readonly log = new Logger('drivehub.sms');
  async deliver(phone: string, text: string): Promise<void> {
    this.log.log(`SMS to ${phone}: ${text}`);
  }
}

@Injectable()
export class JdbcNotificationPrefs extends NotificationPrefs {
  constructor(
    private readonly db: Db,
    private readonly clock: AppClock,
  ) {
    super();
  }

  async of(userId: string): Promise<Prefs> {
    const p = { sms: true, whatsapp: false }; // defaults: SMS reminders on, WhatsApp off
    const rows = await this.db.query<{ channel: string; enabled: boolean }>('SELECT channel, enabled FROM notification_pref WHERE user_id = ?::uuid', [userId]);
    for (const r of rows) {
      if (r.channel === 'sms') p.sms = r.enabled;
      else if (r.channel === 'whatsapp') p.whatsapp = r.enabled;
    }
    return p;
  }

  async save(userId: string, prefs: Prefs): Promise<void> {
    await this.db.tx(async () => {
      const now = this.clock.instant();
      for (const [channel, enabled] of [['sms', prefs.sms], ['whatsapp', prefs.whatsapp]] as const) {
        await this.db.update(
          `INSERT INTO notification_pref (user_id, channel, enabled, updated_at) VALUES (?::uuid, ?, ?, ?)
           ON CONFLICT (user_id, channel) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = EXCLUDED.updated_at`,
          [userId, channel, enabled, now],
        );
      }
    });
  }

  async forget(userId: string): Promise<void> {
    await this.db.tx(async () => {
      await this.db.update('DELETE FROM notification_pref WHERE user_id = ?::uuid', [userId]);
    });
  }
}

@Injectable()
export class JdbcSmsUsage extends SmsUsage {
  constructor(private readonly db: Db) {
    super();
  }

  async sentBetween(from: Instant, to: Instant): Promise<number> {
    const rows = await this.db.query<{ n: string }>(
      `SELECT COUNT(*) AS n FROM notification_outbox
       WHERE channel = 'sms' AND status IN ('queued', 'sent') AND created_at >= ? AND created_at < ?`,
      [from, to],
    );
    return Number(rows[0]?.n ?? 0);
  }
}

/**
 * A school's monthly SMS allowance comes from its plan (plan.sms_per_month, 0 = unlimited).
 * Everything sent for the school this month (Asia/Colombo) counts; only reminders and staff-sent
 * messages are held back once it is used up. Codes and receipts always go.
 */
@Injectable()
export class SmsAllowance {
  constructor(
    private readonly schools: SchoolDirectory,
    private readonly plans: PlanDirectory,
    private readonly db: Db,
    private readonly zone: BusinessZone,
  ) {}

  async exhausted(schoolId: string, now: Instant): Promise<boolean> {
    const school = await this.schools.byId(schoolId);
    const plan = school ? await this.plans.byId(school.planId) : null;
    const allowance = plan?.smsPerMonth ?? 0;
    if (allowance <= 0) return false;
    return (await this.usedThisMonth(schoolId, now)) >= allowance;
  }

  async usedThisMonth(schoolId: string, now: Instant): Promise<number> {
    const monthStart = this.zone.dateOf(now).withDayOfMonth(1).atStartOfDay(this.zone.id).toInstant();
    const rows = await this.db.query<{ n: string }>(
      `SELECT COUNT(*) AS n FROM notification_outbox
       WHERE school_id = ?::uuid AND created_at >= ? AND channel = 'sms' AND status IN ('queued', 'sent')`,
      [schoolId, monthStart],
    );
    return Number(rows[0]?.n ?? 0);
  }
}

/** Templates whose text holds a secret; blanked once sent unless drivehub.notifications.keep-sent-codes. */
const SECRET_TEMPLATES = new Set(['auth.otp']);

/**
 * Sends queued outbox rows. Woken right after a transaction that queued a message commits, and
 * also polls when background jobs are on (catches messages scheduled for later and retries). Rows
 * are claimed with FOR UPDATE SKIP LOCKED, so several instances never send the same row. A failed
 * send is retried after 1, 5 and 25 minutes, then marked `failed`.
 */
@Injectable()
export class OutboxDispatcher implements OnModuleInit, OnModuleDestroy {
  static readonly MAX_ATTEMPTS = 4;
  private static readonly BATCH = 50;
  private readonly log = new Logger('OutboxDispatcher');
  private wakeQueued = false;
  /** The single "sms-dispatch" worker: passes run one after another. */
  private chain: Promise<unknown> = Promise.resolve();
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;
  private readonly keepSentCodes: boolean;

  constructor(
    private readonly db: Db,
    private readonly gateway: SmsGateway,
    private readonly clock: AppClock,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {
    this.keepSentCodes = config.notifications.keepSentCodes;
  }

  onModuleInit() {
    // @Scheduled(fixedDelay = poll-interval, initialDelay = poll-interval), active with background jobs.
    if (this.config.jobs.enabled) this.schedule();
  }

  private schedule() {
    if (this.stopped) return;
    const ms = this.config.notifications.pollInterval.toMillis();
    this.timer = setTimeout(() => {
      void this.serial(() => this.dispatchSafely()).finally(() => this.schedule());
    }, ms);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  /** Coalesces wake-ups: at most one extra pass waits behind the running one. */
  wakeUp() {
    if (this.stopped || this.wakeQueued) return;
    this.wakeQueued = true;
    void this.serial(async () => {
      this.wakeQueued = false;
      await this.dispatchSafely();
    });
  }

  /** Resolves once every pass queued so far has finished (tests). */
  async idle(): Promise<void> {
    await this.chain;
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(() => RequestContext.detached(fn));
    this.chain = next.catch(() => undefined);
    return next;
  }

  private async dispatchSafely() {
    try {
      await this.dispatchNow(this.clock.instant());
    } catch (e) {
      this.log.error('SMS dispatch failed', e instanceof Error ? e.stack : String(e));
    }
  }

  /** Sends everything due at `now`; returns how many were sent. Serialised with the worker's passes. */
  dispatch(now: Instant): Promise<number> {
    return this.serial(() => this.dispatchNow(now));
  }

  private async dispatchNow(now: Instant): Promise<number> {
    let sent = 0;
    for (;;) {
      const n = await this.db.tx(() => this.batch(now));
      if (n < 0) return sent;
      sent += n;
    }
  }

  /** One batch; -1 when there was nothing left to claim. */
  private async batch(now: Instant): Promise<number> {
    const rows = await this.db.query<{ id: string; phone: string; text: string; attempts: number; template_key: string }>(
      `SELECT id, phone, params->>'text' AS text, attempts, template_key FROM notification_outbox
       WHERE status = 'queued' AND send_after <= ?
       ORDER BY send_after LIMIT ? FOR UPDATE SKIP LOCKED`,
      [now, OutboxDispatcher.BATCH],
    );
    if (rows.length === 0) return -1;
    let sent = 0;
    for (const r of rows) {
      const attempts = r.attempts + 1;
      try {
        await this.gateway.deliver(r.phone, r.text);
        await this.db.update("UPDATE notification_outbox SET status = 'sent', attempts = ?, sent_at = ?, last_error = NULL WHERE id = ?::uuid", [attempts, this.clock.instant(), r.id]);
        if (!this.keepSentCodes && SECRET_TEMPLATES.has(r.template_key)) {
          await this.db.update("UPDATE notification_outbox SET params = jsonb_set(params, '{text}', to_jsonb(?::text)) WHERE id = ?::uuid", [(r.text ?? 'null').replace(/\d{4,8}/g, '••••••'), r.id]);
        }
        sent++;
      } catch (e) {
        let error = String(e instanceof Error ? e.message : e);
        error = error.length > 500 ? error.substring(0, 500) : error;
        if (attempts >= OutboxDispatcher.MAX_ATTEMPTS) {
          await this.db.update("UPDATE notification_outbox SET status = 'failed', attempts = ?, last_error = ? WHERE id = ?::uuid", [attempts, error, r.id]);
          this.log.warn(`SMS to ${r.phone} failed for good: ${error}`);
        } else {
          const wait = Duration.ofMinutes(Math.pow(5, attempts - 1));
          await this.db.update('UPDATE notification_outbox SET attempts = ?, last_error = ?, send_after = ? WHERE id = ?::uuid', [attempts, error, now.plus(wait), r.id]);
        }
      }
    }
    return sent;
  }
}

/**
 * Renders the template and writes the outbox row in the caller's transaction. Reminders that the
 * person opted out of, or that exceed the school's allowance, are written as `skipped` with the
 * reason, so staff can see why nothing went out.
 */
@Injectable()
export class OutboxNotifier extends Notifier {
  constructor(
    private readonly db: Db,
    private readonly clock: AppClock,
    private readonly templates: Templates,
    private readonly prefs: JdbcNotificationPrefs,
    private readonly allowance: SmsAllowance,
    private readonly dispatcher: OutboxDispatcher,
  ) {
    super();
  }

  async sms(m: Sms): Promise<Outcome> {
    return this.db.tx(async () => {
      if (m.phone == null || m.phone.trim() === '') throw new Error('SMS needs a phone number');
      const now = this.clock.instant();
      const text = this.templates.render(m.template, m.locale, m.params);
      let outcome: Outcome = 'QUEUED';
      if (m.kind === 'REMINDER' && m.userId != null && !(await this.prefs.of(m.userId)).sms) outcome = 'OPTED_OUT';
      else if ((m.kind === 'REMINDER' || m.kind === 'SCHOOL') && m.schoolId != null && (await this.allowance.exhausted(m.schoolId, now))) outcome = 'OVER_ALLOWANCE';
      const status = outcome === 'QUEUED' ? 'queued' : 'skipped';
      const reason = outcome === 'OPTED_OUT' ? 'opted-out' : outcome === 'OVER_ALLOWANCE' ? 'over-allowance' : null;
      const sendAfter = m.sendAfter == null || m.sendAfter.isBefore(now) ? now : m.sendAfter;
      const params = new Map(m.params);
      params.delete('code'); // kept for audit, without secrets (the sign-in code)
      // ON CONFLICT instead of catching the duplicate key: in PostgreSQL a failed statement would
      // abort the caller's whole transaction.
      const inserted = await this.db.update(
        `INSERT INTO notification_outbox (id, user_id, phone, channel, kind, template_key, locale, params, status, attempts,
            last_error, send_after, dedupe_key, school_id, created_at)
         VALUES (?::uuid, ?::uuid, ?, 'sms', ?, ?, ?, ?::jsonb, ?, 0, ?, ?, ?, ?::uuid, ?)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [uuid4(), m.userId, m.phone, m.kind.toLowerCase(), m.template, LOCALES.includes(m.locale) ? m.locale : 'en', writeJson(new Map<string, unknown>([['text', text], ['params', params]])), status, reason, sendAfter, m.dedupeKey, m.schoolId, now],
      );
      if (m.inApp != null) await this.insertNotice(m.inApp, m.locale, text, m.dedupeKey == null ? null : `sms:${m.dedupeKey}`, now);
      if (inserted === 0) return 'DUPLICATE';
      if (outcome === 'QUEUED' && !sendAfter.isAfter(now)) this.db.afterCommit(() => this.dispatcher.wakeUp());
      return outcome;
    });
  }

  async notice(n: InAppNotice): Promise<boolean> {
    return this.db.tx(async () => this.insertNotice(n, n.locale, this.templates.render(n.template, n.locale, n.params), n.dedupeKey, this.clock.instant()));
  }

  /** One row in `notice`; ON CONFLICT so a repeated job run creates nothing (and aborts nothing). */
  private async insertNotice(spec: NoticeSpec, locale: string, body: string, dedupeKey: string | null, now: Instant): Promise<boolean> {
    const l = LOCALES.includes(locale) ? locale : 'en';
    const title = this.templates.render(spec.title, l, new Map());
    const inserted = await this.db.update(
      `INSERT INTO notice (id, audience, owner_id, kind, tone, title, body, dedupe_key, created_at)
       VALUES (?::uuid, ?, ?::uuid, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      [uuid4(), spec.audience, spec.ownerId, spec.kind, spec.tone, title.slice(0, 160), body.slice(0, 1000), dedupeKey, now],
    );
    return inserted > 0;
  }
}
