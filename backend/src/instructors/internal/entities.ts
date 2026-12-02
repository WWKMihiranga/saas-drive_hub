import type { Instant, LocalDate, LocalTime } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { BaseEntity, baseProperties } from '../../shared/persistence/base-entity.js';
import { uuidv7 } from '../../shared/persistence/uuid.js';
import { markDirty, takeWrites } from '../../shared/persistence/collections.js';
import type { CollectionOwner, CollectionWrite } from '../../shared/persistence/db.js';
import type { VehicleClass } from '../../shared/domain/domain.js';
import type { InstructorView, LeaveView, PublicInstructor } from '../api.js';
import { defineEntity, Col } from '../../shared/persistence/entity.js';

/** Checked and normalised by InstructorAdminService. */
export interface InstructorDetails {
  branchId: string | null;
  name: string | null;
  gender: string | null;
  phoneE164: string | null;
  licenceNo: string | null;
  licenceExpiry: LocalDate | null;
  years: number;
  languages: (string | null)[] | null;
  classes: (VehicleClass | null)[] | null;
}

export class Instructor extends BaseEntity implements CollectionOwner {
  schoolId!: string;
  branchId!: string;
  userId: string | null = null;
  name!: string;
  gender!: string;
  phone: string | null = null;
  licenceNo!: string;
  licenceExpiry!: LocalDate;
  rating!: Decimal;
  years!: number;
  active!: boolean;
  languages: string[] = [];
  classes: VehicleClass[] = [];

  /** New instructors start with no rating; it builds up from students' reviews. */
  static create(schoolId: string, d: InstructorDetails): Instructor {
    const i = new Instructor();
    i.schoolId = schoolId;
    i.rating = new Decimal(0);
    i.active = true;
    i.update(d);
    return i;
  }

  /** Instructors page "Add instructor" / "Edit". */
  update(d: InstructorDetails) {
    this.branchId = d.branchId!;
    this.name = d.name!;
    this.gender = d.gender!;
    this.phone = d.phoneE164;
    this.licenceNo = d.licenceNo!;
    this.licenceExpiry = d.licenceExpiry!;
    this.years = d.years;
    this.languages = [...(d.languages as string[])];
    this.classes = [...(d.classes as VehicleClass[])];
    markDirty(this, 'languages');
    markDirty(this, 'classes');
  }

  deactivate() {
    this.active = false;
  }

  teaches(cls: VehicleClass | null): boolean {
    return cls != null && this.classes.includes(cls);
  }

  isFemale(): boolean {
    return this.gender === 'female';
  }

  takeCollectionWrites(): CollectionWrite[] {
    return takeWrites(this, {
      languages: () => ({ table: 'instructor_language', ownerColumn: 'instructor_id', ownerId: this.id, columns: ['locale', 'sort'], rows: this.languages.map((l, i) => [l, i]) }),
      classes: () => ({ table: 'instructor_class', ownerColumn: 'instructor_id', ownerId: this.id, columns: ['cls', 'sort'], rows: this.classes.map((c, i) => [c, i]) }),
    });
  }

  toView(): InstructorView {
    return {
      id: this.id,
      schoolId: this.schoolId,
      branchId: this.branchId,
      name: this.name,
      gender: this.gender,
      languages: [...this.languages],
      classes: [...this.classes],
      licenceNo: this.licenceNo,
      licenceExpiry: this.licenceExpiry,
      rating: this.rating,
      years: this.years,
      phone: this.phone,
      active: this.active,
    };
  }

  toPublic(): PublicInstructor {
    return { id: this.id, schoolId: this.schoolId, branchId: this.branchId, name: this.name, gender: this.gender, languages: [...this.languages], classes: [...this.classes], rating: this.rating, years: this.years };
  }
}

export const InstructorSchema = defineEntity(Instructor, 'instructor', {
  ...baseProperties(),
  schoolId: Col.plain,
  branchId: Col.plain,
  userId: Col.plain,
  name: Col.plain,
  gender: Col.plain,
  phone: Col.plain,
  licenceNo: Col.plain,
  licenceExpiry: Col.date,
  rating: Col.decimal,
  years: Col.plain,
  active: Col.plain,
});

/** One open block of weekly hours, in business time (Asia/Colombo). */
export class AvailabilityWindow {
  id: string = uuidv7();
  instructorId!: string;
  /** ISO: 1 = Monday ... 7 = Sunday. */
  weekday!: number;
  start!: LocalTime;
  end!: LocalTime;

  static create(instructorId: string, weekday: number, start: LocalTime, end: LocalTime): AvailabilityWindow {
    const w = new AvailabilityWindow();
    w.instructorId = instructorId;
    w.weekday = weekday;
    w.start = start;
    w.end = end;
    return w;
  }
}

export const AvailabilityWindowSchema = defineEntity(AvailabilityWindow, 'instructorAvailability', {
  id: { ...Col.plain, primary: true },
  instructorId: Col.plain,
  weekday: Col.plain,
  start: { ...Col.time, field: 'startTime' },
  end: { ...Col.time, field: 'endTime' },
});

/** A day off. Only `approved` leave blocks bookings; the school approves requests. */
export class Leave extends BaseEntity {
  instructorId!: string;
  schoolId!: string;
  date!: LocalDate;
  status!: string;
  reason: string | null = null;
  decidedBy: string | null = null;
  decidedAt: Instant | null = null;

  static create(instructorId: string, schoolId: string, date: LocalDate, reason: string | null): Leave {
    const l = new Leave();
    l.instructorId = instructorId;
    l.schoolId = schoolId;
    l.date = date;
    l.reason = reason;
    l.status = 'requested';
    return l;
  }

  decide(approve: boolean, by: string, at: Instant) {
    this.status = approve ? 'approved' : 'rejected';
    this.decidedBy = by;
    this.decidedAt = at;
  }

  toView(): LeaveView {
    return { id: this.id, instructorId: this.instructorId, date: this.date, status: this.status, reason: this.reason };
  }
}

export const LeaveSchema = defineEntity(Leave, 'instructorLeave', {
  ...baseProperties(),
  instructorId: Col.plain,
  schoolId: Col.plain,
  date: { ...Col.date, field: 'leaveDate' },
  status: Col.plain,
  reason: Col.plain,
  decidedBy: Col.plain,
  decidedAt: Col.instant,
});
