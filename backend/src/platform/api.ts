/**
 * Platform administration: subscription plans, the licence rule library and sales leads.
 * Public API for other modules.
 */
import type { Instant, LocalDate } from '@js-joda/core';
import type { Decimal } from 'decimal.js';
import type { VehicleClass } from '../shared/domain/domain.js';

/** A subscription plan. `null` limits are unlimited. */
export interface PlanView {
  id: string;
  code: string;
  name: string;
  price: Decimal;
  maxStudents: number | null;
  smsPerMonth: number;
  maxBranches: number | null;
}

export interface LeadView {
  id: string;
  name: string;
  school: string;
  phone: string;
  town: string;
  createdAt: Instant;
  status: string;
  note: string | null;
}

/** Read access to subscription plans for other modules. */
export abstract class PlanDirectory {
  /** Plan id to plan code (`starter`, `growth`, `multi`). */
  abstract codesById(): Promise<Map<string, string>>;
  abstract byId(planId: string | null): Promise<PlanView | null>;
  /** Cheapest first. */
  abstract all(): Promise<PlanView[]>;
}

export abstract class Leads {
  /** Newest first. */
  abstract all(): Promise<LeadView[]>;
}

/**
 * The licence rule library (frontend LICENCE_RULES; admin "Licence rules" page). Most specific
 * row wins: school + class, then school, then class, then the platform default; within that, the
 * latest `effective_from` on or before the date.
 */
export abstract class LicenceRules {
  static readonly MEDICAL_VALID_MONTHS = 'medicalValidMonths';
  static readonly PERMIT_VALID_MONTHS = 'permitValidMonths';
  static readonly MIN_WAIT_AFTER_PERMIT_MONTHS = 'minWaitAfterPermitMonths';
  static readonly MIN_AGE_TRIAL = 'minAgeTrial';
  static readonly MIN_AGE_WRITTEN = 'minAgeWritten';
  static readonly WRITTEN_RETAKE_FEE = 'writtenRetakeFee';
  static readonly MAX_WRITTEN_ATTEMPTS = 'maxWrittenAttempts';
  static readonly NOVICE_MONTHLY_CAP = 'noviceMonthlyCap';
  /** Heavy vehicles (lorries, buses): minimum age for the licence (the learner's permit a year earlier). */
  static readonly MIN_AGE_HEAVY = 'minAgeHeavy';
  /** Heavy vehicles: years a light licence (B or B1) must be held first. */
  static readonly HEAVY_PRIOR_LICENCE_YEARS = 'heavyPriorLicenceYears';
  /** Days after a failed written test before the re-sit. */
  static readonly WRITTEN_RETAKE_WAIT_DAYS = 'writtenRetakeWaitDays';
  /** Days after a failed trial before the re-trial. */
  static readonly TRIAL_RETAKE_WAIT_DAYS = 'trialRetakeWaitDays';
  static readonly MAX_TRIAL_ATTEMPTS = 'maxTrialAttempts';
  /** DMT fee for a re-trial (paid at the DMT; shown to the school and student). */
  static readonly TRIAL_RETAKE_FEE = 'trialRetakeFee';

  abstract intValue(key: string, schoolId: string | null, cls: VehicleClass | null, on: LocalDate): Promise<number>;
  /** All platform defaults in effect on a date (admin page, frontend rule hints). */
  abstract defaults(on: LocalDate): Promise<Map<string, number>>;
}
