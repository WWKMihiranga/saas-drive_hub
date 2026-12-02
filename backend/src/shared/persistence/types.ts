/**
 * Values from raw SQL rows ({@link Db.query}) as the kinds the Java code held: Instant
 * (timestamptz), LocalDate (date), LocalTime (time) and exact decimals (numeric). Prisma hands
 * timestamps, dates and times over as JS Dates (dates at UTC midnight, times on 1970-01-01 UTC);
 * text forms ("2026-11-18 03:30:00.123+00", "2026-11-18", "06:30:00") are accepted too.
 */
import { Instant, LocalDate, LocalTime, OffsetDateTime } from '@js-joda/core';
import { Decimal } from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export function instantFromDb(v: unknown): Instant | null {
  if (v == null) return null;
  if (v instanceof Instant) return v;
  if (v instanceof Date) return Instant.ofEpochMilli(v.getTime());
  let s = String(v).trim().replace(' ', 'T');
  if (/[+-]\d{2}$/.test(s)) s += ':00';
  else if (!/(Z|[+-]\d{2}:\d{2}(:\d{2})?)$/i.test(s)) s += 'Z';
  return OffsetDateTime.parse(s).toInstant();
}

export function localDateFromDb(v: unknown): LocalDate | null {
  if (v == null) return null;
  if (v instanceof LocalDate) return v;
  if (v instanceof Date) return LocalDate.of(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  return LocalDate.parse(String(v).slice(0, 10));
}

export function localTimeFromDb(v: unknown): LocalTime | null {
  if (v == null) return null;
  if (v instanceof LocalTime) return v;
  if (v instanceof Date) return LocalTime.of(v.getUTCHours(), v.getUTCMinutes(), v.getUTCSeconds(), v.getUTCMilliseconds() * 1_000_000);
  return LocalTime.parse(String(v));
}

export function decimalFromDb(v: unknown): Decimal | null {
  if (v == null) return null;
  if (v instanceof Decimal) return v;
  return new Decimal(String(v));
}
