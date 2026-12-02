/**
 * Background jobs (reminders, alerts, clean-ups). Each pass must be idempotent: jobs find work by
 * looking at the data "as of now" and use dedupe keys, so running a pass twice, late, or on two
 * instances at once sends nothing twice. {@link JobRunner} adds a cluster-wide lock on top.
 */
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { Instant } from '@js-joda/core';
import pg from 'pg';
import { AppClock } from '../time/time.js';
import { RequestContext } from '../web/request-context.js';

export interface ScheduledJob {
  /** Stable id, e.g. `lesson-reminders`; also the name of its lock. */
  name(): string;
  /** One pass as of `now`. Returns how many items it acted on (for logs and tests). */
  run(now: Instant): Promise<number>;
}

/** Nest provider token collecting every job (DevJobsController lists them). */
export const SCHEDULED_JOBS = Symbol('SCHEDULED_JOBS');

export class JobRegistry {
  readonly jobs: ScheduledJob[] = [];
  add(job: ScheduledJob) {
    this.jobs.push(job);
  }
}

/**
 * Runs a {@link ScheduledJob} while holding a PostgreSQL session advisory lock (the Java version
 * used MySQL's GET_LOCK), on a connection of its own for the whole pass, so when several API
 * instances run, each pass happens on one of them only. A pass that can't get the lock is skipped
 * (another instance is doing it). Failures are logged, never thrown at the scheduler.
 */
@Injectable()
export class JobRunner implements OnModuleDestroy {
  /** Returned when another instance holds the job's lock. */
  static readonly SKIPPED = -1;
  private readonly log = new Logger('JobRunner');

  constructor(
    private readonly pool: pg.Pool,
    private readonly clock: AppClock,
  ) {}

  async run(job: ScheduledJob, now: Instant = this.clock.instant()): Promise<number> {
    return RequestContext.detached(async () => {
      const lock = 'drivehub:job:' + job.name();
      const con = await this.pool.connect();
      try {
        const got = await con.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS ok', [lock]);
        if (!got.rows[0]?.ok) {
          this.log.debug(`Job ${job.name()} skipped: running elsewhere`);
          return JobRunner.SKIPPED;
        }
        try {
          const n = await job.run(now);
          if (n > 0) this.log.log(`Job ${job.name()}: ${n} item(s)`);
          return n;
        } catch (e) {
          this.log.error(`Job ${job.name()} failed`, e instanceof Error ? e.stack : String(e));
          return 0;
        } finally {
          await con.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [lock]);
        }
      } finally {
        con.release();
      }
    });
  }

  async onModuleDestroy() {
    await this.pool.end().catch(() => undefined);
  }
}

/**
 * Which reminder step a date has reached: for steps {30, 14, 3} and 10 days left, the 14-day step.
 * A job that missed a day still sends the right step once (dedupe on the step), and a date found
 * late (e.g. a new enrolment with 10 days left) gets the step it is in, not every earlier one.
 */
export const Thresholds = {
  /** The smallest step that is >= daysLeft; null when beyond the largest step or already past (< 0). */
  step(daysLeft: number, ...steps: number[]): number | null {
    if (daysLeft < 0) return null;
    let best = Number.MAX_SAFE_INTEGER;
    for (const s of steps) if (s >= daysLeft && s < best) best = s;
    return best === Number.MAX_SAFE_INTEGER ? null : best;
  },
};
