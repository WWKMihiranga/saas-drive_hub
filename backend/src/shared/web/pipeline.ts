/**
 * The servlet filters and Spring Security filter chain of the Java backend, as Express middleware,
 * in the same order:
 *
 *   RequestIdFilter -> RateLimitFilter -> [Spring Security: StrictHttpFirewall -> HeaderWriterFilter
 *   -> CorsFilter -> BearerTokenAuthenticationFilter -> AuthorizationFilter] -> Spring MVC
 */
import { randomUUID } from 'node:crypto';
import { AsyncResource } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/config.js';
import type { AppClock } from '../time/time.js';
import type { JwtKeys } from '../security/jwt.js';
import { RequestContext } from './request-context.js';
import { requestUri } from './rate-limit.js';

export const REQUEST_ID_HEADER = 'X-Request-Id';
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

/** Accepts or creates an X-Request-Id, echoes it on the response and makes it the request's id. */
export function requestId() {
  return (req: Request, res: Response, next: NextFunction) => {
    const incoming = req.headers['x-request-id'];
    const value = Array.isArray(incoming) ? incoming[0] : incoming;
    const id = value !== undefined && SAFE_REQUEST_ID.test(value) ? value : randomUUID();
    res.setHeader(REQUEST_ID_HEADER, id);
    RequestContext.run({ requestId: id }, () => next());
  };
}

/**
 * StrictHttpFirewall: rejects paths with encoded slashes, backslashes, semicolons, encoded
 * percents or dots, "//", "./" / "../" segments, or control characters. Spring answered 400 through
 * Spring Boot's error page.
 */
export function firewall() {
  return (req: Request, res: Response, next: NextFunction) => {
    const uri = requestUri(req);
    const lower = uri.toLowerCase();
    const blocked = ['%2f', '%5c', '%25', '%3b', '%2e', '%00', '%0a', '%0d', ';', '\\', '//'].some((t) => lower.includes(t));
    const notNormalized = /(^|\/)\.\.?(\/|$)/.test(uri);
    // eslint-disable-next-line no-control-regex
    const unprintable = /[^\x20-\x7e]/.test(uri);
    if (blocked || notNormalized || unprintable || !['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(req.method)) {
      res.status(400);
      res.setHeader('Content-Type', 'application/json');
      res.end(Buffer.from(JSON.stringify({ timestamp: new Date().toISOString().replace('Z', '+00:00'), status: 400, error: 'Bad Request', path: uri })));
      return;
    }
    next();
  };
}

/**
 * HeaderWriterFilter defaults. Cache-Control / Pragma / Expires only when the response didn't set
 * its own caching (written on commit, so controllers win). HSTS only over HTTPS.
 */
export function securityHeaders() {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('X-Frame-Options', 'DENY');
    if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000 ; includeSubDomains');
    const writeHead = res.writeHead;
    res.writeHead = function (this: Response, ...args: unknown[]) {
      if (!res.getHeader('Cache-Control') && !res.getHeader('Expires') && !res.getHeader('Pragma')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
      return (writeHead as (...a: unknown[]) => Response).apply(this, args);
    } as typeof res.writeHead;
    next();
  };
}

/**
 * WebConfig#addCorsMappings + Spring's DefaultCorsProcessor, for `{basePath}/**` only. No allowed
 * origins configured = no CORS handling at all (as when the mapping was never registered).
 */
export function cors(config: AppConfig) {
  const origins = config.cors.allowedOrigins;
  const base = config.api.basePath;
  const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
  return (req: Request, res: Response, next: NextFunction) => {
    const uri = requestUri(req);
    const origin = req.headers.origin;
    if (origins.length === 0 || !(uri === base || uri.startsWith(base + '/')) || origin === undefined) return next();
    const preflight = req.method === 'OPTIONS' && req.headers['access-control-request-method'] !== undefined;
    // Same-origin requests aren't CORS requests.
    const host = req.headers.host;
    const scheme = req.secure ? 'https' : 'http';
    if (host && sameOrigin(origin, scheme, host)) return next();

    addVary(res, ['Origin', 'Access-Control-Request-Method', 'Access-Control-Request-Headers']);
    if (res.getHeader('Access-Control-Allow-Origin')) return next();

    const allowedOrigin = origins.find((o) => o === '*' || o.toLowerCase() === origin.toLowerCase().replace(/\/$/, '')) ? origin.replace(/\/$/, '') : null;
    if (allowedOrigin === null) return reject(res);
    if (preflight) {
      const requestMethod = String(req.headers['access-control-request-method']).trim().toUpperCase();
      if (!methods.includes(requestMethod)) return reject(res);
      const requested = String(req.headers['access-control-request-headers'] ?? '')
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean);
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Access-Control-Allow-Methods', methods.join(','));
      if (requested.length) res.setHeader('Access-Control-Allow-Headers', requested.join(', '));
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Max-Age', '3600');
      res.status(200).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Expose-Headers', `${REQUEST_ID_HEADER}, Content-Disposition, Retry-After`);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    next();
  };
}

function sameOrigin(origin: string, scheme: string, host: string): boolean {
  try {
    const o = new URL(origin);
    const [h, p] = host.split(':');
    const port = p ?? (scheme === 'https' ? '443' : '80');
    const oport = o.port || (o.protocol === 'https:' ? '443' : '80');
    return o.protocol === scheme + ':' && o.hostname.toLowerCase() === h.toLowerCase() && oport === port;
  } catch {
    return false;
  }
}

function addVary(res: Response, values: string[]) {
  const current = String(res.getHeader('Vary') ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  for (const v of values) if (!current.includes(v)) current.push(v);
  res.setHeader('Vary', current.join(', '));
}

function reject(res: Response) {
  res.status(403);
  res.end(Buffer.from('Invalid CORS request'));
}

/** Reads the whole request body as text (Jackson / form binding work on it later). */
export function rawBody(limitBytes = 10 * 1024 * 1024) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    const chunks: Buffer[] = [];
    let size = 0;
    let aborted = false;
    // Stream callbacks run outside the request's async context: bind them to it (request id, user).
    const done = AsyncResource.bind((e?: unknown) => next(e));
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limitBytes && !aborted) {
        aborted = true;
        res.status(413).end();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (aborted) return;
      if (chunks.length) (req as Request & { rawBody?: string }).rawBody = Buffer.concat(chunks).toString('utf8');
      done();
    });
    req.on('error', (e) => done(e));
  };
}

/* ------------------------------------------------------------------------------------------ */
/* Authentication and authorization (SecurityConfig)                                            */
/* ------------------------------------------------------------------------------------------ */

/** Spring's PathPattern for the permitAll matchers: `/**` matches zero or more segments. */
function pattern(p: string): RegExp {
  if (p.endsWith('/**')) {
    const prefix = p.slice(0, -3).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${prefix}(/.*)?$`);
  }
  return new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
}

const PERMIT_ALL = [
  '/api/v1/public/**',
  '/api/v1/meta',
  '/api/v1/webhooks/**',
  '/api/v1/auth/otp/**',
  '/api/v1/auth/password',
  '/api/v1/auth/refresh',
  '/api/v1/auth/logout',
  '/api/v1/auth/demo-accounts',
  '/actuator/health/**',
  '/v3/api-docs/**',
  '/swagger-ui/**',
  '/swagger-ui.html',
  '/error',
  // Local dev tools (SMS inbox, run a job now). The routes only exist when drivehub.dev-tools=true.
  '/api/v1/dev/**',
].map(pattern);

/** DefaultBearerTokenResolver's token syntax (scheme is case-insensitive). */
const BEARER = /^Bearer (?<token>[a-zA-Z0-9\-._~+/]+=*)$/i;

/**
 * BearerTokenAuthenticationFilter + authorizeHttpRequests. Any request carrying a Bearer token
 * must have a valid one (401 otherwise, even on public paths); everything not listed in
 * PERMIT_ALL needs a signed-in user. 401 bodies are ProblemAuthHandlers'.
 */
export function authenticate(keys: JwtKeys, clock: AppClock) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization;
      if (header !== undefined && /^bearer/i.test(header)) {
        const m = BEARER.exec(header);
        const user = m?.groups ? await keys.verify(m.groups.token, clock.millis()) : null;
        if (!user) return unauthorized(res);
        RequestContext.setUser(user);
      }
      if (req.method === 'OPTIONS') return next();
      let path = requestUri(req);
      try {
        path = decodeURI(path);
      } catch {
        /* keep as sent */
      }
      if (!RequestContext.user() && !PERMIT_ALL.some((p) => p.test(path))) return unauthorized(res);
      next();
    } catch (e) {
      next(e);
    }
  };
}

function unauthorized(res: Response) {
  writeAuthProblem(res, 401, 'unauthenticated', 'Sign in to continue.');
}

/** ProblemAuthHandlers#write: hand-written JSON (no `instance`). */
export function writeAuthProblem(res: Response, status: 401 | 403, code: string, detail: string) {
  const requestId = RequestContext.requestId();
  res.status(status);
  // Written through HttpServletResponse#getWriter, so Tomcat added its default charset.
  res.setHeader('Content-Type', 'application/problem+json;charset=ISO-8859-1');
  res.end(
    Buffer.from(
      `{"type":"https://api.drivehub.lk/problems/${code}","title":"${status === 401 ? 'Unauthorized' : 'Forbidden'}","status":${status},"detail":"${detail}",` +
        `"code":"${code}","requestId":${requestId == null ? 'null' : `"${requestId}"`}}`,
    ),
  );
}
