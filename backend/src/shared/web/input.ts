/**
 * Request input as Spring MVC + Jackson read it: path variables and request params converted with
 * Spring's converters, JSON bodies bound with Jackson's rules (unknown properties ignored, missing
 * ones null / 0 / false, scalar coercion, exact enum names), and @Valid checks with Hibernate
 * Validator's messages. Failures raise the same errors Spring raised.
 */
import { DateTimeFormatter, Instant, LocalDate, LocalDateTime, OffsetDateTime } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import type { Request } from 'express';
import { FrameworkException, ValidationFailedException } from '../error/errors.js';
import { jacksonUuid, javaUuidFromString } from '../persistence/uuid.js';
import { isBlank } from '../domain/domain.js';

const READ_FAILED = 'Failed to read request';

/* ------------------------------------------------------------------------------------------ */
/* Path variables and request params                                                            */
/* ------------------------------------------------------------------------------------------ */

function typeMismatch(name: string, value: string): FrameworkException {
  return new FrameworkException(400, `Failed to convert '${name}' with value: '${value}'`);
}

/** @PathVariable UUID */
export function pathUuid(req: Request, name: string): string {
  const raw = String(req.params[name] ?? '');
  const id = javaUuidFromString(raw);
  if (id === null) throw typeMismatch(name, raw);
  return id;
}

export function pathString(req: Request, name: string): string {
  return String(req.params[name] ?? '');
}

function rawParam(req: Request, name: string): string | undefined {
  const v = req.query[name];
  if (v === undefined) return undefined;
  if (Array.isArray(v)) return v.map(String).join(','); // Spring joins repeated params for a single String
  return String(v);
}

/** @RequestParam(required = false) String: absent -> null. */
export function queryString(req: Request, name: string): string | null {
  return rawParam(req, name) ?? null;
}

/** @RequestParam(defaultValue = "...") String: missing or empty -> the default. */
export function queryStringOr(req: Request, name: string, defaultValue: string): string {
  const v = rawParam(req, name);
  return v === undefined || v === '' ? defaultValue : v;
}

/** @RequestParam String (required). */
export function requiredQueryString(req: Request, name: string, type = 'String'): string {
  const v = rawParam(req, name);
  if (v === undefined) throw new FrameworkException(400, `Required parameter '${name}' is not present.`);
  void type;
  return v;
}

/** @RequestParam LocalDate (required): ISO date. An empty value counts as missing. */
export function queryLocalDate(req: Request, name: string): LocalDate {
  const v = requiredQueryString(req, name);
  if (v.trim() === '') throw new FrameworkException(400, `Required parameter '${name}' is not present.`);
  try {
    return LocalDate.parse(v.trim());
  } catch {
    throw typeMismatch(name, v);
  }
}

/** @RequestParam(required = false) UUID */
export function queryUuid(req: Request, name: string): string | null {
  const v = rawParam(req, name);
  if (v === undefined || v.trim() === '') return null;
  const id = javaUuidFromString(v.trim());
  if (id === null) throw typeMismatch(name, v);
  return id;
}

/** @RequestParam(defaultValue = "...") int / Integer */
export function queryInt(req: Request, name: string, defaultValue: number | null): number | null {
  const v = rawParam(req, name);
  if (v === undefined || v.trim() === '') return defaultValue;
  if (!/^[+-]?\d+$/.test(v.trim())) throw typeMismatch(name, v);
  const n = Number(v.trim());
  if (n > 2147483647 || n < -2147483648) throw typeMismatch(name, v);
  return n;
}

/** @RequestParam(defaultValue = "false") boolean: Spring's StringToBooleanConverter. */
export function queryBool(req: Request, name: string, defaultValue: boolean): boolean {
  const v = rawParam(req, name);
  if (v === undefined) return defaultValue;
  const x = v.trim().toLowerCase();
  if (x === '') return defaultValue;
  if (['true', 'on', 'yes', '1'].includes(x)) return true;
  if (['false', 'off', 'no', '0'].includes(x)) return false;
  throw typeMismatch(name, v);
}

/** @RequestParam(required = false) SomeEnum: exact constant name (after trim), empty -> null. */
export function queryEnum<T extends string>(req: Request, name: string, values: readonly T[]): T | null {
  const v = rawParam(req, name);
  if (v === undefined || v.trim() === '') return null;
  const t = v.trim();
  if (!(values as readonly string[]).includes(t)) throw typeMismatch(name, v);
  return t as T;
}

/* ------------------------------------------------------------------------------------------ */
/* JSON bodies                                                                                  */
/* ------------------------------------------------------------------------------------------ */

/** Thrown inside a field reader; becomes "Failed to read request". */
class Unreadable extends Error {}

export interface Field<T> {
  read(v: unknown, present: boolean): T;
}

const fail = (): never => {
  throw new Unreadable();
};

/**
 * A JSON number with the exact text it was written as (JSON.parse source access), so BigDecimal
 * values keep their scale (25000 vs 25000.00) and Strings get the number's own text, as Jackson did.
 */
export class JsonNumber {
  constructor(
    readonly text: string,
    readonly value: number,
  ) {}
}

const SCALE = new WeakMap<Decimal, number>();

/** BigDecimal#scale of a decimal read from a request (undefined for computed values). */
export function javaScale(d: Decimal): number | undefined {
  return SCALE.get(d);
}

/** BigDecimal(String): digits after the point, minus the exponent. */
function scaleOf(text: string): number {
  const m = /^[+-]?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text.trim());
  if (!m) return 0;
  return (m[2]?.length ?? 0) - Number(m[3] ?? 0);
}

function decimalOf(text: string): Decimal {
  const d = new Decimal(text);
  SCALE.set(d, scaleOf(text));
  return d;
}

/** Plain JS values for Map<String, Object>-style bodies. */
function plain(v: unknown): unknown {
  if (v instanceof JsonNumber) return v.value;
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, plain(x)]));
  return v;
}

function scalarText(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v instanceof JsonNumber) return v.text;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fail();
}

/** Jackson coercion of a JSON value to a Java int/long: integral numbers, floats truncated, numeric strings. */
function toInt(v: unknown, min: number, max: number): number {
  let n: number;
  if (v instanceof JsonNumber) v = v.value;
  if (typeof v === 'number') n = Math.trunc(v);
  else if (typeof v === 'string') {
    const t = v.trim();
    if (!/^[+-]?\d+(\.\d+)?$/.test(t)) return fail();
    n = Math.trunc(Number(t));
  } else return fail();
  if (!Number.isFinite(n) || n < min || n > max) return fail();
  return n;
}

const INT_MIN = -2147483648;
const INT_MAX = 2147483647;

export const F = {
  /** String (null when missing or null). */
  string(): Field<string | null> {
    return { read: (v) => (v == null ? null : scalarText(v)) };
  },
  /** UUID */
  uuid(): Field<string | null> {
    return {
      read: (v) => {
        if (v == null) return null;
        if (typeof v !== 'string') return fail();
        return jacksonUuid(v) ?? fail();
      },
    };
  },
  /** Integer (wrapper): null when missing or null. */
  integer(): Field<number | null> {
    return { read: (v) => (v == null ? null : toInt(v, INT_MIN, INT_MAX)) };
  },
  /**
   * int (a primitive record component): Jackson 3 (Spring Boot 4) fails on a missing or null
   * primitive creator property (FAIL_ON_NULL_FOR_PRIMITIVES), so both are "Failed to read request".
   */
  int(): Field<number> {
    return {
      read: (v, present) => {
        if (!present || v === null) return fail();
        return toInt(v, INT_MIN, INT_MAX);
      },
    };
  },
  /** Long (wrapper). */
  long(): Field<number | null> {
    return { read: (v) => (v == null ? null : toInt(v, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)) };
  },
  /** Boolean (wrapper). */
  booleanObj(): Field<boolean | null> {
    return { read: (v) => (v == null ? null : toBool(v)) };
  },
  /** boolean (a primitive): missing or null fails, as for int(). */
  bool(): Field<boolean> {
    return {
      read: (v, present) => {
        if (!present || v === null) return fail();
        return toBool(v);
      },
    };
  },
  /** BigDecimal */
  decimal(): Field<Decimal | null> {
    return {
      read: (v) => {
        if (v == null) return null;
        if (v instanceof JsonNumber) return decimalOf(v.text);
        if (typeof v === 'number') return Number.isFinite(v) ? new Decimal(String(v)) : fail();
        if (typeof v === 'string') {
          const t = v.trim();
          if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return fail();
          return decimalOf(t);
        }
        return fail();
      },
    };
  },
  /** Instant: ISO-8601 text (Z or an offset), or epoch seconds as a number. */
  instant(): Field<Instant | null> {
    return {
      read: (v) => {
        if (v == null) return null;
        if (v instanceof JsonNumber) v = v.value;
        if (typeof v === 'number') {
          const secs = Math.floor(v);
          return Instant.ofEpochSecond(secs, Math.round((v - secs) * 1e9));
        }
        if (typeof v !== 'string') return fail();
        const t = v.trim();
        if (t === '') return null;
        try {
          return /[zZ]$/.test(t) ? Instant.parse(t.toUpperCase()) : OffsetDateTime.parse(t).toInstant();
        } catch {
          return fail();
        }
      },
    };
  },
  /** LocalDate: ISO date ("2026-11-20"); a date-time string gives its date, as Jackson's deserializer did. */
  localDate(): Field<LocalDate | null> {
    return {
      read: (v) => {
        if (v == null) return null;
        if (typeof v !== 'string') return fail();
        const t = v.trim();
        if (t === '') return null;
        try {
          if (t.includes('T')) {
            if (/[zZ]$/.test(t)) return LocalDateTime.parse(t.slice(0, -1), DateTimeFormatter.ISO_LOCAL_DATE_TIME).toLocalDate();
            return LocalDateTime.parse(t, DateTimeFormatter.ISO_LOCAL_DATE_TIME).toLocalDate();
          }
          return LocalDate.parse(t);
        } catch {
          return fail();
        }
      },
    };
  },
  /** A Java enum: the exact constant name. */
  enumOf<T extends string>(values: readonly T[]): Field<T | null> {
    return {
      read: (v) => {
        if (v == null) return null;
        if (typeof v !== 'string' || !(values as readonly string[]).includes(v)) return fail();
        return v as T;
      },
    };
  },
  /** List<T>: a JSON array (null stays null). */
  list<T>(item: Field<T>): Field<T[] | null> {
    return {
      read: (v) => {
        if (v == null) return null;
        if (!Array.isArray(v)) return fail();
        return v.map((x) => item.read(x, true));
      },
    };
  },
  /** Map<String, T>: a JSON object, insertion order kept (LinkedHashMap). */
  map<T>(value: Field<T>): Field<Map<string, T> | null> {
    return {
      read: (v) => {
        if (v == null) return null;
        if (typeof v !== 'object' || Array.isArray(v)) return fail();
        const out = new Map<string, T>();
        for (const [k, x] of Object.entries(v as Record<string, unknown>)) out.set(k, value.read(x, true));
        return out;
      },
    };
  },
  /** A nested record. */
  object<S extends Shape>(shape: S): Field<Parsed<S> | null> {
    return { read: (v) => (v == null ? null : readShape(shape, v)) };
  },
  /** Raw JSON (Map<String, Object> bodies). */
  any(): Field<unknown> {
    return { read: (v) => plain(v ?? null) };
  },
};

function toBool(v: unknown): boolean {
  if (v instanceof JsonNumber) v = v.value;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase();
    if (t === 'true') return true;
    if (t === 'false') return false;
    return fail();
  }
  if (typeof v === 'number' && Number.isInteger(v)) return v !== 0;
  return fail();
}

export type Shape = Record<string, Field<unknown>>;
export type Parsed<S extends Shape> = { [K in keyof S]: S[K] extends Field<infer T> ? T : never };

function readShape<S extends Shape>(shape: S, v: unknown): Parsed<S> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail();
  const src = v as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, f] of Object.entries(shape)) {
    const present = Object.prototype.hasOwnProperty.call(src, k);
    out[k] = f.read(present ? src[k] : undefined, present);
  }
  return out as Parsed<S>;
}

function contentTypeOf(req: Request): string | undefined {
  return req.headers['content-type'];
}

function isJson(ct: string): boolean {
  const base = ct.split(';')[0].trim().toLowerCase();
  return base === 'application/json' || (base.startsWith('application/') && base.endsWith('+json'));
}

/** Spring's MediaType#toString for the 415 message: type/subtype plus parameters, as sent. */
function mediaTypeText(ct: string): string {
  const parts = ct
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);
  // ServletServerHttpRequest adds the request's character encoding (UTF-8, set by Spring Boot's
  // CharacterEncodingFilter) when the Content-Type has no charset.
  if (!parts.slice(1).some((p) => p.toLowerCase().startsWith('charset='))) parts.push('charset=UTF-8');
  return parts.join(';');
}

/** The raw body text captured by the body middleware (undefined when the request had none). */
function rawBody(req: Request): string | undefined {
  return (req as Request & { rawBody?: string }).rawBody;
}

/**
 * @RequestBody with Jackson. `required = true` (the default) turns a missing body into
 * "Failed to read request" (Required request body is missing).
 */
export function readBody<S extends Shape>(req: Request, shape: S): Parsed<S> {
  const value = readJson(req, true);
  try {
    return readShape(shape, value);
  } catch (e) {
    if (e instanceof Unreadable) throw new FrameworkException(400, READ_FAILED);
    throw e;
  }
}

/** @RequestBody of a raw type (List, Map...) read with one field reader. */
export function readBodyAs<T>(req: Request, field: Field<T>): T {
  const value = readJson(req, true);
  try {
    return field.read(value, true);
  } catch (e) {
    if (e instanceof Unreadable) throw new FrameworkException(400, READ_FAILED);
    throw e;
  }
}

function readJson(req: Request, required: boolean): unknown {
  const ct = contentTypeOf(req);
  const text = rawBody(req);
  const hasBody = text !== undefined && text.length > 0;
  if (ct === undefined || ct.trim() === '') {
    if (!hasBody) {
      if (required) throw new FrameworkException(400, READ_FAILED);
      return null;
    }
    throw new FrameworkException(415, "Content-Type 'application/octet-stream' is not supported.", { Accept: 'application/json, application/*+json' });
  }
  if (!isJson(ct)) {
    throw new FrameworkException(415, `Content-Type '${mediaTypeText(ct)}' is not supported.`, { Accept: 'application/json, application/*+json' });
  }
  if (!hasBody || text.trim() === '') {
    if (required) throw new FrameworkException(400, READ_FAILED);
    return null;
  }
  let value: unknown;
  try {
    value = JSON.parse(text, (_k, v, ctx?: { source?: string }) => (typeof v === 'number' ? new JsonNumber(ctx?.source ?? String(v), v) : v));
  } catch {
    throw new FrameworkException(400, READ_FAILED);
  }
  if (value === null && required) throw new FrameworkException(400, READ_FAILED);
  return value;
}

/** application/x-www-form-urlencoded fields (@RequestParam Map<String, String>): first value per name. */
export function formParams(req: Request): Map<string, string> {
  const out = new Map<string, string>();
  const text = rawBody(req) ?? '';
  const ct = (contentTypeOf(req) ?? '').toLowerCase();
  if (ct.startsWith('application/x-www-form-urlencoded') && text) {
    for (const [k, v] of new URLSearchParams(text)) if (!out.has(k)) out.set(k, v);
  }
  for (const [k, v] of Object.entries(req.query)) {
    if (!out.has(k)) out.set(k, Array.isArray(v) ? String(v[0]) : String(v));
  }
  return out;
}

/* ------------------------------------------------------------------------------------------ */
/* @Valid (Hibernate Validator messages)                                                        */
/* ------------------------------------------------------------------------------------------ */

export type Check = (value: unknown) => string | null;

export const V = {
  notBlank(message = 'must not be blank'): Check {
    return (v) => (typeof v === 'string' && !isBlank(v) ? null : message);
  },
  notNull(message = 'must not be null'): Check {
    return (v) => (v == null ? message : null);
  },
  /** @Pattern: the whole value must match (null is valid). */
  pattern(regexp: string, message?: string): Check {
    const re = new RegExp(`^(?:${regexp})$`);
    return (v) => (v == null || re.test(String(v)) ? null : (message ?? `must match "${regexp}"`));
  },
  /** @Size(max = n) on a String (null is valid). */
  size(min: number, max: number, message?: string): Check {
    return (v) => {
      if (v == null) return null;
      const len = typeof v === 'string' ? v.length : Array.isArray(v) ? v.length : v instanceof Map ? v.size : 0;
      return len >= min && len <= max ? null : (message ?? `size must be between ${min} and ${max}`);
    };
  },
  /** @Email (Hibernate Validator's rules; null is valid). */
  email(message = 'must be a well-formed email address'): Check {
    return (v) => (v == null || isEmail(String(v)) ? null : message);
  },
};

/** Runs the checks of every field, in declaration order; 400 validation-failed when any fail. */
export function validate(value: Record<string, unknown>, rules: Record<string, Check[]>) {
  const errors: { field: string; message: string }[] = [];
  for (const [field, checks] of Object.entries(rules)) {
    for (const check of checks) {
      const message = check(value[field]);
      if (message !== null) errors.push({ field, message });
    }
  }
  if (errors.length) throw new ValidationFailedException(errors);
}

const LOCAL_PART_ATOM = "[a-z0-9!#$%&'*+/=?^_`{|}~\\u0080-\\uFFFF-]";
const LOCAL_PART = new RegExp(`^(?:${LOCAL_PART_ATOM}+|"(?:[a-z0-9!#$%&'*.(),<>\\[\\]:;  @+/=?^_\`{|}~\\u0080-\\uFFFF-]|\\\\\\\\|\\\\")*")(?:\\.(?:${LOCAL_PART_ATOM}+|"(?:[a-z0-9!#$%&'*.(),<>\\[\\]:;  @+/=?^_\`{|}~\\u0080-\\uFFFF-]|\\\\\\\\|\\\\")*"))*$`, 'iu');
const DOMAIN_LABEL = '[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]{0,61}[\\p{L}\\p{N}])?';
const DOMAIN = new RegExp(`^(?:${DOMAIN_LABEL}(?:\\.${DOMAIN_LABEL})*|\\[[0-9.:a-fA-F]+\\])$`, 'u');

function isEmail(s: string): boolean {
  if (s.length === 0) return true;
  const at = s.lastIndexOf('@');
  if (at < 0) return false;
  const local = s.slice(0, at);
  const domain = s.slice(at + 1);
  if (local.length === 0 || local.length > 64 || domain.length === 0 || domain.length > 255) return false;
  return LOCAL_PART.test(local) && DOMAIN.test(domain);
}
