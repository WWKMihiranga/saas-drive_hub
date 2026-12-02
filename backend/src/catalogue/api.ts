/** Catalogue: training packages, reviews and the public marketplace. Public API for other modules. */
import type { Instant } from '@js-joda/core';
import type { Decimal } from 'decimal.js';
import type { VehicleClass } from '../shared/domain/domain.js';
import type { LicenceCategory } from '../shared/domain/licence.js';

export interface PackageView {
  id: string;
  schoolId: string;
  /** The main vehicle lessons are booked in (worked out from `categories`). */
  cls: VehicleClass;
  /** DMT licence categories the course prepares for, in card order. */
  categories: LicenceCategory[];
  name: string;
  transmission: string;
  lessons: number;
  theoryHours: number;
  durationWeeks: number;
  price: Decimal;
  instalments: boolean;
  trialVehicle: boolean;
  popular: boolean;
  visible: boolean;
}

export abstract class PackageDirectory {
  abstract byId(packageId: string): Promise<PackageView | null>;
  /** All of the schools' packages, hidden ones included, in display order. */
  abstract ofSchools(schoolIds: Iterable<string>): Promise<PackageView[]>;
}

/** Field names match the frontend's Review type (plus the enrolment it is about). */
export interface ReviewView {
  id: string;
  schoolId: string;
  enrolmentId: string | null;
  author: string;
  town: string;
  rating: number;
  text: string;
  date: Instant;
  cls: VehicleClass;
}

/** Learners' reviews of their school. The caller checks the enrolment is the learner's and they have trained. */
export abstract class Reviews {
  /**
   * Publishes the review and folds it into the school's average rating and review count (which
   * also hold reviews imported from before the platform). One review per enrolment: 409 otherwise.
   */
  abstract add(schoolId: string, enrolmentId: string, author: string, town: string, rating: number, text: string | null, cls: VehicleClass): Promise<ReviewView>;
  abstract ofEnrolments(enrolmentIds: Iterable<string>): Promise<ReviewView[]>;
}
