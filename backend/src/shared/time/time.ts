/**
 * Instants are stored in UTC. Business rules ("today", "this month", Sunday closures) use the
 * {@link BusinessZone} (Asia/Colombo). Always inject the {@link AppClock}; never read the system
 * time directly, so tests can fix the time. Types come from js-joda, a port of java.time, so date
 * arithmetic (plusMonths, Period.between, atStartOfDay(zone)...) matches the Java backend exactly.
 */
import '@js-joda/timezone';
import { Clock, Instant, LocalDate, ZoneId } from '@js-joda/core';

/** Holder for the application clock. Tests swap {@link AppClock.clock} to fix or move time. */
export class AppClock {
  constructor(public clock: Clock = Clock.systemUTC()) {}

  instant(): Instant {
    return this.clock.instant();
  }

  millis(): number {
    return this.clock.millis();
  }
}

/** The time zone the schools operate in (Asia/Colombo). Use it for any "today" or "this month" rule. */
export class BusinessZone {
  readonly id: ZoneId;

  constructor(zone: string) {
    this.id = ZoneId.of(zone);
  }

  dateOf(instant: Instant): LocalDate {
    return LocalDate.ofInstant(instant, this.id);
  }
}

/**
 * The clock entity hooks use for created_at / updated_at (Spring Data auditing used the injected
 * Clock the same way). Set once at start-up by the shared module.
 */
export const auditClock: { current: AppClock } = { current: new AppClock() };
