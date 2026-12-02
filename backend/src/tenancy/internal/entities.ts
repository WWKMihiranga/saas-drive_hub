import { DayOfWeek, type Instant } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { BaseEntity, baseProperties } from '../../shared/persistence/base-entity.js';
import { markDirty, takeWrites } from '../../shared/persistence/collections.js';
import type { CollectionOwner, CollectionWrite } from '../../shared/persistence/db.js';
import { PhoneNumbers, type VehicleClass } from '../../shared/domain/domain.js';
import type { BranchView, SchoolSettingsView, SchoolView, StaffView } from '../api.js';
import { defineEntity, Col } from '../../shared/persistence/entity.js';

export class School extends BaseEntity implements CollectionOwner {
  slug!: string;
  name!: string;
  tagline!: string;
  about: string | null = null;
  town!: string;
  district!: string;
  dmtReg!: string;
  verified = false;
  status!: string;
  rating!: Decimal;
  reviewCount = 0;
  passRate = 0;
  yearsActive = 0;
  femaleInstructors = false;
  phone!: string;
  monogram!: string;
  hue!: number;
  planId!: string;
  appliedAt: Instant | null = null;
  approvedAt: Instant | null = null;

  /** Element collections (school_language, school_class, school_photo), in display order. */
  languages: string[] = [];
  classes: VehicleClass[] = [];
  photos: string[] = [];

  /** A new application: pending, unverified, no ratings yet. */
  static application(slug: string, name: string, town: string, district: string, dmtReg: string, phone: string, monogram: string, hue: number, planId: string, languages: string[], appliedAt: Instant): School {
    const s = new School();
    s.slug = slug;
    s.name = name;
    s.tagline = '';
    s.town = town;
    s.district = district;
    s.dmtReg = dmtReg;
    s.status = 'pending';
    s.rating = new Decimal(0);
    s.phone = phone;
    s.monogram = monogram;
    s.hue = hue;
    s.planId = planId;
    s.appliedAt = appliedAt;
    s.languages = [...languages];
    markDirty(s, 'languages');
    return s;
  }

  setTagline(tagline: string) {
    this.tagline = tagline;
  }

  setPassRate(passRate: number) {
    this.passRate = passRate;
  }

  setRating(rating: Decimal, reviewCount: number) {
    this.rating = rating;
    this.reviewCount = reviewCount;
  }

  /** Settings page "Public profile". Each argument null = unchanged. */
  updateProfile(about: string | null, phone: string | null, languages: string[] | null, photoKeys: string[] | null, yearsActive: number | null) {
    if (about != null) this.about = about;
    if (phone != null) this.phone = phone;
    if (languages != null) {
      this.languages = [...languages];
      markDirty(this, 'languages');
    }
    if (photoKeys != null) {
      this.photos = [...photoKeys];
      markDirty(this, 'photos');
    }
    if (yearsActive != null) this.yearsActive = yearsActive;
  }

  changeStatus(newStatus: string, now: Instant) {
    if (newStatus === 'active') {
      this.verified = true;
      if (this.approvedAt == null) this.approvedAt = now;
    }
    this.status = newStatus;
  }

  /** The demo seeder sets the collections of a new school. */
  setCollections(languages: string[], classes: VehicleClass[], photos: string[]) {
    this.languages = [...languages];
    this.classes = [...classes];
    this.photos = [...photos];
    markDirty(this, 'languages');
    markDirty(this, 'classes');
    markDirty(this, 'photos');
  }

  takeCollectionWrites(): CollectionWrite[] {
    return takeWrites(this, {
      languages: () => ({ table: 'school_language', ownerColumn: 'school_id', ownerId: this.id, columns: ['locale', 'sort'], rows: this.languages.map((l, i) => [l, i]) }),
      classes: () => ({ table: 'school_class', ownerColumn: 'school_id', ownerId: this.id, columns: ['cls', 'sort'], rows: this.classes.map((c, i) => [c, i]) }),
      photos: () => ({ table: 'school_photo', ownerColumn: 'school_id', ownerId: this.id, columns: ['sort', 'photo_key'], rows: this.photos.map((k, i) => [i, k]) }),
    });
  }

  toView(): SchoolView {
    return {
      id: this.id,
      slug: this.slug,
      name: this.name,
      tagline: this.tagline,
      about: this.about,
      town: this.town,
      district: this.district,
      dmtReg: this.dmtReg,
      verified: this.verified,
      status: this.status,
      rating: this.rating,
      reviewCount: this.reviewCount,
      passRate: this.passRate,
      yearsActive: this.yearsActive,
      languages: [...this.languages],
      classes: [...this.classes],
      femaleInstructors: this.femaleInstructors,
      phone: this.phone,
      monogram: this.monogram,
      hue: this.hue,
      photos: [...this.photos],
      planId: this.planId,
      appliedAt: this.appliedAt,
      approvedAt: this.approvedAt,
    };
  }
}

export const SchoolSchema = defineEntity(School, 'school', {
  ...baseProperties(),
  slug: Col.plain,
  name: Col.plain,
  tagline: Col.plain,
  about: Col.plain,
  town: Col.plain,
  district: Col.plain,
  dmtReg: Col.plain,
  verified: Col.plain,
  status: Col.plain,
  rating: Col.decimal,
  reviewCount: Col.plain,
  passRate: Col.plain,
  yearsActive: Col.plain,
  femaleInstructors: Col.plain,
  phone: Col.plain,
  monogram: Col.plain,
  hue: Col.plain,
  planId: Col.plain,
  appliedAt: Col.instant,
  approvedAt: Col.instant,
});

/** Branch details as checked by SchoolOwnerService. */
export interface BranchDetails {
  name: string | null;
  address: string | null;
  town: string | null;
  hours: string | null;
  lat: Decimal | null;
  lon: Decimal | null;
}

export class Branch extends BaseEntity {
  schoolId!: string;
  name!: string;
  address!: string;
  town!: string;
  lat!: Decimal;
  lon!: Decimal;
  hours!: string;

  static create(schoolId: string, d: BranchDetails): Branch {
    const b = new Branch();
    b.schoolId = schoolId;
    b.update(d);
    return b;
  }

  /** Settings page "Add branch" / "Edit". */
  update(d: BranchDetails) {
    this.name = d.name!;
    this.address = d.address!;
    this.town = d.town!;
    this.hours = d.hours!;
    this.lat = d.lat!;
    this.lon = d.lon!;
  }

  toView(): BranchView {
    return { id: this.id, schoolId: this.schoolId, name: this.name, address: this.address, town: this.town, lat: this.lat, lon: this.lon, hours: this.hours };
  }
}

export const BranchSchema = defineEntity(Branch, 'branch', {
  ...baseProperties(),
  schoolId: Col.plain,
  name: Col.plain,
  address: Col.plain,
  town: Col.plain,
  lat: Col.decimal,
  lon: Col.decimal,
  hours: Col.plain,
});

/** One row per school (no auditing: updated_at is set by update()). */
export class SchoolSettings {
  schoolId!: string;
  cancelCutoffHours!: number;
  depositPercent!: number;
  depositRoundTo!: Decimal;
  bookingBalanceLimit!: Decimal;
  lessonMinutes!: number;
  closedWeekdays!: string;
  maxInstalments!: number;
  createdAt!: Instant;
  updatedAt!: Instant;
  version!: number;

  update(cutoffHours: number, depositPercent: number, balanceLimit: Decimal, now: Instant) {
    this.cancelCutoffHours = cutoffHours;
    this.depositPercent = depositPercent;
    this.bookingBalanceLimit = balanceLimit;
    this.updatedAt = now;
  }

  toView(): SchoolSettingsView {
    const closed =
      this.closedWeekdays.trim() === ''
        ? []
        : [...new Set(this.closedWeekdays.split(',').map((d) => d.trim()).map((d) => DayOfWeek.of(parseJavaInt(d))))];
    return {
      cancelCutoffHours: this.cancelCutoffHours,
      depositPercent: this.depositPercent,
      depositRoundTo: this.depositRoundTo,
      bookingBalanceLimit: this.bookingBalanceLimit,
      lessonMinutes: this.lessonMinutes,
      closedDays: closed,
      maxInstalments: this.maxInstalments,
    };
  }
}

function parseJavaInt(s: string): number {
  if (!/^[+-]?\d+$/.test(s)) throw new Error(`For input string: "${s}"`);
  return Number(s);
}

export const SchoolSettingsSchema = defineEntity(SchoolSettings, 'schoolSettings', {
  schoolId: { ...Col.plain, primary: true },
  cancelCutoffHours: Col.plain,
  depositPercent: Col.plain,
  depositRoundTo: Col.decimal,
  bookingBalanceLimit: Col.decimal,
  lessonMinutes: Col.plain,
  closedWeekdays: Col.plain,
  maxInstalments: Col.plain,
  createdAt: Col.instant,
  updatedAt: Col.instant,
  version: Col.version,
});

export class StaffMember extends BaseEntity {
  schoolId!: string;
  userId: string | null = null;
  displayName!: string;
  phone!: string | null;
  role!: string;
  active!: boolean;

  static create(schoolId: string, displayName: string, phoneE164: string | null, role: string): StaffMember {
    const m = new StaffMember();
    m.schoolId = schoolId;
    m.displayName = displayName;
    m.phone = phoneE164;
    m.role = role;
    m.active = true;
    return m;
  }

  update(displayName: string, role: string) {
    this.displayName = displayName;
    this.role = role;
  }

  deactivate() {
    this.active = false;
  }

  toView(): StaffView {
    return { id: this.id, name: this.displayName, role: this.role, phone: PhoneNumbers.display(this.phone), hasAccount: this.userId != null || this.phone != null };
  }
}

export const StaffMemberSchema = defineEntity(StaffMember, 'staffMember', {
  ...baseProperties(),
  schoolId: Col.plain,
  userId: Col.plain,
  displayName: Col.plain,
  phone: Col.plain,
  role: Col.plain,
  active: Col.plain,
});
