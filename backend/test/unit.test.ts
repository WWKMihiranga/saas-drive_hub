/**
 * Ports of the Java unit tests that need no database: PayHereSignatureTests, RateLimitFilterTests,
 * NotificationTemplatesTests, SlotRulesTests.
 */
import { describe, expect, it } from 'vitest';
import { Clock, Instant, LocalDate, LocalTime, ZoneId, ZoneOffset } from '@js-joda/core';
import '@js-joda/timezone';
import { Decimal } from 'decimal.js';
import { PayHereGateway, md5 } from '../src/billing/internal/billing.service.js';
import { RateLimiter } from '../src/shared/web/rate-limit.js';
import { AppClock, BusinessZone } from '../src/shared/time/time.js';
import { LOCALES, PLACEHOLDER, Templates } from '../src/notifications/internal/templates.js';
import { Phrase } from '../src/notifications/api.js';
import { Thresholds } from '../src/shared/jobs/jobs.js';
import { check, type Busy, type Car, type LearnerFacts, type Lesson } from '../src/scheduling/internal/slot-rules.js';
import { uuid4 } from '../src/shared/persistence/uuid.js';

describe('PayHere signatures', () => {
  const gateway = new PayHereGateway({ merchantId: '1211149', merchantSecret: 'secret-xyz', sandbox: true, returnUrl: 'r', cancelUrl: 'c', notifyUrl: 'n' });

  it('checkout hash matches the documented formula', () => {
    const expected = md5('1211149' + 'order-1' + '13000.00' + 'LKR' + md5('secret-xyz'));
    const hash = PayHereGateway.checkoutHash('1211149', 'order-1', PayHereGateway.format(new Decimal('13000')), 'LKR', 'secret-xyz');
    expect(hash).toBe(expected);
    expect(hash).toMatch(/^[0-9A-F]{32}$/);
  });

  it('accepts only correctly signed notifications', () => {
    const p = new Map(Object.entries({ merchant_id: '1211149', order_id: 'order-1', payhere_amount: '13000.00', payhere_currency: 'LKR', status_code: '2' }));
    p.set('md5sig', md5('1211149order-113000.00LKR2' + md5('secret-xyz')));
    expect(gateway.validNotification(p)).toBe(true);
    p.set('payhere_amount', '1.00');
    expect(gateway.validNotification(p)).toBe(false);
  });

  it('maps PayHere methods', () => {
    expect(PayHereGateway.method('VISA')).toBe('card');
    expect(PayHereGateway.method('EZCASH')).toBe('ezcash');
  });
});

describe('rate limit filter', () => {
  const clock = new AppClock(Clock.fixed(Instant.parse('2026-11-17T10:00:10Z'), ZoneOffset.UTC));
  const filter = new RateLimiter({ enabled: true, authPerMinute: 3, publicWritesPerMinute: 2, apiPerMinute: 100, trustForwardedFor: false }, '/api/v1', clock);
  const mw = filter.middleware();

  function call(method: string, uri: string, ip: string) {
    const res = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      body: '',
      status(s: number) {
        this.statusCode = s;
        return this;
      },
      setHeader(k: string, v: string) {
        this.headers[k.toLowerCase()] = v;
      },
      end(b: Buffer) {
        this.body = b.toString();
      },
    };
    const req = { method, originalUrl: uri, url: uri, headers: {}, socket: { remoteAddress: ip } };
    mw(req as never, res as never, () => {});
    return res;
  }

  it('sign-in attempts are limited per address with Retry-After', () => {
    for (let i = 0; i < 3; i++) expect(call('POST', '/api/v1/auth/otp/request', '10.0.0.1').statusCode).toBe(200);
    const blocked = call('POST', '/api/v1/auth/otp/request', '10.0.0.1');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBe('50');
    expect(blocked.body).toContain('"code":"rate-limited"');
    expect(call('POST', '/api/v1/auth/otp/request', '10.0.0.2').statusCode).toBe(200);
    expect(call('GET', '/api/v1/auth/me', '10.0.0.1').statusCode).toBe(200);
  });

  it('public forms have their own tighter limit', () => {
    expect(call('POST', '/api/v1/public/leads', '10.0.0.9').statusCode).toBe(200);
    expect(call('POST', '/api/v1/public/leads', '10.0.0.9').statusCode).toBe(200);
    expect(call('POST', '/api/v1/public/leads', '10.0.0.9').statusCode).toBe(429);
    expect(call('GET', '/api/v1/public/schools', '10.0.0.9').statusCode).toBe(200);
  });

  it('the window resets each minute', () => {
    const t = Instant.parse('2026-11-17T10:00:00Z').toEpochMilli();
    expect(filter.hit('k', 1, t)).toBe(0);
    expect(filter.hit('k', 1, t + 30_000)).toBe(30);
    expect(filter.hit('k', 1, t + 60_000)).toBe(0);
  });
});

describe('notification templates', () => {
  const templates = new Templates(new BusinessZone('Asia/Colombo'));
  const placeholders = (s: string) => new Set([...s.matchAll(new RegExp(PLACEHOLDER.source, 'g'))].map((m) => m[1]).sort());

  it('every template exists in all three languages with the same placeholders', () => {
    const en = templates.keys('en');
    for (const k of ['auth.otp', 'payment.receipt', 'lesson.reminder.24h', 'deadline.permit', 'alert.vehicle-document.expired']) expect(en.has(k)).toBe(true);
    for (const locale of LOCALES) {
      expect([...templates.keys(locale)].sort(), locale).toEqual([...en].sort());
      for (const key of en) expect(placeholders(templates.raw(key, locale)), `${locale} ${key}`).toEqual(placeholders(templates.raw(key, 'en')));
    }
  });

  it('renders amounts, dates and phrases in the message language', () => {
    const lesson = Instant.parse('2026-11-18T02:30:00Z');
    expect(templates.render('lesson.reminder.24h', 'en', new Map<string, unknown>([['school', 'Lanka Drive'], ['when', lesson], ['instructor', 'Chandani'], ['cutoff', 12]]))).toBe(
      'Lanka Drive: reminder, your lesson is on Wed 18 Nov, 08:00 with Chandani. To cancel free, do it at least 12 hours before.',
    );
    const si = templates.render('payment.receipt', 'si', new Map<string, unknown>([['ref', 'R-1'], ['amount', new Decimal('12500.00')], ['school', 'LDA']]));
    expect(si).toContain('12,500');
    expect(si).toContain('R-1');
    expect(si.startsWith('රිසිට්පත')).toBe(true);
    expect(templates.render('enrolment.reminder.step', 'ta', new Map<string, unknown>([['school', 'LDA'], ['step', new Phrase('step.trial')], ['phone', '011']]))).toContain('DMT செயல்முறைத் தேர்வு');
    expect(templates.render('deadline.permit', 'en', new Map<string, unknown>([['school', 'LDA'], ['date', LocalDate.of(2026, 12, 1)], ['days', 14]]))).toContain('1 Dec 2026 (14 days)');
  });

  it('a missing parameter is a bug, not a blank SMS', () => {
    expect(() => templates.render('payment.receipt', 'en', new Map([['ref', 'R-1']]))).toThrow(/\{amount}/);
    expect(() => templates.render('no.such.template', 'en', new Map())).toThrow(/Unknown/);
  });

  it('reminder steps pick the step a date is in', () => {
    const steps = [30, 14, 3];
    expect(Thresholds.step(31, ...steps)).toBeNull();
    expect(Thresholds.step(30, ...steps)).toBe(30);
    expect(Thresholds.step(15, ...steps)).toBe(30);
    expect(Thresholds.step(10, ...steps)).toBe(14);
    expect(Thresholds.step(0, ...steps)).toBe(3);
    expect(Thresholds.step(-1, ...steps)).toBeNull();
  });
});

describe('slot rules', () => {
  const Z = ZoneId.of('Asia/Colombo');
  const NOW = LocalDate.of(2026, 11, 16).atTime(LocalTime.of(9, 0)).atZone(Z).toInstant();
  const [INS, VEH, STU, OTHER] = [uuid4(), uuid4(), uuid4(), uuid4()];
  const lesson = (d: LocalDate, h: number): Lesson => {
    const s = d.atTime(LocalTime.of(h, 0)).atZone(Z).toInstant();
    return { start: s, end: s.plusSeconds(3600), day: d };
  };
  const LEARNER: LearnerFacts = { studentId: STU, permitDate: LocalDate.of(2026, 9, 1), balance: new Decimal(10_000) };
  const TEACHER = { id: INS, licenceExpiry: LocalDate.of(2027, 9, 15) };
  const car = (cls: 'A' | 'B', transmission: string, status: string, revenue: LocalDate, insurance: LocalDate): Car => ({ id: VEH, cls: cls as Car['cls'], transmission, status, revenueExpiry: revenue, insuranceExpiry: insurance });
  const VITZ = car('B', 'auto', 'active', LocalDate.of(2027, 6, 30), LocalDate.of(2027, 5, 20));
  const busy = (status: string, start: Instant, end: Instant, i: string, v: string, s: string): Busy => ({ eventId: uuid4(), status, start, end, instructorId: i, vehicleId: v, studentId: s });
  const run = (l: Lesson, learner: LearnerFacts, c: Car, b: Busy[], hours: string | null) => check(l, learner, { cls: 'B' as Car['cls'], transmission: 'auto' }, TEACHER, c, b, NOW, new Decimal(25_000), null, hours);
  const day = LocalDate.of(2026, 11, 18);

  it('accepts a free future slot', () => expect(run(lesson(day, 10), LEARNER, VITZ, [], null)).toEqual([]));

  it('rejects a slot that clashes with the instructor', () => {
    const l = lesson(day, 10);
    expect(run(l, LEARNER, VITZ, [busy('scheduled', l.start.plusSeconds(1800), l.end.plusSeconds(1800), INS, OTHER, OTHER)], null)).toEqual(['instructor_busy']);
  });

  it('ignores cancelled events and touching slots', () => {
    const l = lesson(day, 10);
    expect(run(l, LEARNER, VITZ, [busy('cancelled', l.start, l.end, INS, VEH, STU), busy('scheduled', l.start.minusSeconds(3600), l.start, INS, VEH, STU)], null)).toEqual([]);
  });

  it('rejects a past slot and a wrong vehicle class', () => {
    const bike = car('A', 'manual', 'active', LocalDate.of(2027, 8, 31), LocalDate.of(2027, 8, 10));
    const p = run(lesson(LocalDate.of(2026, 11, 15), 10), LEARNER, bike, [], null);
    expect(p).toContain('past');
    expect(p).toContain('vehicle_class');
  });

  it('permit, balance, documents, maintenance and hours', () => {
    const noPermit: LearnerFacts = { studentId: STU, permitDate: null, balance: new Decimal(30_000) };
    const tired = car('B', 'auto', 'maintenance', LocalDate.of(2026, 11, 17), LocalDate.of(2027, 1, 1));
    expect(run(lesson(day, 10), noPermit, tired, [], 'instructor_unavailable')).toEqual(['no_permit', 'maintenance', 'vehicle_docs', 'balance', 'instructor_unavailable']);
  });

  it('a document is valid on its expiry day', () => {
    expect(run(lesson(day, 10), LEARNER, car('B', 'auto', 'active', day, day), [], null)).toEqual([]);
  });
});
