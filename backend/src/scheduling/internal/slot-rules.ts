/**
 * SRS 4.3 booking rules for one proposed lesson. A port of the frontend's checkSlot (src/lib/rules.ts),
 * via the Java backend: same problem codes in the same order, so the UI's messages keep working,
 * plus `instructor_unavailable` / `instructor_leave`. Pure function: callers load the data and hold
 * the locks.
 */
import type { Instant, LocalDate } from '@js-joda/core';
import type { Decimal } from 'decimal.js';
import type { VehicleClass } from '../../shared/domain/domain.js';

export interface Lesson {
  start: Instant;
  end: Instant;
  day: LocalDate;
}
export interface LearnerFacts {
  studentId: string;
  permitDate: LocalDate | null;
  balance: Decimal;
}
export interface Course {
  cls: VehicleClass;
  transmission: string;
  /** Every vehicle type the package's categories cover (e.g. car and motorcycle); default: just `cls`. */
  types?: VehicleClass[];
}
export interface Teacher {
  id: string;
  licenceExpiry: LocalDate | null;
}
export interface Car {
  id: string;
  cls: VehicleClass;
  transmission: string;
  status: string;
  revenueExpiry: LocalDate | null;
  insuranceExpiry: LocalDate | null;
}
export interface Busy {
  eventId: string;
  status: string;
  start: Instant;
  end: Instant;
  instructorId: string | null;
  vehicleId: string | null;
  studentId: string | null;
}

export function check(lesson: Lesson, learner: LearnerFacts, course: Course, teacher: Teacher, car: Car, events: Busy[], now: Instant, balanceLimit: Decimal, ignoreEventId: string | null, unavailable: string | null): string[] {
  const p: string[] = [];
  if (lesson.start.isBefore(now)) p.push('past');
  if (learner.permitDate == null) p.push('no_permit');
  if (car.status !== 'active') p.push('maintenance'); // maintenance, or retired from the fleet
  // Any vehicle type the package covers; the gearbox must match for its main vehicle.
  if (!(course.types ?? [course.cls]).includes(car.cls) || (car.cls === course.cls && car.transmission !== course.transmission)) p.push('vehicle_class');
  // A document is valid through its expiry date.
  if (expired(car.revenueExpiry, lesson.day) || expired(car.insuranceExpiry, lesson.day)) p.push('vehicle_docs');
  if (expired(teacher.licenceExpiry, lesson.day)) p.push('instructor_docs');
  if (learner.balance.gt(balanceLimit)) p.push('balance');
  for (const ev of events) {
    if (ev.eventId === ignoreEventId || ev.status === 'cancelled') continue;
    if (!(lesson.start.isBefore(ev.end) && ev.start.isBefore(lesson.end))) continue;
    if (teacher.id === ev.instructorId) p.push('instructor_busy');
    if (car.id === ev.vehicleId) p.push('vehicle_busy');
    if (learner.studentId === ev.studentId) p.push('student_busy');
  }
  if (unavailable != null) p.push(unavailable);
  return [...new Set(p)];
}

function expired(expiry: LocalDate | null, day: LocalDate): boolean {
  return expiry == null || expiry.isBefore(day);
}
