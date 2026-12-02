/**
 * Fixed one-minute windows per (rule, client IP), kept in memory. Good enough for one instance;
 * with several instances each enforces its own share (move the counters to Redis then).
 * Over the limit the API answers 429 `rate-limited` with `Retry-After`.
 */
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/config.js';
import type { AppClock } from '../time/time.js';
import { RequestContext } from './request-context.js';

const WINDOW_MS = 60_000;
const MAX_KEYS = 50_000;

interface Window {
  start: number;
  count: number;
}

export class RateLimiter {
  private readonly windows = new Map<string, Window>();

  constructor(
    private readonly props: AppConfig['rateLimit'],
    private readonly base: string,
    private readonly clock: AppClock,
  ) {}

  middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const uri = requestUri(req);
      if (!this.props.enabled || req.method === 'OPTIONS' || !uri.startsWith(this.base + '/')) return next();
      const path = uri.substring(this.base.length);
      const write = req.method !== 'GET' && req.method !== 'HEAD';
      let rule: string;
      let limit: number;
      if (path.startsWith('/auth/') && write) {
        rule = 'auth';
        limit = this.props.authPerMinute;
      } else if (path.startsWith('/public/') && write) {
        rule = 'public';
        limit = this.props.publicWritesPerMinute;
      } else {
        rule = 'api';
        limit = this.props.apiPerMinute;
      }
      const retryAfter = this.hit(rule + '|' + this.clientIp(req), limit, this.clock.millis());
      if (retryAfter > 0) {
        tooMany(res, retryAfter);
        return;
      }
      next();
    };
  }

  /** Counts one request; returns 0 if allowed, else the seconds until the window resets. */
  hit(key: string, limit: number, now: number): number {
    const start = now - (now % WINDOW_MS);
    if (this.windows.size > MAX_KEYS) this.evictBefore(start);
    let w = this.windows.get(key);
    if (!w || w.start !== start) {
      w = { start, count: 0 };
      this.windows.set(key, w);
    }
    w.count++;
    if (w.count <= limit) return 0;
    return Math.max(1, Math.floor((start + WINDOW_MS - now + 999) / 1000));
  }

  private evictBefore(start: number) {
    for (const [k, w] of this.windows) if (w.start < start) this.windows.delete(k);
  }

  private clientIp(req: Request): string {
    if (this.props.trustForwardedFor) {
      const fwd = req.headers['x-forwarded-for'];
      const v = Array.isArray(fwd) ? fwd[0] : fwd;
      if (v && v.trim() !== '') return v.split(',')[0].trim();
    }
    return remoteAddr(req);
  }
}

/** HttpServletRequest#getRemoteAddr: the peer address (IPv4-mapped IPv6 shown as IPv4). */
export function remoteAddr(req: Request): string {
  const a = req.socket.remoteAddress ?? '';
  return a.startsWith('::ffff:') ? a.substring(7) : a;
}

/** HttpServletRequest#getRequestURI: the path as sent, without the query string. */
export function requestUri(req: Request): string {
  const url = req.originalUrl ?? req.url;
  const q = url.indexOf('?');
  return q < 0 ? url : url.substring(0, q);
}

function tooMany(res: Response, retryAfter: number) {
  const requestId = RequestContext.requestId();
  res.status(429);
  res.setHeader('Retry-After', String(retryAfter));
  // Written through HttpServletResponse#getWriter, so Tomcat added its default charset.
  res.setHeader('Content-Type', 'application/problem+json;charset=ISO-8859-1');
  res.end(
    Buffer.from(
      `{"type":"https://api.drivehub.lk/problems/rate-limited","title":"Too Many Requests","status":429,` +
        `"detail":"Too many requests. Wait a moment and try again.","code":"rate-limited","retryAfterSeconds":${retryAfter},"requestId":"${requestId ?? ''}"}`,
    ),
  );
}
