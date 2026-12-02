/**
 * Cross-cutting building blocks used by every module: configuration, time, persistence,
 * events, audit, jobs and security keys. Open to every module; keep it free of business logic.
 */
import { Global, Module, type DynamicModule, type OnApplicationShutdown } from '@nestjs/common';
import pg from 'pg';
import type { AppConfig } from './config/config.js';
import { AppClock, auditClock, BusinessZone } from './time/time.js';
import { Db } from './persistence/db.js';
import { createPrisma, SESSION_OPTIONS } from './persistence/prisma.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { AuditTrail } from './audit/audit-trail.js';
import { Events } from './events.js';
import { JobRegistry, JobRunner } from './jobs/jobs.js';
import { JobScheduler } from './jobs/scheduler.js';
import { JwtKeys } from './security/jwt.js';
import { RateLimiter } from './web/rate-limit.js';

import { CONFIG } from './config/token.js';
export { CONFIG };

export { SESSION_OPTIONS };

@Global()
@Module({})
export class SharedModule implements OnApplicationShutdown {
  constructor(private readonly db: Db) {}

  static forRoot(config: AppConfig, clock: AppClock = new AppClock()): DynamicModule {
    auditClock.current = clock;
    return {
      module: SharedModule,
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: AppClock, useValue: clock },
        { provide: BusinessZone, useValue: new BusinessZone(config.zone) },
        { provide: PrismaClient, useFactory: () => createPrisma(config.database.url) },
        { provide: Db, useFactory: (prisma: PrismaClient) => new Db(prisma), inject: [PrismaClient] },
        { provide: pg.Pool, useFactory: () => new pg.Pool({ connectionString: config.database.url, options: SESSION_OPTIONS, max: 4 }) },
        { provide: JobRunner, useFactory: (pool: pg.Pool, c: AppClock) => new JobRunner(pool, c), inject: [pg.Pool, AppClock] },
        { provide: JwtKeys, useFactory: () => new JwtKeys(config) },
        { provide: RateLimiter, useFactory: (c: AppClock) => new RateLimiter(config.rateLimit, config.api.basePath, c), inject: [AppClock] },
        JobRegistry,
        JobScheduler,
        AuditTrail,
        Events,
      ],
      exports: [CONFIG, AppClock, BusinessZone, PrismaClient, Db, JobRunner, JwtKeys, RateLimiter, JobRegistry, JobScheduler, AuditTrail, Events],
    };
  }

  async onApplicationShutdown() {
    await this.db.prisma.$disconnect();
  }
}
