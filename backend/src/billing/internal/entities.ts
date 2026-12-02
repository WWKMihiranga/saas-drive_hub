import type { Instant, LocalDate } from '@js-joda/core';
import type { Decimal } from 'decimal.js';
import { BaseEntity, baseProperties } from '../../shared/persistence/base-entity.js';
import { defineEntity, Col } from '../../shared/persistence/entity.js';

export class Instalment extends BaseEntity {
  enrolmentId!: string;
  schoolId!: string;
  studentId!: string;
  label!: string;
  amount!: Decimal;
  dueDate!: LocalDate;
  status!: string;

  static create(enrolmentId: string, schoolId: string, studentId: string, label: string, amount: Decimal, dueDate: LocalDate): Instalment {
    const i = new Instalment();
    i.enrolmentId = enrolmentId;
    i.schoolId = schoolId;
    i.studentId = studentId;
    i.label = label;
    i.amount = amount;
    i.dueDate = dueDate;
    i.status = 'due';
    return i;
  }

  markPaid() {
    this.status = 'paid';
  }

  /** No longer owed (package changed, enrolment cancelled). */
  cancel() {
    this.status = 'cancelled';
  }

  /** Partly paid when the plan changed: what was paid stays as a paid instalment of that amount. */
  closeAt(paidSoFar: Decimal) {
    this.amount = paidSoFar;
    this.status = 'paid';
  }
}

export const InstalmentSchema = defineEntity(Instalment, 'instalment', {
  ...baseProperties(),
  enrolmentId: Col.plain,
  schoolId: Col.plain,
  studentId: Col.plain,
  label: Col.plain,
  amount: Col.decimal,
  dueDate: Col.date,
  status: Col.plain,
});

export class Payment extends BaseEntity {
  enrolmentId!: string;
  schoolId!: string;
  studentId!: string;
  amount!: Decimal;
  method!: string;
  status!: string;
  ref!: string;
  gatewayRef: string | null = null;
  label!: string;
  recordedBy: string | null = null;
  paidAt: Instant | null = null;

  static create(enrolmentId: string, schoolId: string, studentId: string, amount: Decimal, method: string, ref: string, label: string): Payment {
    const p = new Payment();
    p.enrolmentId = enrolmentId;
    p.schoolId = schoolId;
    p.studentId = studentId;
    p.amount = amount;
    p.method = method;
    p.ref = ref;
    p.label = label;
    p.status = 'pending';
    return p;
  }

  paid(method: string, gatewayRef: string | null, at: Instant, recordedBy: string | null) {
    this.method = method;
    this.gatewayRef = gatewayRef;
    this.paidAt = at;
    this.recordedBy = recordedBy;
    this.status = 'paid';
  }

  refunded() {
    this.status = 'refunded';
  }

  failed() {
    this.status = 'failed';
  }

  relabel(label: string) {
    this.label = label;
  }

  pending(): boolean {
    return this.status === 'pending';
  }
}

export const PaymentSchema = defineEntity(Payment, 'payment', {
  ...baseProperties(),
  enrolmentId: Col.plain,
  schoolId: Col.plain,
  studentId: Col.plain,
  amount: Col.decimal,
  method: Col.plain,
  status: Col.plain,
  ref: Col.plain,
  gatewayRef: Col.plain,
  label: Col.plain,
  recordedBy: Col.plain,
  paidAt: Col.instant,
});
