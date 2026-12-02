/**
 * @Scheduled(cron = ..., zone = drivehub.zone) triggers. Spring only scheduled them with
 * drivehub.jobs.enabled=true (JobsConfig); tests switch it off and run passes through JobRunner.
 * Cron expressions are Spring's six fields (second minute hour day month weekday).
 */
import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { CronJob } from 'cron';
import { CONFIG } from '../config/token.js';
import type { AppConfig } from '../config/config.js';
import { JobRegistry, JobRunner, type ScheduledJob } from './jobs.js';

@Injectable()
export class JobScheduler implements OnApplicationShutdown {
  private readonly crons: CronJob[] = [];
  private readonly log = new Logger('JobScheduler');

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly runner: JobRunner,
    private readonly registry: JobRegistry,
  ) {}

  /** Registers the job (dev tools list it) and, when jobs are on, its cron trigger. */
  register(job: ScheduledJob, cron: string) {
    this.registry.add(job);
    if (!this.config.jobs.enabled) return;
    const c = CronJob.from({
      cronTime: cron,
      timeZone: this.config.zone,
      start: true,
      onTick: async () => {
        try {
          await this.runner.run(job);
        } catch (e) {
          this.log.error(`Job ${job.name()} failed`, e instanceof Error ? e.stack : String(e));
        }
      },
    });
    this.crons.push(c);
  }

  onApplicationShutdown() {
    for (const c of this.crons) void c.stop();
  }
}
