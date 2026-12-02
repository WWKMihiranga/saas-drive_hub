import type { Decimal } from 'decimal.js';
import { BaseEntity, baseProperties } from '../../shared/persistence/base-entity.js';
import type { LeadView, PlanView } from '../api.js';
import { defineEntity, Col } from '../../shared/persistence/entity.js';

export class Plan extends BaseEntity {
  code!: string;
  name!: string;
  price!: Decimal;
  maxStudents!: number | null;
  smsPerMonth!: number;
  maxBranches!: number | null;

  /** Admin Plans page. `null` limits are unlimited. */
  update(name: string, price: Decimal, maxStudents: number | null, smsPerMonth: number, maxBranches: number | null) {
    this.name = name;
    this.price = price;
    this.maxStudents = maxStudents;
    this.smsPerMonth = smsPerMonth;
    this.maxBranches = maxBranches;
  }

  toView(): PlanView {
    return { id: this.id, code: this.code, name: this.name, price: this.price, maxStudents: this.maxStudents, smsPerMonth: this.smsPerMonth, maxBranches: this.maxBranches };
  }
}

export const PlanSchema = defineEntity(Plan, 'plan', {
  ...baseProperties(),
  code: Col.plain,
  name: Col.plain,
  price: Col.decimal,
  maxStudents: Col.plain,
  smsPerMonth: Col.plain,
  maxBranches: Col.plain,
});

/** A "Book a demo" request from the For Schools page. */
export class SalesLead extends BaseEntity {
  name: string;
  school: string;
  phone: string;
  town: string;
  status = 'new';
  note: string | null = null;

  constructor(name: string, school: string, phone: string, town: string) {
    super();
    this.name = name;
    this.school = school;
    this.phone = phone;
    this.town = town;
  }

  /** Admin follow-up: new, contacted, converted (they registered) or closed. */
  followUp(status: string, note: string | null) {
    this.status = status;
    this.note = note;
  }

  toView(): LeadView {
    return { id: this.id, name: this.name, school: this.school, phone: this.phone, town: this.town, createdAt: this.createdAt, status: this.status, note: this.note };
  }
}

export const SalesLeadSchema = defineEntity(SalesLead, 'salesLead', {
  ...baseProperties(),
  name: Col.plain,
  school: Col.plain,
  phone: Col.plain,
  town: Col.plain,
  status: Col.plain,
  note: Col.plain,
});
