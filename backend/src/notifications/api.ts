/**
 * Notifications: the SMS outbox (written in the caller's transaction, sent after commit with
 * retries), templates in English, Sinhala and Tamil, and per-user reminder preferences.
 * Public API for other modules.
 */
import type { Instant } from '@js-joda/core';

/** See the schema notes for what each kind is allowed to do. */
export type SmsKind = 'TRANSACTIONAL' | 'REMINDER' | 'SCHOOL' | 'STAFF';

/** A translatable fragment, looked up in the same template files. */
export class Phrase {
  constructor(readonly key: string) {}
}

/**
 * One SMS to queue. The text comes from a template (`templates_<locale>.properties`) filled with
 * the params: Decimal values print as rupee amounts, Instant / LocalDate in Asia/Colombo in the
 * message's language, and a {@link Phrase} is itself looked up in the templates.
 */
export class Sms {
  private constructor(
    readonly phone: string,
    readonly template: string,
    readonly locale: string,
    readonly params: ReadonlyMap<string, unknown>,
    readonly kind: SmsKind,
    readonly schoolId: string | null,
    readonly userId: string | null,
    readonly dedupeKey: string | null,
    readonly sendAfter: Instant | null,
  ) {}

  static to(phoneE164: string, template: string): Sms {
    return new Sms(phoneE164, template, 'en', new Map(), 'TRANSACTIONAL', null, null, null, null);
  }

  private with(p: Partial<Pick<Sms, 'locale' | 'params' | 'kind' | 'schoolId' | 'userId' | 'dedupeKey' | 'sendAfter'>>): Sms {
    return new Sms(
      this.phone,
      this.template,
      p.locale ?? this.locale,
      p.params ?? this.params,
      p.kind ?? this.kind,
      p.schoolId !== undefined ? p.schoolId : this.schoolId,
      p.userId !== undefined ? p.userId : this.userId,
      p.dedupeKey !== undefined ? p.dedupeKey : this.dedupeKey,
      p.sendAfter !== undefined ? p.sendAfter : this.sendAfter,
    );
  }

  withLocale(l: string | null): Sms {
    return this.with({ locale: l == null ? 'en' : l });
  }

  /** Map.copyOf refuses null values: so does this (a Java NullPointerException, a 500). */
  param(key: string, value: unknown): Sms {
    if (value == null) throw new TypeError(`SMS parameter '${key}' is null`);
    const p = new Map(this.params);
    p.set(key, value);
    return this.with({ params: p });
  }

  withKind(k: SmsKind): Sms {
    return this.with({ kind: k });
  }

  /** The school the message is sent for (allowance, admin usage figures). */
  school(id: string | null): Sms {
    return this.with({ schoolId: id });
  }

  /** The recipient's account, if they have one (their SMS reminder preference). */
  user(id: string | null): Sms {
    return this.with({ userId: id });
  }

  /** A message with the same key is never queued twice (reminder jobs rely on this). */
  dedupe(key: string): Sms {
    return this.with({ dedupeKey: key });
  }

  after(t: Instant): Sms {
    return this.with({ sendAfter: t });
  }
}

export type Outcome =
  /** Will be sent. */
  | 'QUEUED'
  /** Same dedupe key queued before: nothing new. */
  | 'DUPLICATE'
  /** Recorded but not sent: the person turned SMS reminders off. */
  | 'OPTED_OUT'
  /** Recorded but not sent: the school used its plan's SMS for this month. */
  | 'OVER_ALLOWANCE';

/**
 * Queues messages in `notification_outbox` inside the caller's transaction (so a rolled-back
 * booking sends nothing); the dispatcher sends them right after commit, with retries.
 */
export abstract class Notifier {
  abstract sms(message: Sms): Promise<Outcome>;
}

export interface Prefs {
  sms: boolean;
  whatsapp: boolean;
}

/** A person's reminder choices (student profile page). Accounts without a saved choice get SMS reminders. */
export abstract class NotificationPrefs {
  abstract of(userId: string): Promise<Prefs>;
  /** Removes everything stored for the account (account deletion). */
  abstract forget(userId: string): Promise<void>;
}

/** SMS volumes for the admin overview. */
export abstract class SmsUsage {
  /** Messages delivered (or queued for delivery) in [from, to), all schools, all kinds. */
  abstract sentBetween(from: Instant, to: Instant): Promise<number>;
}
