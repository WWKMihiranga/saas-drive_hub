import type { LocalDate } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { BaseEntity, baseProperties } from '../../shared/persistence/base-entity.js';
import { markCollectionsLoaded, markDirty, takeWrites } from '../../shared/persistence/collections.js';
import type { CollectionOwner, CollectionWrite } from '../../shared/persistence/db.js';
import { isBlank, Money, strip } from '../../shared/domain/domain.js';
import { SKILL_KEYS, type EnrolmentView } from '../api.js';
import { defineEntity, Col } from '../../shared/persistence/entity.js';

export class Enrolment extends BaseEntity implements CollectionOwner {
  studentId!: string;
  schoolId!: string;
  packageId!: string;
  instructorId!: string;
  branchId!: string;
  instructorPreference!: string;
  status!: string;
  stage!: string;
  /** The stage the student joined at; earlier stages were done before enrolling. */
  startStage = 'medical';
  channel!: string;
  medicalDate!: LocalDate;
  writtenDate: LocalDate | null = null;
  writtenResult: string | null = null;
  writtenAttempts = 0;
  permitDate: LocalDate | null = null;
  trialDate: LocalDate | null = null;
  trialAttempts = 0;
  licensedDate: LocalDate | null = null;
  /** Heavy vehicle courses: the light licence held (B or B1) and its issue date. */
  priorCategory: string | null = null;
  priorLicenceDate: LocalDate | null = null;
  total!: Decimal;
  paid!: Decimal;
  lessonsTotal!: number;
  notes: string | null = null;
  /** enrolment_skill rows (skill_key -> score). */
  skills = new Map<string, number>();

  static create(studentId: string, schoolId: string, packageId: string, instructorId: string, branchId: string, preference: string, status: string, channel: string, medicalDate: LocalDate, total: Decimal, lessonsTotal: number): Enrolment {
    const e = new Enrolment();
    e.studentId = studentId;
    e.schoolId = schoolId;
    e.packageId = packageId;
    e.instructorId = instructorId;
    e.branchId = branchId;
    e.instructorPreference = preference;
    e.status = status;
    e.stage = 'medical';
    e.channel = channel;
    e.medicalDate = medicalDate;
    e.total = total;
    e.paid = new Decimal(0);
    e.lessonsTotal = lessonsTotal;
    e.skills = new Map(SKILL_KEYS.map((k) => [k, 0]));
    markCollectionsLoaded(e);
    markDirty(e, 'skills');
    return e;
  }

  /**
   * Stage-wise registration: the learner already did the earlier stages (checked by the service).
   * `written`: medical taken. `training` / `trial`: written test passed and learner's permit issued.
   * Returns what was recorded (for the stage_transition row).
   */
  startAt(stage: 'written' | 'training' | 'trial', medicalDate: LocalDate, permitDate: LocalDate | null): Map<string, unknown> {
    const patch = new Map<string, unknown>([['joinedAt', stage]]);
    this.stage = stage;
    this.startStage = stage;
    this.medicalDate = medicalDate;
    patch.set('medicalDate', medicalDate.toString());
    if (permitDate != null) {
      this.writtenDate = permitDate;
      this.writtenResult = 'pass';
      this.writtenAttempts = 1;
      this.permitDate = permitDate;
      patch.set('writtenDate', permitDate.toString());
      patch.set('permitDate', permitDate.toString());
    }
    return patch;
  }

  recordPriorLicence(category: string, date: LocalDate) {
    this.priorCategory = category;
    this.priorLicenceDate = date;
  }

  addPaid(amount: Decimal) {
    this.paid = Decimal.min(this.paid.plus(amount), this.total);
    if (this.status === 'pending') this.status = 'active'; // the deposit is in
  }

  /** A failed DMT written test: the attempt counts, the student stays at the written stage. */
  failWritten(on: LocalDate) {
    this.writtenDate = on;
    this.writtenResult = 'fail';
    this.writtenAttempts++;
  }

  /** A failed DMT trial: the attempt counts, the student stays at the trial stage. */
  failTrial(on: LocalDate) {
    this.trialDate = on;
    this.trialAttempts++;
  }

  /** The DMT trial date the school booked (shown on the licence journey). */
  bookTrial(on: LocalDate) {
    this.trialDate = on;
  }

  /** A refund or reversed payment: the money is no longer counted as paid. */
  subtractPaid(amount: Decimal) {
    this.paid = Decimal.max(this.paid.minus(amount), 0);
  }

  assignInstructor(instructorId: string, branchId: string) {
    this.instructorId = instructorId;
    this.branchId = branchId;
  }

  /** Moves to another of the school's packages: its price becomes the total, its lessons the allowance. */
  changePackage(packageId: string, total: Decimal, lessonsTotal: number) {
    this.packageId = packageId;
    this.total = total;
    this.lessonsTotal = lessonsTotal;
  }

  cancel(reason: string | null) {
    this.status = 'cancelled';
    if (reason != null && !isBlank(reason)) {
      this.notes = (this.notes == null || isBlank(this.notes) ? '' : this.notes + '\n') + 'Cancelled: ' + strip(reason);
    }
  }

  setSkills(next: Map<string, number>) {
    for (const [k, v] of next) this.skills.set(k, v);
    markDirty(this, 'skills');
  }

  /** Applies one step of the licence journey; returns what was recorded (for the audit row). */
  advance(to: string, today: LocalDate): Map<string, unknown> {
    const patch = new Map<string, unknown>();
    switch (to) {
      case 'written':
        this.medicalDate = today;
        patch.set('medicalDate', today.toString());
        break;
      case 'permit':
        this.writtenDate = today;
        this.writtenResult = 'pass';
        this.writtenAttempts++;
        this.permitDate = today;
        patch.set('writtenDate', today.toString());
        patch.set('writtenResult', 'pass');
        patch.set('permitDate', today.toString());
        break;
      case 'licensed':
        this.licensedDate = today;
        this.trialDate = today;
        this.trialAttempts++;
        this.status = 'completed';
        patch.set('licensedDate', today.toString());
        break;
      default:
        break;
    }
    this.stage = to;
    return patch;
  }

  takeCollectionWrites(): CollectionWrite[] {
    return takeWrites(this, {
      skills: () => ({ table: 'enrolment_skill', ownerColumn: 'enrolment_id', ownerId: this.id, columns: ['skill_key', 'score'], rows: [...this.skills.entries()] }),
    });
  }

  toView(): EnrolmentView {
    const s = new Map<string, number>();
    for (const k of SKILL_KEYS) s.set(k, this.skills.get(k) ?? 0);
    return {
      id: this.id,
      studentId: this.studentId,
      schoolId: this.schoolId,
      packageId: this.packageId,
      instructorId: this.instructorId,
      branchId: this.branchId,
      status: this.status,
      stage: this.stage,
      startStage: this.startStage,
      createdAt: this.createdAt,
      medicalDate: this.medicalDate,
      writtenDate: this.writtenDate,
      writtenResult: this.writtenResult,
      writtenAttempts: this.writtenAttempts,
      permitDate: this.permitDate,
      trialDate: this.trialDate,
      trialAttempts: this.trialAttempts,
      licensedDate: this.licensedDate,
      priorCategory: this.priorCategory,
      priorLicenceDate: this.priorLicenceDate,
      total: Money.forJson(this.total)!,
      paid: Money.forJson(this.paid)!,
      lessonsTotal: this.lessonsTotal,
      skills: s,
      notes: this.notes,
      instructorPreference: this.instructorPreference,
    };
  }
}

export const EnrolmentSchema = defineEntity(Enrolment, 'enrolment', {
  ...baseProperties(),
  studentId: Col.plain,
  schoolId: Col.plain,
  packageId: Col.plain,
  instructorId: Col.plain,
  branchId: Col.plain,
  instructorPreference: Col.plain,
  status: Col.plain,
  stage: Col.plain,
  startStage: Col.plain,
  channel: Col.plain,
  medicalDate: Col.date,
  writtenDate: Col.date,
  writtenResult: Col.plain,
  writtenAttempts: Col.plain,
  permitDate: Col.date,
  trialDate: Col.date,
  trialAttempts: Col.plain,
  licensedDate: Col.date,
  priorCategory: Col.plain,
  priorLicenceDate: Col.date,
  total: Col.decimal,
  paid: Col.decimal,
  lessonsTotal: Col.plain,
  notes: Col.plain,
});
