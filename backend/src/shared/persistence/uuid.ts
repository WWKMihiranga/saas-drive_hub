import { createHash, randomUUID } from 'node:crypto';
import { v7 } from 'uuid';

/** Time-ordered UUIDv7, as Hibernate's @UuidGenerator(VERSION_7) gave every BaseEntity. */
export function uuidv7(): string {
  return v7();
}

/** java.util.UUID.randomUUID(): version 4 (used for audit rows, consent rows, outbox rows...). */
export function uuid4(): string {
  return randomUUID();
}

const HEX36 = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * java.util.UUID.fromString (JDK 21), which Spring used to convert path variables and request
 * params. Returns the canonical lower-case form, or null where Java throws IllegalArgumentException.
 */
export function javaUuidFromString(name: string): string | null {
  if (name.length === 36 && HEX36.test(name)) return name.toLowerCase();
  // fromString1
  if (name.length > 36) return null;
  const dash1 = name.indexOf('-', 0);
  const dash2 = name.indexOf('-', dash1 + 1);
  const dash3 = name.indexOf('-', dash2 + 1);
  const dash4 = name.indexOf('-', dash3 + 1);
  const dash5 = name.indexOf('-', dash4 + 1);
  if (dash1 < 0 || dash2 < 0 || dash3 < 0 || dash4 < 0 || dash5 >= 0) return null;
  const groups = [name.slice(0, dash1), name.slice(dash1 + 1, dash2), name.slice(dash2 + 1, dash3), name.slice(dash3 + 1, dash4), name.slice(dash4 + 1)];
  const bits = [32n, 16n, 16n, 16n, 48n];
  const out: string[] = [];
  for (let i = 0; i < 5; i++) {
    const v = parseLongHex(groups[i]);
    if (v === null) return null;
    const masked = BigInt.asUintN(Number(bits[i]), v);
    out.push(masked.toString(16).padStart(Number(bits[i] / 4n), '0'));
  }
  return out.join('-');
}

/** Long.parseLong(s, 16): optional sign, at least one hex digit, within the signed 64-bit range. */
function parseLongHex(s: string): bigint | null {
  const m = /^([+-]?)([0-9a-fA-F]+)$/.exec(s);
  if (!m) return null;
  let n = BigInt('0x' + m[2]);
  if (m[1] === '-') n = -n;
  if (n < -(1n << 63n) || n > (1n << 63n) - 1n) return null;
  return n;
}

/** Jackson's UUID deserializer: the 36-character form only. */
export function jacksonUuid(value: string): string | null {
  return value.length === 36 && HEX36.test(value) ? value.toLowerCase() : null;
}

/**
 * UUID.nameUUIDFromBytes: version 3 (MD5) of the raw UTF-8 bytes, no namespace. The demo seeder
 * derives its stable ids this way (DemoIds.of("sch-01")).
 */
export function nameUuid(text: string): string {
  const md5 = createHash('md5').update(Buffer.from(text, 'utf8')).digest();
  md5[6] = (md5[6] & 0x0f) | 0x30;
  md5[8] = (md5[8] & 0x3f) | 0x80;
  const hex = md5.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
