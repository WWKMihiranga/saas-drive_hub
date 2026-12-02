/** RFC 7807 problem details exactly as the Spring backend rendered them. */
import type { Response } from 'express';
import { RequestContext } from '../web/request-context.js';

export const TYPE_BASE = 'https://api.drivehub.lk/problems/';
export const PROBLEM_JSON = 'application/problem+json';

/** Spring's HttpStatus reason phrases (Spring Framework 7). */
export const REASON: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  406: 'Not Acceptable',
  409: 'Conflict',
  413: 'Content Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

/** Spring's HttpStatus constant names, lower-kebab, as ProblemHandler#createResponseEntity made codes from them. */
const STATUS_NAME: Record<number, string> = {
  400: 'bad-request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not-found',
  405: 'method-not-allowed',
  406: 'not-acceptable',
  409: 'conflict',
  413: 'content-too-large',
  415: 'unsupported-media-type',
  422: 'unprocessable-content',
  429: 'too-many-requests',
  500: 'internal-server-error',
  503: 'service-unavailable',
};

export function statusCode(status: number): string {
  return STATUS_NAME[status] ?? 'error';
}

/**
 * ProblemHandler#problem: type, title, status, detail, instance (Spring sets it to the request
 * path when a ProblemDetail is returned from a handler), code, requestId, then the properties.
 */
export function problemBody(status: number, code: string, detail: string | null, instance: string | null, properties: Record<string, unknown> = {}) {
  const body: Record<string, unknown> = {
    type: TYPE_BASE + code,
    title: REASON[status] ?? 'Error',
    status,
  };
  if (detail != null) body.detail = detail;
  if (instance != null) body.instance = instance;
  body.code = code;
  body.requestId = RequestContext.requestId() ?? null;
  for (const [k, v] of Object.entries(properties)) body[k] = v;
  return body;
}

export function sendProblem(res: Response, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.status(status);
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.setHeader('Content-Type', PROBLEM_JSON);
  res.send(Buffer.from(stringify(body)));
}

/**
 * JSON as Jackson wrote it with default-property-inclusion: non_null (null object properties left
 * out). Maps become objects (Map<String, ...> / Map<UUID, ...>), Sets arrays; js-joda values use
 * their ISO text (toJSON).
 */
export function stringify(value: unknown): string {
  return (
    JSON.stringify(value, (_key, v) => {
      if (v === null) return undefined;
      if (v instanceof Map) return Object.fromEntries(v);
      if (v instanceof Set) return [...v];
      return v;
    }) ?? ''
  );
}
