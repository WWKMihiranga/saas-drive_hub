/**
 * Tenancy: schools (the tenants), their branches, settings and staff roster.
 * Public API for other modules.
 */
import type { DayOfWeek, Instant } from '@js-joda/core';
import type { Decimal } from 'decimal.js';
import type { VehicleClass } from '../shared/domain/domain.js';

export interface BranchView {
  id: string;
  schoolId: string;
  name: string;
  address: string;
  town: string;
  lat: Decimal;
  lon: Decimal;
  hours: string;
}

/**
 * "Register your school": a new school applies. It is created `pending` (not listed) with its first
 * branch, and the applicant becomes its owner straight away.
 */
export interface SchoolApplication {
  name: string | null;
  town: string | null;
  district: string | null;
  dmtReg: string | null;
  phone: string | null;
  languages: string[] | null;
  ownerName: string | null;
  ownerPhoneE164: string;
  planId: string;
  branchAddress: string | null;
  lat: Decimal | null;
  lon: Decimal | null;
  hours: string | null;
}

/** Per-school booking and payment rules (replaces the UI's hard-coded 12 h, 30 %, 25k/30k/40k). */
export interface SchoolSettingsView {
  cancelCutoffHours: number;
  depositPercent: number;
  depositRoundTo: Decimal;
  bookingBalanceLimit: Decimal;
  lessonMinutes: number;
  closedDays: DayOfWeek[];
  maxInstalments: number;
}

/** A school as other modules see it. Status values: active, pending, suspended, rejected. */
export interface SchoolView {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  about: string | null;
  town: string;
  district: string;
  dmtReg: string;
  verified: boolean;
  status: string;
  rating: Decimal;
  reviewCount: number;
  passRate: number;
  yearsActive: number;
  languages: string[];
  classes: VehicleClass[];
  femaleInstructors: boolean;
  phone: string;
  monogram: string;
  hue: number;
  photos: string[];
  planId: string;
  appliedAt: Instant | null;
  /** First approval; null while pending or if never approved. */
  approvedAt: Instant | null;
}

/** A school's staff roster entry. Roles: owner, front_desk, accountant, instructor. */
export interface StaffView {
  id: string;
  name: string;
  role: string;
  phone: string | null;
  hasAccount: boolean;
}

/** Read access to schools and branches for other modules. */
export abstract class SchoolDirectory {
  /** Schools listed on the marketplace (status `active`), oldest on the platform first. */
  abstract activeSchools(): Promise<SchoolView[]>;
  /** An active school by its public slug. Pending, suspended and rejected schools are not found. */
  abstract activeBySlug(slug: string): Promise<SchoolView | null>;
  /** Branches of the given schools, in each school's display order. */
  abstract branchesOf(schoolIds: Iterable<string>): Promise<BranchView[]>;
  /** Any school, whatever its status (portals and admin). */
  abstract byId(schoolId: string): Promise<SchoolView | null>;
  abstract byIds(schoolIds: Iterable<string>): Promise<SchoolView[]>;
  /** Every school, oldest first (platform admin). */
  abstract all(): Promise<SchoolView[]>;
  abstract settingsOf(schoolId: string): Promise<SchoolSettingsView>;
  /** Locks the school row until the transaction ends (serialises the monthly novice intake cap). */
  abstract lock(schoolId: string): Promise<void>;
  /** Active staff, owner first. */
  abstract staffOf(schoolId: string): Promise<StaffView[]>;
  /**
   * Admin decision. Allowed: pending -> active (approve) or rejected; active -> suspended;
   * suspended or rejected -> active. Returns the previous status; 409 invalid-transition otherwise.
   */
  abstract setStatus(schoolId: string, status: string): Promise<string>;
  /** First-try DMT trial pass rate worked out from the school's own results (enough of them). */
  abstract recordPassRate(schoolId: string, percent: number): Promise<void>;
  /** Average and count of the school's published reviews. */
  abstract recordRating(schoolId: string, rating: Decimal, reviewCount: number): Promise<void>;
  /** Creates a pending school with its first branch, default settings and the applicant as owner. */
  abstract apply(application: SchoolApplication): Promise<string>;
}
