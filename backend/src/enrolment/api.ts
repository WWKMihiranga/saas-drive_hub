/** Enrolment: a student's course at one school, and their licence journey. Public API for other modules. */
import type { Instant, LocalDate } from '@js-joda/core';
import { Decimal } from 'decimal.js';

export const SKILL_KEYS = ['mirrors', 'movingOff', 'steering', 'reverseParking', 'lManoeuvre', 'roadRules', 'speed', 'junctions'];

/** Field names match the frontend's Enrolment type. */
export interface EnrolmentView {
  id: string;
  studentId: string;
  schoolId: string;
  packageId: string;
  instructorId: string;
  branchId: string;
  status: string;
  stage: string;
  /** The stage the student joined at (`medical` unless they registered at a later stage). */
  startStage: string;
  createdAt: Instant;
  medicalDate: LocalDate;
  writtenDate: LocalDate | null;
  writtenResult: string | null;
  writtenAttempts: number;
  permitDate: LocalDate | null;
  trialDate: LocalDate | null;
  trialAttempts: number;
  licensedDate: LocalDate | null;
  /** Heavy vehicle courses: the light licence the student held when enrolling. */
  priorCategory: string | null;
  priorLicenceDate: LocalDate | null;
  total: number;
  paid: number;
  lessonsTotal: number;
  skills: Map<string, number>;
  notes: string | null;
  instructorPreference: string;
}

/** One DMT written test or trial sat, from the stage history. */
export interface AttemptView {
  test: 'written' | 'trial';
  on: LocalDate;
  passed: boolean;
  /** Trial: the skills the examiner faulted (SKILL_KEYS). */
  faults: string[];
  note: string | null;
}

/** An enrolment's exam history: attempts, and new DMT applications after reaching the attempt limit. */
export interface ExamHistory {
  attempts: AttemptView[];
  reapplied: { test: 'written' | 'trial'; on: LocalDate }[];
}

/** EnrolmentView#balance: what is still to pay, never below zero. Nothing is owed on a cancelled course. */
export function balance(e: EnrolmentView): Decimal {
  if (e.status === 'cancelled') return new Decimal(0);
  return Decimal.max(new Decimal(e.total).minus(e.paid), 0);
}

/** Published synchronously when the school cancels an enrolment; scheduling cancels its upcoming events. */
export class EnrolmentCancelled {
  constructor(
    readonly enrolmentId: string,
    readonly schoolId: string,
    readonly studentId: string,
  ) {}
}

export abstract class Enrolments {
  abstract byId(enrolmentId: string): Promise<EnrolmentView | null>;
  abstract byIds(ids: Iterable<string>): Promise<EnrolmentView[]>;
  abstract ofSchool(schoolId: string): Promise<EnrolmentView[]>;
  abstract ofStudent(studentId: string): Promise<EnrolmentView[]>;
  abstract ofInstructor(instructorId: string): Promise<EnrolmentView[]>;
  /** Instructor's ratings after a lesson (0-5 per skill); unknown keys are rejected. */
  abstract rateSkills(enrolmentId: string, skills: Map<string, number | null>): Promise<void>;
  /** Admin overview: every enrolment, oldest first. */
  abstract all(): Promise<EnrolmentView[]>;
  /**
   * A DMT written test or trial result. A pass moves the licence stage on (written: learner's permit
   * issued; trial: licensed); a fail counts the attempt. Trial results also update the school's
   * first-try pass rate. The caller has checked the school.
   */
  abstract recordResult(enrolmentId: string, test: string | null, passed: boolean, on: LocalDate, byUser: string | null, faults?: string[] | null, note?: string | null): Promise<EnrolmentView>;
  /** Exam attempts per enrolment (portals). */
  abstract histories(enrolmentIds: Iterable<string>): Promise<Map<string, ExamHistory>>;
  /**
   * Before booking a written test or trial for `on`: the re-sit waiting period after a fail, and the
   * attempt limit (until a new DMT application). Throws a 422 explaining which.
   */
  abstract checkRetake(enrolmentId: string, test: string, on: LocalDate): Promise<void>;
  /**
   * The NTMI medical was done on `on` (its calendar entry, on or after that day): the student moves on
   * to the written test. The caller has checked the school.
   */
  abstract recordMedical(enrolmentId: string, on: LocalDate, byUser: string | null): Promise<EnrolmentView>;
  /** The school booked the DMT trial for this date. */
  abstract trialBooked(enrolmentId: string, on: LocalDate): Promise<void>;
}
