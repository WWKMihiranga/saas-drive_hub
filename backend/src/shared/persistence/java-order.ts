/**
 * Iteration order of a java.util.HashSet<UUID>, which is what Hibernate loads an @ElementCollection
 * Set into (event attendees). Elements are added in the order the database returned them; HashSet
 * then iterates by bucket (UUID#hashCode spread by HashMap#hash, over a table that started at 16
 * and doubled past 75 % load), keeping insertion order within a bucket.
 */
const MASK64 = (1n << 64n) - 1n;

function signed64(hex: string): bigint {
  return BigInt.asIntN(64, BigInt('0x' + hex));
}

/** java.util.UUID#hashCode */
export function javaUuidHash(uuid: string): number {
  const hex = uuid.replace(/-/g, '');
  const hilo = (signed64(hex.slice(0, 16)) ^ signed64(hex.slice(16))) & MASK64;
  const hi = Number(BigInt.asIntN(32, hilo >> 32n));
  const lo = Number(BigInt.asIntN(32, hilo));
  return (hi ^ lo) | 0;
}

/** HashMap#hash: h ^ (h >>> 16) */
function spread(h: number): number {
  return (h ^ (h >>> 16)) | 0;
}

export function javaHashSetOrder(insertionOrder: string[]): string[] {
  const unique: string[] = [];
  for (const x of insertionOrder) if (!unique.includes(x)) unique.push(x);
  let capacity = 16;
  while (unique.length > capacity * 0.75) capacity *= 2;
  return unique
    .map((id, i) => ({ id, i, bucket: spread(javaUuidHash(id)) & (capacity - 1) }))
    .sort((a, b) => a.bucket - b.bucket || a.i - b.i)
    .map((x) => x.id);
}
