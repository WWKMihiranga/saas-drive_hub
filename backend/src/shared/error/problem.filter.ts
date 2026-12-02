/**
 * ProblemHandler: one error format for the whole API, RFC 7807 application/problem+json, always
 * with `code` and `requestId`. Validation errors add `errors: [{field, message}]`.
 */
import { ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger, NotFoundException as NestNotFound } from '@nestjs/common';
import { StaleVersionError } from '../persistence/entity.js';
import type { Request, Response } from 'express';
import { ApiException, FrameworkException, ValidationFailedException } from './errors.js';
import { problemBody, sendProblem, statusCode } from './problem.js';
import { requestUri } from '../web/rate-limit.js';
import { methodsFor } from '../web/routes.js';

const log = new Logger('ProblemHandler');

/** SQLSTATE classes Spring's translators turned into DataIntegrityViolationException. */
const INTEGRITY_CLASSES = ['01', '02', '22', '23', '27', '44'];

/** The SQLSTATE of a database error (Prisma keeps PostgreSQL's in meta.driverAdapterError.cause). */
export function sqlState(e: unknown): string | undefined {
  const x = e as { code?: unknown; sqlState?: unknown; cause?: unknown; meta?: { driverAdapterError?: { cause?: { originalCode?: unknown } } } };
  for (const c of [x?.meta?.driverAdapterError?.cause?.originalCode, x?.sqlState, x?.code, (x?.cause as { code?: unknown })?.code]) {
    if (typeof c === 'string' && /^[0-9A-Z]{5}$/.test(c)) return c;
  }
  return undefined;
}

export function isIntegrityViolation(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const state = sqlState(e);
  return state !== undefined && INTEGRITY_CLASSES.includes(state.substring(0, 2));
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();
    if (res.headersSent) {
      log.error('Error after the response was sent', e as Error);
      return;
    }
    renderProblem(e, req, res);
  }
}

export function renderProblem(e: unknown, req: Request, res: Response) {
  const instance = requestUri(req);
  if (e instanceof ApiException) {
    return sendProblem(res, e.status, problemBody(e.status, e.code, e.message, instance, e.properties));
  }
  if (e instanceof StaleVersionError) {
    return sendProblem(res, 409, problemBody(409, 'stale-version', 'Someone else changed this record. Reload and try again.', instance));
  }
  if (isIntegrityViolation(e)) {
    log.warn(`Database constraint rejected a write: ${(e as Error).message}`);
    return sendProblem(res, 409, problemBody(409, 'integrity-violation', 'This change conflicts with existing data.', instance));
  }
  if (e instanceof ValidationFailedException) {
    return sendProblem(res, 400, problemBody(400, 'validation-failed', 'Some fields are invalid.', instance, { errors: e.errors }));
  }
  if (e instanceof FrameworkException) {
    return sendProblem(res, e.status, problemBody(e.status, statusCode(e.status), e.detail, instance), e.headers);
  }
  if (e instanceof NestNotFound) {
    // No handler: Spring MVC's 405 (path known, other method) or NoResourceFoundException.
    let path = instance;
    try {
      path = decodeURI(instance);
    } catch {
      /* as sent */
    }
    const allowed = methodsFor(path, false);
    if (allowed.length && !allowed.includes(req.method)) {
      return sendProblem(res, 405, problemBody(405, 'method-not-allowed', `Method '${req.method}' is not supported.`, instance), { Allow: allowed.join(',') });
    }
    return sendProblem(res, 404, problemBody(404, 'not-found', `No static resource ${path.replace(/^\//, '')}.`, instance));
  }
  if (e instanceof HttpException && e.getStatus() === 413) {
    return sendProblem(res, 413, problemBody(413, 'content-too-large', 'Maximum upload size exceeded', instance));
  }
  log.error('Unhandled error', e instanceof Error ? e.stack : String(e));
  return sendProblem(res, 500, problemBody(500, 'internal-error', 'Something went wrong on our side.', instance));
}
