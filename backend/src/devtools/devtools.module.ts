/**
 * Local dev tools (drivehub.dev-tools=true only): the SMS inbox and "run a job now". The routes
 * don't exist otherwise (404), as the @ConditionalOnProperty controllers of the Java backend.
 */
import { Controller, Get, Module, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Post } from '../shared/web/routing.js';
import { JobRegistry, JobRunner } from '../shared/jobs/jobs.js';
import { NotFoundException } from '../shared/error/errors.js';
import { pathString } from '../shared/web/input.js';
import { DevInboxModule } from '../notifications/dev-inbox.module.js';

/** Run a job now instead of waiting for its schedule: curl -X POST localhost:8080/api/v1/dev/jobs/lesson-reminders */
@Controller()
export class DevJobsController {
  constructor(
    private readonly registry: JobRegistry,
    private readonly runner: JobRunner,
  ) {}

  private jobs() {
    return new Map([...this.registry.jobs].sort((a, b) => (a.name() < b.name() ? -1 : a.name() > b.name() ? 1 : 0)).map((j) => [j.name(), j]));
  }

  /** Background jobs that can be run now */
  @Get('dev/jobs')
  list() {
    return [...this.jobs().keys()];
  }

  /** Run one pass of a job now */
  @Post('dev/jobs/:name')
  async run(@Req() req: Request) {
    const name = pathString(req, 'name');
    const job = this.jobs().get(name);
    if (!job) throw new NotFoundException('job', name);
    const n = await this.runner.run(job);
    return { job: name, items: n };
  }
}

@Module({ imports: [DevInboxModule], controllers: [DevJobsController] })
export class DevToolsModule {}
