/**
 * Builds the application: the Express pipeline in Spring's filter order, the Nest modules and the
 * Spring Boot actuator endpoints. Used by main.ts and by the tests, so tests run the real thing.
 */
import 'reflect-metadata';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter, type NestExpressApplication } from '@nestjs/platform-express';
import { type LogLevel, type ModuleMetadata, Module } from '@nestjs/common';
import type { AppConfig } from './shared/config/config.js';
import { SharedModule } from './shared/shared.module.js';
import { AppClock } from './shared/time/time.js';
import { JwtKeys } from './shared/security/jwt.js';
import { RateLimiter, requestUri } from './shared/web/rate-limit.js';
import { authenticate, cors, firewall, rawBody, requestId, securityHeaders } from './shared/web/pipeline.js';
import { ProblemFilter, renderProblem } from './shared/error/problem.filter.js';
import { captureRoutes, methodsFor } from './shared/web/routes.js';
import { openApi } from './shared/web/openapi.js';
import { stringify } from './shared/error/problem.js';
import { Db } from './shared/persistence/db.js';
import { featureModules } from './modules.js';
import { DemoSeeder } from './devdata/seeder.js';

export interface AppOptions {
  clock?: AppClock;
  /** Extra controllers (tests mount probe routes). */
  extraControllers?: ModuleMetadata['controllers'];
  logLevels?: LogLevel[];
}

export async function createApp(config: AppConfig, opts: AppOptions = {}): Promise<NestExpressApplication> {
  const clock = opts.clock ?? new AppClock();
  const server = express();
  // Spring MVC matches paths exactly: case-sensitive, no optional trailing slash.
  server.set('strict routing', true);
  server.set('case sensitive routing', true);
  server.set('etag', false);
  server.disable('x-powered-by');
  server.set('trust proxy', false);

  @Module({ imports: [SharedModule.forRoot(config, clock), ...featureModules(config)], controllers: opts.extraControllers ?? [] })
  class AppModule {}

  const levels: LogLevel[] = opts.logLevels ?? (config.logging.debug ? ['log', 'error', 'warn', 'debug'] : ['log', 'error', 'warn']);
  const app = await NestFactory.create<NestExpressApplication>(AppModule, new ExpressAdapter(server), { bodyParser: false, logger: levels });

  // RequestIdFilter -> RateLimitFilter -> Spring Security (firewall, headers, CORS, bearer auth) -> MVC
  server.use(requestId());
  server.use(app.get(RateLimiter).middleware());
  server.use(firewall());
  server.use(securityHeaders());
  server.use(cors(config));
  server.use(cookieParser());
  server.use(rawBody());
  server.use(jsonResponses());
  server.use(authenticate(app.get(JwtKeys), clock));
  server.use(optionsAllow());
  actuator(server, app.get(Db));
  openApi(server);

  app.setGlobalPrefix(config.api.basePath.replace(/^\//, ''));
  app.useGlobalFilters(new ProblemFilter());
  app.enableShutdownHooks();
  await app.init();
  captureRoutes(server);
  // ApplicationRunner: the demo data is loaded before the API takes requests.
  if (config.seed.enabled) await app.get(DemoSeeder).run();
  // Errors thrown by the Express middleware above (outside Nest's handlers).
  server.use((e: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(e);
    renderProblem(e, req, res);
  });
  return app;
}

/** Responses are written as Jackson did: null properties left out, `application/json` without charset. */
function jsonResponses() {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.json = function (this: Response, body: unknown) {
      if (!this.getHeader('Content-Type')) this.setHeader('Content-Type', 'application/json');
      return this.send(Buffer.from(stringify(body)));
    } as Response['json'];
    next();
  };
}

/**
 * Spring MVC answers a plain OPTIONS request (not a CORS pre-flight) itself: 200 with the Allow
 * header of the mapped methods. Unknown paths fall through to the 404.
 */
function optionsAllow() {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'OPTIONS') return next();
    let path = requestUri(req);
    try {
      path = decodeURI(path);
    } catch {
      /* as sent */
    }
    const methods = methodsFor(path);
    if (methods.length === 0) return next();
    if (!methods.includes('OPTIONS')) methods.push('OPTIONS');
    res.setHeader('Allow', methods.join(','));
    res.status(200).end();
  };
}

/**
 * Spring Boot actuator: health with liveness/readiness groups (public), info (signed in).
 * Responses use the actuator's own media type.
 */
function actuator(server: express.Express, db: Db) {
  const ACTUATOR = 'application/vnd.spring-boot.actuator.v3+json';
  const send = (res: Response, status: number, body: unknown) => {
    res.status(status).setHeader('Content-Type', ACTUATOR);
    res.end(Buffer.from(JSON.stringify(body)));
  };
  const dbUp = async () => {
    try {
      await db.tx(async () => db.query('SELECT 1'), { readOnly: true });
      return true;
    } catch {
      return false;
    }
  };
  server.get('/actuator/health', async (_req, res) => {
    const up = await dbUp();
    send(res, up ? 200 : 503, { status: up ? 'UP' : 'DOWN', groups: ['liveness', 'readiness'] });
  });
  server.get('/actuator/health/liveness', (_req, res) => send(res, 200, { status: 'UP' }));
  server.get('/actuator/health/readiness', (_req, res) => send(res, 200, { status: 'UP' }));
  server.get('/actuator/info', (_req, res) => send(res, 200, {}));
}
