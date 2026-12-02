/**
 * Errors the API reports on purpose. Rendered as RFC 7807 problem details with
 * `type = https://api.drivehub.lk/problems/<code>` plus any {@link ApiException.properties}.
 * One class per Java exception, same status, code and properties.
 */
export abstract class ApiException extends Error {
  readonly properties: Record<string, unknown>;

  protected constructor(
    readonly status: number,
    /** Stable, kebab-case machine code, e.g. `slot-unavailable`. */
    readonly code: string,
    message: string,
    properties?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
    this.properties = { ...(properties ?? {}) };
  }
}

/**
 * A request that is well-formed but breaks a business rule (422), e.g. a lesson slot that
 * clashes. `properties` carry the machine-readable detail the frontend needs, such as
 * `problems: ["instructor_busy"]` matching the UI's `SlotProblem` codes.
 */
export class BusinessRuleException extends ApiException {
  constructor(code: string, message: string, properties: Record<string, unknown> = {}) {
    super(422, code, message, properties);
  }
}

/** The request conflicts with the current state (409), e.g. a duplicate or a stale version. */
export class ConflictException extends ApiException {
  constructor(code: string, message: string) {
    super(409, code, message);
  }
}

/** Signed in, but not allowed to do this (403). */
export class ForbiddenException extends ApiException {
  constructor(message: string) {
    super(403, 'forbidden', message);
  }
}

/** A query or path parameter has a value the endpoint doesn't accept (400). */
export class InvalidParameterException extends ApiException {
  constructor(parameter: string, message: string) {
    super(400, 'invalid-parameter', message, { parameter });
  }
}

/**
 * Resource missing *or* owned by another tenant. Both cases return 404 so callers cannot
 * probe for other schools' IDs.
 */
export class NotFoundException extends ApiException {
  constructor(resource: string, id: unknown) {
    super(404, 'not-found', `${resource} not found`, { resource, id: javaString(id) });
  }
}

/** Rate limit hit (429), e.g. too many OTP requests for one phone. */
export class TooManyRequestsException extends ApiException {
  constructor(code: string, message: string, retryAfterSeconds: number) {
    super(429, code, message, { retryAfterSeconds });
  }
}

/** Credentials missing or wrong (401), e.g. a bad OTP or an expired refresh token. */
export class UnauthorizedException extends ApiException {
  constructor(code: string, message: string) {
    super(401, code, message);
  }
}

/**
 * Errors Spring MVC itself raises before a controller runs (unknown route, unreadable body, wrong
 * method...). Rendered like ResponseEntityExceptionHandler did: the code is the HTTP status name in
 * kebab case (`bad-request`, `not-found`, `method-not-allowed`).
 */
export class FrameworkException extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(detail);
  }
}

/** A failed @Valid check: 400 validation-failed with `errors: [{field, message}]`. */
export class ValidationFailedException extends Error {
  constructor(readonly errors: { field: string; message: string }[]) {
    super('Some fields are invalid.');
  }
}

/** String.valueOf(Object) as Java prints it (UUIDs, numbers, strings, null). */
export function javaString(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  return String(v);
}
