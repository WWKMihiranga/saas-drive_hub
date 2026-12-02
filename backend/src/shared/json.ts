/** JSON text as Jackson's writeValueAsString produced it for values stored in JSON columns. */
import { Duration, Instant, LocalDate, LocalTime } from '@js-joda/core';
import { Decimal } from 'decimal.js';

export function writeJson(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (v instanceof Decimal) return v.toFixed();
  if (v instanceof LocalTime) return JSON.stringify(isoLocalTime(v));
  if (v instanceof Instant || v instanceof LocalDate || v instanceof Duration) return JSON.stringify(v.toString());
  if (typeof v === 'string' || typeof v === 'boolean') return JSON.stringify(v);
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'null';
  if (Array.isArray(v)) return '[' + v.map(writeJson).join(',') + ']';
  if (typeof v === 'object' && v.constructor?.name === 'Phrase') return JSON.stringify({ key: (v as { key: string }).key });
  if (v instanceof Map) return '{' + [...v.entries()].map(([k, x]) => JSON.stringify(String(k)) + ':' + writeJson(x)).join(',') + '}';
  if (typeof v === 'object') {
    const parts: string[] = [];
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (x === undefined || x === null) continue; // default-property-inclusion: non_null
      parts.push(JSON.stringify(k) + ':' + writeJson(x));
    }
    return '{' + parts.join(',') + '}';
  }
  return JSON.stringify(String(v));
}

/** DateTimeFormatter.ISO_LOCAL_TIME (what Jackson writes for LocalTime): seconds always, fraction when set. */
export function isoLocalTime(t: LocalTime): string {
  const p = (n: number) => String(n).padStart(2, '0');
  let out = `${p(t.hour())}:${p(t.minute())}:${p(t.second())}`;
  if (t.nano() > 0) out += '.' + String(t.nano()).padStart(9, '0').replace(/0+$/, '');
  return out;
}
