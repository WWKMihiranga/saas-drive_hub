/**
 * Billing: what is owed (instalments), what was received (payments) and how one pays the other.
 * Public API for other modules.
 */
import type { Instant, LocalDate } from '@js-joda/core';
import type { Decimal } from 'decimal.js';

export interface InstalmentPlan {
  label: string;
  amount: Decimal;
  dueDate: LocalDate;
}

/** How the browser should take the payment: `local` (complete in-app) or `payhere` (post a form). */
export interface Checkout {
  mode: string;
  actionUrl: string | null;
  fields: Map<string, string>;
}

export interface PaymentStart {
  paymentId: string;
  amount: number | null;
  ref: string;
  checkout: Checkout;
}

/**
 * One line in a payments list (frontend type: Payment). Received payments have status `paid` or
 * `refunded`; open instalments are `due` or `overdue` (derived from the due date in Asia/Colombo),
 * with ref "—" and the unpaid amount.
 */
export interface PaymentRow {
  id: string;
  enrolmentId: string;
  schoolId: string;
  studentId: string;
  amount: number | null;
  method: string | null;
  date: Instant;
  status: string;
  ref: string;
  label: string;
}

/** Published synchronously when a payment is confirmed, inside the same transaction. */
export class PaymentReceived {
  constructor(
    readonly paymentId: string,
    readonly enrolmentId: string,
    readonly schoolId: string,
    readonly studentId: string,
    readonly amount: Decimal,
    readonly method: string,
    readonly ref: string,
  ) {}
}

/** Published synchronously when the school refunds or reverses a payment, inside the same transaction. */
export class PaymentRefunded {
  constructor(
    readonly paymentId: string,
    readonly enrolmentId: string,
    readonly schoolId: string,
    readonly amount: Decimal,
    readonly ref: string,
  ) {}
}

export abstract class Billing {
  /** Creates the enrolment's instalments (deposit, balance...). */
  abstract openAccount(enrolmentId: string, schoolId: string, studentId: string, plan: InstalmentPlan[]): Promise<void>;
  /** A pending online payment for the student; completed by the gateway (or the local stand-in). */
  abstract startOnlinePayment(enrolmentId: string, schoolId: string, studentId: string, amount: Decimal | null, label: string): Promise<PaymentStart>;
  /** Cash, bank transfer or card at the desk: paid immediately. Returns the receipt number. */
  abstract recordDeskPayment(enrolmentId: string, schoolId: string, studentId: string, amount: Decimal | null, method: string, label: string, recordedBy: string | null): Promise<string>;
  /** Unpaid amount across the enrolment's open instalments. */
  abstract outstanding(enrolmentId: string): Promise<Decimal>;
  /** Rows in the frontend's Payment shape: received payments plus open instalments (due / overdue). */
  abstract rowsForSchool(schoolId: string): Promise<PaymentRow[]>;
  abstract rowsForEnrolments(enrolmentIds: Iterable<string>): Promise<PaymentRow[]>;
  /**
   * The enrolment's plan changed (new package, cancelled): every open instalment closes (a partly
   * paid one keeps what was paid) and, if `owed` is above zero, one "Balance" instalment of that
   * amount is due on `due`.
   */
  abstract rebalance(enrolmentId: string, schoolId: string, studentId: string, owed: Decimal, due: LocalDate): Promise<void>;
}
