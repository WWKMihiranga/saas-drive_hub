import { Decimal } from 'decimal.js';

/** DMT licence classes the platform teaches. Names match the frontend's VehicleClass union. */
export type VehicleClass = 'A' | 'B' | 'B1' | 'C';
/** In declaration order (A motorcycle, B car, B1 three-wheeler, C heavy), as EnumMap / values() iterate. */
export const VEHICLE_CLASSES: readonly VehicleClass[] = ['A', 'B', 'B1', 'C'];

export function isVehicleClass(v: unknown): v is VehicleClass {
  return typeof v === 'string' && (VEHICLE_CLASSES as readonly string[]).includes(v);
}

/** LKR amounts. Stored as DECIMAL(12,2); sent to the UI as plain JSON numbers. */
export const Money = {
  /** `38500.00 -> 38500`, `99.50 -> 99.5`; never scientific notation. Returned as a JSON number. */
  forJson(amount: Decimal | null | undefined): number | null {
    if (amount == null) return null;
    return Number(new Decimal(amount).toFixed());
  },
};

/** BigDecimal values that were not Money (ratings, coordinates): their numeric value. */
export function num(v: Decimal | null | undefined): number | null {
  return v == null ? null : Number(v.toFixed());
}

export function dec(v: Decimal.Value): Decimal {
  return new Decimal(v);
}

/**
 * Sri Lankan mobile numbers. Stored as E.164 (`+94771234567`); shown the way the UI writes them
 * (`077 123 4567`). Accepts `0771234567`, `771234567`, `+94 77 123 4567`...
 */
export const PhoneNumbers = {
  /** E.164 form of a Sri Lankan mobile number, or null if it isn't one. */
  normalizeMobile(input: string | null | undefined): string | null {
    if (input == null) return null;
    let digits = input.replace(/[ \t\n\x0B\f\r()-]/g, '');
    if (digits.startsWith('+94')) digits = digits.substring(3);
    else if (digits.startsWith('0094')) digits = digits.substring(4);
    else if (digits.startsWith('94') && digits.length === 11) digits = digits.substring(2);
    else if (digits.startsWith('0')) digits = digits.substring(1);
    return /^7\d{8}$/.test(digits) ? '+94' + digits : null;
  },

  /** `+94771234567 -> 077 123 4567`; anything else is returned unchanged. */
  display<T extends string | null | undefined>(e164: T): T {
    if (e164 == null || !e164.startsWith('+94') || e164.length !== 12) return e164;
    const local = '0' + e164.substring(3);
    return (local.substring(0, 3) + ' ' + local.substring(3, 6) + ' ' + local.substring(6)) as T;
  },
};

/** Java's Character.isWhitespace set (no-break spaces U+00A0, U+2007, U+202F are not white space). */
const JAVA_WHITESPACE = '\\t\\n\\u000B\\f\\r\\u001C-\\u001F \\u1680\\u2000-\\u2006\\u2008-\\u200A\\u2028\\u2029\\u205F\\u3000';
const STRIP = new RegExp(`^[${JAVA_WHITESPACE}]+|[${JAVA_WHITESPACE}]+$`, 'g');

/** Java regex `\\s` (ASCII white space only): use in place of JavaScript's Unicode-aware `\\s`. */
export const JS = '[ \\t\\n\\x0B\\f\\r]';

/** Java's String#strip. */
export function strip(s: string): string {
  return s.replace(STRIP, '');
}

/** `s.strip().replaceAll("\\s+", " ")`, the usual name clean-up. */
export function squash(s: string): string {
  return strip(s).replace(new RegExp(`${JS}+`, 'g'), ' ');
}

/** Java's String#isBlank. */
export function isBlank(s: string | null | undefined): boolean {
  return s == null || strip(s).length === 0;
}

/** Java's String#hashCode (32-bit, UTF-16 code units), e.g. for a new school's hue. */
export function javaHashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

/** Math.floorMod for ints. */
export function floorMod(x: number, y: number): number {
  return ((x % y) + y) % y;
}

/** Math.round(double) in Java: floor(x + 0.5). */
export function javaRound(x: number): number {
  return Math.floor(x + 0.5);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "17 Dec 2026", as the frontend shows dates (for messages people read). */
export function dayLabel(d: { dayOfMonth(): number; monthValue(): number; year(): number }): string {
  return `${d.dayOfMonth()} ${MONTHS[d.monthValue() - 1]} ${d.year()}`;
}
