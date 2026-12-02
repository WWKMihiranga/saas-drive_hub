/**
 * The whole application against PostgreSQL with the demo data loaded (same people, lessons and
 * payments as the browser demo, generated for today): the TypeScript side of the Java tests'
 * @ApiTest. Each test file gets its own database, so files don't affect each other.
 */
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Clock, Instant, ZoneOffset } from '@js-joda/core';
import { loadConfig, type AppConfig } from '../../src/shared/config/config.js';
import { migrate } from '../../src/shared/persistence/migrator.js';
import { createApp, type AppOptions } from '../../src/app.js';
import { AppClock } from '../../src/shared/time/time.js';
import { DemoIds } from '../../src/devdata/catalogue.js';

export const CODE = '246810';
export const OWNER = '077 100 0001';
export const INSTRUCTOR = '077 100 0002';
export const FRONT_DESK = '077 100 0003';
export const DILINI = '072 564 8768';

export const id = (demoId: string) => DemoIds.of(demoId);

export interface TestApp {
  app: NestExpressApplication;
  http: ReturnType<typeof request>;
  config: AppConfig;
  clock: AppClock;
  db: pg.Pool;
  url: string;
  signIn(phone: string): Promise<Session>;
  signInFresh(phone: string): Promise<Session>;
  admin(): Promise<Session>;
  /** Fixes the application clock at `instant` (null: back to the system clock). */
  setNow(instant: Instant | null): void;
  close(): Promise<void>;
}

export interface Session {
  token: string;
  refresh: string | undefined;
  body: Record<string, unknown>;
  auth: { Authorization: string };
}

async function newDatabase(): Promise<string> {
  const base = process.env.DRIVEHUB_TEST_DATABASE_URL;
  if (!base) throw new Error('DRIVEHUB_TEST_DATABASE_URL is not set (vitest globalSetup starts PostgreSQL)');
  const name = 't_' + randomBytes(6).toString('hex');
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const u = new URL(base);
  u.pathname = '/' + name;
  return u.toString();
}

export async function startApp(overrides: Record<string, string> = {}, opts: AppOptions = {}): Promise<TestApp> {
  const url = await newDatabase();
  const config = loadConfig({}, [], { profile: 'test', 'database.url': url, 'drivehub.seed.enabled': 'true', ...overrides });
  await migrate(url);
  const clock = new AppClock();
  const system = clock.clock;
  const app = await createApp(config, { clock, logLevels: ['error'], ...opts });
  const http = request(app.getHttpServer());
  const sessions = new Map<string, Session>();
  const db = new pg.Pool({ connectionString: url, options: '-c TimeZone=UTC', max: 2 });

  const session = (res: request.Response): Session => {
    const body = res.body as Record<string, unknown>;
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('dh_refresh='));
    return { token: body.accessToken as string, refresh: cookie?.split(';')[0], body, auth: { Authorization: `Bearer ${body.accessToken}` } };
  };

  const t: TestApp = {
    app,
    http,
    config,
    clock,
    db,
    url,
    async signInFresh(phone) {
      await http.post('/api/v1/auth/otp/request').send({ phone }).expect(202);
      return session(await http.post('/api/v1/auth/otp/verify').send({ phone, code: CODE }).expect(200));
    },
    /** Cached per phone (the OTP rate limit is 3 per 10 minutes, as in production). */
    async signIn(phone) {
      let s = sessions.get(phone);
      if (!s) {
        s = await t.signInFresh(phone);
        sessions.set(phone, s);
      }
      return s;
    },
    async admin() {
      return session(await http.post('/api/v1/auth/password').send({ email: 'admin@drivehub.lk', password: 'drivehub-admin' }).expect(200));
    },
    setNow(instant) {
      clock.clock = instant == null ? system : Clock.fixed(instant, ZoneOffset.UTC);
    },
    async close() {
      await app.close();
      await db.end();
    },
  };
  return t;
}
