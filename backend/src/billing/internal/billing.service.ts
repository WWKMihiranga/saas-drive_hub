import { randomInt } from 'node:crypto';
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { LocalDate } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { Db } from '../../shared/persistence/db.js';
import { AppClock, BusinessZone } from '../../shared/time/time.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { Events } from '../../shared/events.js';
import { CONFIG } from '../../shared/config/token.js';
import type { AppConfig, PayHereProps } from '../../shared/config/config.js';
import { BusinessRuleException, ConflictException, InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { placeholders } from '../../shared/persistence/collections.js';
import { decimalFromDb } from '../../shared/persistence/types.js';
import { Money, PhoneNumbers, strip } from '../../shared/domain/domain.js';
import type { CurrentUser, Role } from '../../shared/security/current-user.js';
import { Learners, type StudentRecord } from '../../learners/api.js';
import { SchoolDirectory } from '../../tenancy/api.js';
import { Notifier, Sms } from '../../notifications/api.js';
import { Billing, PaymentReceived, PaymentRefunded, type Checkout, type InstalmentPlan, type PaymentRow, type PaymentStart } from '../api.js';
import { Instalment, Payment, InstalmentSchema, PaymentSchema } from './entities.js';

/** Starts a payment with a provider. Exactly one gateway is active (drivehub.payments.gateway). */
export abstract class PaymentGateway {
  abstract name(): string;
  abstract begin(payment: Payment, payer: StudentRecord, merchantName: string): Checkout;
}

/**
 * Stand-in until PayHere merchant credentials exist (and for local development): the frontend's
 * checkout screen collects the method and calls POST /me/payments/{id}/complete-local. No card data
 * is taken. Never enable in production.
 */
export class LocalGateway extends PaymentGateway {
  static readonly NAME = 'local';
  name() {
    return LocalGateway.NAME;
  }
  begin(): Checkout {
    return { mode: LocalGateway.NAME, actionUrl: null, fields: new Map() };
  }
}

/** PayHere hosted checkout (https://support.payhere.lk), drivehub.payments.gateway=payhere. */
export class PayHereGateway extends PaymentGateway {
  static readonly NAME = 'payhere';

  constructor(private readonly props: PayHereProps) {
    super();
  }

  name() {
    return PayHereGateway.NAME;
  }

  begin(payment: Payment, payer: StudentRecord, merchantName: string): Checkout {
    const amount = PayHereGateway.format(payment.amount);
    const f = new Map<string, string>();
    f.set('merchant_id', this.props.merchantId);
    f.set('return_url', this.props.returnUrl);
    f.set('cancel_url', this.props.cancelUrl);
    f.set('notify_url', this.props.notifyUrl);
    f.set('order_id', payment.id);
    f.set('items', `${payment.label} · ${merchantName}`);
    f.set('currency', 'LKR');
    f.set('amount', amount);
    const names = splitLimit(payer.name, 2);
    f.set('first_name', names[0]);
    f.set('last_name', names.length > 1 ? names[1] : '');
    f.set('email', payer.email == null ? '' : payer.email);
    f.set('phone', payer.phone);
    f.set('address', '');
    f.set('city', payer.town);
    f.set('country', 'Sri Lanka');
    f.set('hash', PayHereGateway.checkoutHash(this.props.merchantId, payment.id, amount, 'LKR', this.props.merchantSecret));
    return { mode: PayHereGateway.NAME, actionUrl: this.props.sandbox ? 'https://sandbox.payhere.lk/pay/checkout' : 'https://www.payhere.lk/pay/checkout', fields: f };
  }

  /** hash = UPPER(MD5(merchant_id + order_id + amount + currency + UPPER(MD5(secret)))) */
  static checkoutHash(merchantId: string, orderId: string, amount: string, currency: string, secret: string): string {
    return md5(merchantId + orderId + amount + currency + md5(secret));
  }

  /** md5sig = UPPER(MD5(merchant_id + order_id + payhere_amount + payhere_currency + status_code + UPPER(MD5(secret)))) */
  validNotification(p: Map<string, string>): boolean {
    const g = (k: string) => p.get(k) ?? '';
    const expected = md5(g('merchant_id') + g('order_id') + g('payhere_amount') + g('payhere_currency') + g('status_code') + md5(this.props.merchantSecret));
    return this.props.merchantId === p.get('merchant_id') && expected === g('md5sig').toUpperCase();
  }

  /** PayHere method codes to ours. */
  static method(payhereMethod: string | undefined): string {
    if (payhereMethod == null) return 'card';
    switch (payhereMethod.toUpperCase()) {
      case 'EZCASH':
        return 'ezcash';
      case 'LANKAQR':
      case 'QR':
        return 'lankaqr';
      case 'BANK':
      case 'HNB':
      case 'SAMPATH':
        return 'bank';
      default:
        return 'card';
    }
  }

  static format(amount: Decimal): string {
    return amount.toFixed(2, Decimal.ROUND_HALF_UP);
  }
}

export function md5(s: string): string {
  return createHash('md5').update(s, 'utf8').digest('hex').toUpperCase();
}

/** String#split("\\s+", limit) */
function splitLimit(s: string, limit: number): string[] {
  const parts: string[] = [];
  let rest = s;
  const ws = /[ \t\n\x0B\f\r]+/;
  while (parts.length < limit - 1) {
    const m = ws.exec(rest);
    if (!m) break;
    parts.push(rest.substring(0, m.index));
    rest = rest.substring(m.index + m[0].length);
  }
  parts.push(rest);
  return parts;
}

export function gatewayFor(config: AppConfig): PaymentGateway {
  if (config.payments.gateway === 'payhere') return new PayHereGateway(config.payments.payhere);
  if (config.payments.gateway === 'local') return new LocalGateway();
  throw new Error(`Unknown payment gateway '${config.payments.gateway}' (drivehub.payments.gateway: local or payhere)`);
}

export const DESK_METHODS = new Set(['cash', 'bank', 'card', 'lankaqr']);
export const ONLINE_METHODS = new Set(['card', 'lankaqr', 'ezcash']);
const RECEIVED = ['paid', 'refunded'];

@Injectable()
export class BillingService extends Billing {
  constructor(
    private readonly db: Db,
    private readonly gateway: PaymentGateway,
    private readonly learners: Learners,
    private readonly schools: SchoolDirectory,
    private readonly sms: Notifier,
    private readonly events: Events,
    private readonly audit: AuditTrail,
    private readonly zone: BusinessZone,
    private readonly clock: AppClock,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {
    super();
    void this.config;
  }

  private tx<T>(fn: () => Promise<T>) {
    return this.db.tx(fn);
  }

  async openAccount(enrolmentId: string, schoolId: string, studentId: string, plan: InstalmentPlan[]): Promise<void> {
    await this.tx(async () => {
      for (const p of plan) if (p.amount.gt(0)) this.db.persist(Instalment.create(enrolmentId, schoolId, studentId, p.label, p.amount, p.dueDate));
    });
  }

  /** Serialises payments on one enrolment so two can't spend the same balance. */
  private async lockByEnrolment(enrolmentId: string) {
    await this.db.query('SELECT id FROM instalment WHERE enrolment_id = ?::uuid FOR UPDATE', [enrolmentId]);
  }

  async startOnlinePayment(enrolmentId: string, schoolId: string, studentId: string, amount: Decimal | null, label: string): Promise<PaymentStart> {
    return this.tx(async () => {
      await this.lockByEnrolment(enrolmentId);
      await this.checkAmount(enrolmentId, amount);
      const p = this.db.persist(Payment.create(enrolmentId, schoolId, studentId, amount!, 'card', await this.newRef(schoolId), label));
      const payer = await this.learners.byId(studentId);
      if (!payer) throw new NotFoundException('student', studentId);
      const merchant = (await this.schools.byId(schoolId))?.name ?? 'DriveHub';
      return { paymentId: p.id, amount: Money.forJson(amount), ref: p.ref, checkout: this.gateway.begin(p, payer, merchant) };
    });
  }

  async recordDeskPayment(enrolmentId: string, schoolId: string, studentId: string, amount: Decimal | null, method: string, label: string, recordedBy: string | null): Promise<string> {
    return this.tx(async () => {
      if (!DESK_METHODS.has(method)) throw new InvalidParameterException('method', 'method must be cash, bank, card or lankaqr.');
      await this.lockByEnrolment(enrolmentId);
      await this.checkAmount(enrolmentId, amount);
      const p = this.db.persist(Payment.create(enrolmentId, schoolId, studentId, amount!, method, await this.newRef(schoolId), label));
      await this.settle(p, method, null, recordedBy);
      await this.audit.record('payment.desk', 'payment', p.id, schoolId, { amount, method, ref: p.ref });
      return p.ref;
    });
  }

  /** Gateway (or local stand-in) confirmed the payment. Idempotent: a second call changes nothing. */
  async complete(paymentId: string, method: string | null, gatewayRef: string | null): Promise<PaymentReceived> {
    return this.tx(async () => {
      const p = await this.db.repo(PaymentSchema).findUnique(paymentId);
      if (!p) throw new NotFoundException('payment', paymentId);
      if (!p.pending()) return new PaymentReceived(p.id, p.enrolmentId, p.schoolId, p.studentId, p.amount, p.method, p.ref);
      if (method == null || !ONLINE_METHODS.has(method)) throw new InvalidParameterException('method', 'method must be card, lankaqr or ezcash.');
      await this.lockByEnrolment(p.enrolmentId);
      if (p.amount.gt(await this.outstanding(p.enrolmentId))) {
        // The balance changed since checkout started (e.g. paid at the desk meanwhile).
        p.failed();
        throw new BusinessRuleException('amount-over-balance', 'This payment is more than the balance now due.');
      }
      return this.settle(p, method, gatewayRef, null);
    });
  }

  async fail(paymentId: string): Promise<void> {
    await this.tx(async () => {
      const p = await this.db.repo(PaymentSchema).findUnique(paymentId);
      if (p && p.pending()) p.failed();
    });
  }

  async payment(paymentId: string): Promise<Payment> {
    return this.tx(async () => {
      const p = await this.db.repo(PaymentSchema).findUnique(paymentId);
      if (!p) throw new NotFoundException('payment', paymentId);
      return p;
    });
  }

  private openOf(enrolmentId: string): Promise<Instalment[]> {
    return this.db.repo(InstalmentSchema).findMany({ where: { enrolmentId }, orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }] });
  }

  async rebalance(enrolmentId: string, schoolId: string, studentId: string, owed: Decimal, due: LocalDate): Promise<void> {
    await this.tx(async () => {
      const open = (await this.openOf(enrolmentId)).filter((i) => i.status === 'due');
      const paid = await this.allocated(open);
      for (const i of open) {
        const part = paid.get(i.id) ?? new Decimal(0);
        if (part.gt(0)) i.closeAt(part);
        else i.cancel();
      }
      if (owed.gt(0)) this.db.persist(Instalment.create(enrolmentId, schoolId, studentId, 'Balance', owed, due));
    });
  }

  /**
   * Refund or reverse a received payment (money given back, or a desk payment recorded by mistake).
   * Owner or accountant. With `reopen` the amount is owed again (a new instalment due in 30 days).
   */
  async refund(user: CurrentUser, schoolId: string, paymentId: string, reason: string | null, reopen: boolean): Promise<PaymentRow> {
    return this.tx(async () => {
      user.requireSchool(schoolId, new Set<Role>(['SCHOOL_OWNER', 'ACCOUNTANT']));
      const p = await this.db.repo(PaymentSchema).findUnique(paymentId);
      if (!p || p.schoolId !== schoolId) throw new NotFoundException('payment', paymentId);
      if (p.status !== 'paid') throw new ConflictException('not-refundable', 'Only a received payment can be refunded.');
      const why = reason == null ? '' : strip(reason);
      if (why === '' || why.length > 200) throw new InvalidParameterException('reason', 'Say why (up to 200 characters), for example “Recorded twice”.');
      p.refunded();
      if (reopen) this.db.persist(Instalment.create(p.enrolmentId, schoolId, p.studentId, 'Refunded ' + p.ref, p.amount, this.zone.dateOf(this.clock.instant()).plusDays(30)));
      await this.events.publish(new PaymentRefunded(p.id, p.enrolmentId, schoolId, p.amount, p.ref));
      await this.audit.record('payment.refund', 'payment', paymentId, schoolId, { ref: p.ref, amount: p.amount, reason: why, reopen });
      return { id: p.id, enrolmentId: p.enrolmentId, schoolId: p.schoolId, studentId: p.studentId, amount: Money.forJson(p.amount), method: p.method, date: p.paidAt!, status: p.status, ref: p.ref, label: p.label };
    });
  }

  async outstanding(enrolmentId: string): Promise<Decimal> {
    return this.tx(async () => {
      const open = (await this.openOf(enrolmentId)).filter((i) => i.status === 'due');
      const paid = await this.allocated(open);
      return open.reduce((sum, i) => sum.plus(i.amount.minus(paid.get(i.id) ?? 0)), new Decimal(0));
    });
  }

  /** Owner of the enrolment's account (for "is this the caller's enrolment"). */
  async studentOf(enrolmentId: string): Promise<string> {
    return this.tx(async () => {
      const first = (await this.openOf(enrolmentId))[0];
      if (!first) throw new NotFoundException('enrolment', enrolmentId);
      return first.studentId;
    });
  }

  async schoolOf(enrolmentId: string): Promise<string> {
    return this.tx(async () => {
      const first = (await this.openOf(enrolmentId))[0];
      if (!first) throw new NotFoundException('enrolment', enrolmentId);
      return first.schoolId;
    });
  }

  async rowsForSchool(schoolId: string): Promise<PaymentRow[]> {
    return this.db.tx(
      async () =>
        this.rows(
          // MySQL answered this from the unique (school_id, ref) index, so rows came in receipt-number
          // order; the stable sort by date below keeps that order for equal dates.
          // Byte order of the receipt number (ref COLLATE "C"); refs are ASCII, so JavaScript's code-unit order is the same.
          (await this.db.repo(PaymentSchema).findMany({ where: { schoolId, status: { in: RECEIVED } } })).sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0)),
          await this.db.repo(InstalmentSchema).findMany({ where: { schoolId, status: 'due' }, orderBy: [{ dueDate: 'asc' }, { id: 'asc' }] }),
        ),
      { readOnly: true },
    );
  }

  async rowsForEnrolments(enrolmentIds: Iterable<string>): Promise<PaymentRow[]> {
    const ids = [...enrolmentIds];
    if (ids.length === 0) return [];
    return this.db.tx(
      async () =>
        this.rows(
          await this.db.repo(PaymentSchema).findMany({ where: { enrolmentId: { in: ids }, status: { in: RECEIVED } }, orderBy: [{ enrolmentId: 'asc' }, { id: 'asc' }] }),
          await this.db.repo(InstalmentSchema).findMany({ where: { enrolmentId: { in: ids }, status: 'due' }, orderBy: [{ enrolmentId: 'asc' }, { dueDate: 'asc' }, { id: 'asc' }] }),
        ),
      { readOnly: true },
    );
  }

  /* ------------------------------------------------------------------ */

  private async settle(p: Payment, method: string, gatewayRef: string | null, recordedBy: string | null): Promise<PaymentReceived> {
    p.paid(method, gatewayRef, this.clock.instant(), recordedBy);
    const open = (await this.openOf(p.enrolmentId)).filter((i) => i.status === 'due');
    const already = await this.allocated(open);
    let remaining = p.amount;
    const settled: Instalment[] = [];
    for (const i of open) {
      if (remaining.lte(0)) break;
      const unpaid = i.amount.minus(already.get(i.id) ?? 0);
      const take = Decimal.min(unpaid, remaining);
      if (take.lte(0)) continue;
      await this.db.flush();
      await this.db.update('INSERT INTO payment_allocation (payment_id, instalment_id, amount) VALUES (?::uuid, ?::uuid, ?)', [p.id, i.id, take]);
      remaining = remaining.minus(take);
      if (take.eq(unpaid)) {
        i.markPaid();
        settled.push(i);
      }
    }
    // A payment that exactly settles one instalment takes its name ("Deposit", "Balance").
    if (settled.length === 1 && settled[0].amount.eq(p.amount)) p.relabel(settled[0].label);
    const received = new PaymentReceived(p.id, p.enrolmentId, p.schoolId, p.studentId, p.amount, method, p.ref);
    await this.events.publish(received);
    await this.receipt(p);
    return received;
  }

  private async receipt(p: Payment) {
    const s = await this.learners.byId(p.studentId);
    if (!s) return;
    const school = (await this.schools.byId(p.schoolId))?.name ?? 'your school';
    const phone = PhoneNumbers.normalizeMobile(s.phone);
    if (phone !== null) {
      await this.sms.sms(Sms.to(phone, 'payment.receipt').withLocale(s.language).param('ref', p.ref).param('amount', p.amount).param('school', school).school(p.schoolId).user(s.userId));
    }
  }

  private async checkAmount(enrolmentId: string, amount: Decimal | null) {
    if (amount == null || amount.lte(0)) throw new InvalidParameterException('amount', 'Enter an amount above zero.');
    const open = await this.outstanding(enrolmentId);
    if (amount.gt(open)) {
      throw new BusinessRuleException('amount-over-balance', `That's more than the balance of Rs ${new Decimal(Money.forJson(open)!).toFixed()}.`, { balance: Money.forJson(open) });
    }
  }

  private async allocated(list: Instalment[]): Promise<Map<string, Decimal>> {
    const sum = new Map<string, Decimal>();
    if (list.length === 0) return sum;
    const ids = list.map((i) => i.id);
    const rows = await this.db.query<{ instalment_id: string; amount: string }>(`SELECT instalment_id, amount FROM payment_allocation WHERE instalment_id IN (${placeholders(ids.length)})`, ids);
    for (const r of rows) sum.set(r.instalment_id, (sum.get(r.instalment_id) ?? new Decimal(0)).plus(decimalFromDb(r.amount)!));
    return sum;
  }

  private rows(received: Payment[], open: Instalment[]): Promise<PaymentRow[]> {
    return (async () => {
      const today = this.zone.dateOf(this.clock.instant());
      const out: PaymentRow[] = [];
      for (const p of received) {
        out.push({ id: p.id, enrolmentId: p.enrolmentId, schoolId: p.schoolId, studentId: p.studentId, amount: Money.forJson(p.amount), method: p.method, date: p.paidAt!, status: p.status, ref: p.ref, label: p.label });
      }
      const paid = await this.allocated(open);
      for (const i of open) {
        const unpaid = i.amount.minus(paid.get(i.id) ?? 0);
        if (unpaid.gt(0)) {
          out.push({
            id: i.id,
            enrolmentId: i.enrolmentId,
            schoolId: i.schoolId,
            studentId: i.studentId,
            amount: Money.forJson(unpaid),
            method: null,
            date: i.dueDate.atStartOfDay(this.zone.id).toInstant(),
            status: i.dueDate.isBefore(today) ? 'overdue' : 'due',
            ref: '—',
            label: i.label,
          });
        }
      }
      // Stable sort by date (List.sort / TimSort is stable too).
      return out.map((r, idx) => ({ r, idx })).sort((a, b) => a.r.date.compareTo(b.r.date) || a.idx - b.idx).map(({ r }) => r);
    })();
  }

  private async newRef(schoolId: string): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const ref = 'PH-' + (100000 + randomInt(900000));
      if ((await this.db.repo(PaymentSchema).count({ where: { schoolId, ref } })) === 0) return ref;
    }
    throw new Error('Could not allocate a receipt number');
  }
}

