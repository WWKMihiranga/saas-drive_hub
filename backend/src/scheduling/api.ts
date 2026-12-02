/**
 * Scheduling: one calendar for lessons, theory classes, exams, medicals and simulator sessions; the
 * booking rules; attendance and lesson results. Public API for other modules.
 */
import type { Instant } from '@js-joda/core';

/** Field names match the frontend's CalEvent type. */
export interface EventView {
  id: string;
  schoolId: string;
  type: string;
  title: string;
  start: Instant;
  end: Instant;
  status: string;
  studentId: string | null;
  enrolmentId: string | null;
  instructorId: string | null;
  vehicleId: string | null;
  branchId: string | null;
  pickup: string | null;
  capacity: number | null;
  attendees: string[] | null;
  focus: string[] | null;
  note: string | null;
}

/** Read access to calendars for portal views. Windows are [from, to) on event start. */
export abstract class Calendar {
  abstract ofSchool(schoolId: string, from: Instant, to: Instant): Promise<EventView[]>;
  /** The student's own events plus theory classes they're on the list for. */
  abstract ofStudent(studentId: string, from: Instant, to: Instant): Promise<EventView[]>;
  abstract ofInstructor(instructorId: string, from: Instant, to: Instant): Promise<EventView[]>;
  /** All events of these enrolments (student file, instructor's students). */
  abstract ofEnrolments(enrolmentIds: Iterable<string>): Promise<EventView[]>;
}
