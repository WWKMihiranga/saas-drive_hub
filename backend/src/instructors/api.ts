/**
 * Instructors: people who teach, their DMT instructor licence, weekly hours and leave.
 * Public API for other modules.
 */
import { LocalTime, type LocalDate, type ZonedDateTime } from '@js-joda/core';
import type { Decimal } from 'decimal.js';
import type { VehicleClass } from '../shared/domain/domain.js';

/** Full instructor record for the instructor's own school (includes the DMT licence). */
export interface InstructorView {
  id: string;
  schoolId: string;
  branchId: string;
  name: string;
  gender: string;
  languages: string[];
  classes: VehicleClass[];
  licenceNo: string;
  licenceExpiry: LocalDate;
  rating: Decimal;
  years: number;
  phone: string | null;
  active: boolean;
}

/** Status: requested, approved, rejected, withdrawn. Only approved leave blocks bookings. */
export interface LeaveView {
  id: string;
  instructorId: string;
  date: LocalDate;
  status: string;
  reason: string | null;
}

/** What the marketplace may show about an instructor. No licence number or expiry. */
export interface PublicInstructor {
  id: string;
  schoolId: string;
  branchId: string;
  name: string;
  gender: string;
  languages: string[];
  classes: VehicleClass[];
  rating: Decimal;
  years: number;
}

/**
 * The availability grid the instructor app shows: Monday to Saturday by four day parts.
 * open[day][slot], day 0 = Monday, slot order SLOTS. Day parts touch each other (lunch hour belongs
 * to the morning) so an 11.30 lesson fits when both morning and afternoon are open.
 */
export const WeeklyGrid = {
  SLOTS: [
    { key: 'early', start: LocalTime.of(6, 0), end: LocalTime.of(9, 0) },
    { key: 'morning', start: LocalTime.of(9, 0), end: LocalTime.of(13, 0) },
    { key: 'afternoon', start: LocalTime.of(13, 0), end: LocalTime.of(16, 0) },
    { key: 'evening', start: LocalTime.of(16, 0), end: LocalTime.of(19, 0) },
  ],
  DAYS: 6,
};

export abstract class InstructorDirectory {
  /** Active instructors of a school, for its public profile, in roster order. */
  abstract publicProfilesOf(schoolId: string): Promise<PublicInstructor[]>;
  /** Active instructors of a school with licence details (the school's own portal). */
  abstract ofSchool(schoolId: string): Promise<InstructorView[]>;
  abstract byId(instructorId: string): Promise<InstructorView | null>;
  /**
   * Who a new enrolment is assigned to: the first instructor (roster order) who teaches the class,
   * preferring a female instructor when asked; any instructor of the school as a last resort.
   */
  abstract assign(schoolId: string, cls: VehicleClass | null, preferFemale: boolean): Promise<InstructorView | null>;
  /** The school's leave from `from` on (requests and decisions), soonest first. */
  abstract leaveOf(schoolId: string, from: LocalDate): Promise<LeaveView[]>;
  /** Locks the instructor row until the transaction ends (booking). */
  abstract lock(instructorId: string): Promise<void>;
  /**
   * Why the instructor can't teach in [start, end): `instructor_leave` (approved leave that day) or
   * `instructor_unavailable` (outside their open weekly hours), or null.
   */
  abstract unavailableReason(instructorId: string, start: ZonedDateTime, end: ZonedDateTime): Promise<string | null>;
  /** Takes the instructor off the roster (the caller checks they have no lessons or students left). */
  abstract deactivate(schoolId: string, instructorId: string): Promise<void>;
}
