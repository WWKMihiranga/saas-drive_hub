/**
 * DMT driving licence categories (as on the back of the Sri Lankan licence card) and how they map to
 * the vehicle types the platform books lessons in. Same table as the frontend's src/lib/licence.ts.
 */
import type { VehicleClass } from './domain.js';

export type LicenceCategory = 'A1' | 'A' | 'B1' | 'B' | 'C1' | 'C' | 'CE' | 'D1' | 'D' | 'DE' | 'G1' | 'G' | 'J';

export const LICENCE_CATEGORIES: readonly LicenceCategory[] = ['A1', 'A', 'B1', 'B', 'C1', 'C', 'CE', 'D1', 'D', 'DE', 'G1', 'G', 'J'];

/** Lorries and buses: age and light-licence experience rules apply (rule library). */
export const HEAVY_CATEGORIES: readonly LicenceCategory[] = ['C1', 'C', 'CE', 'D1', 'D', 'DE'];

/** A heavy licence needs one of these light licences, held for the required years. */
export const PRIOR_LICENCE_CATEGORIES: readonly LicenceCategory[] = ['B', 'B1'];

/** The fleet vehicle a category is taught in; tractors and special-purpose vehicles have none. */
const VEHICLE: Partial<Record<LicenceCategory, VehicleClass>> = { A1: 'A', A: 'A', B1: 'B1', B: 'B', C1: 'C', C: 'C', CE: 'C', D1: 'C', D: 'C', DE: 'C' };

/** Packages saved before categories existed. */
const DEFAULTS: Record<VehicleClass, LicenceCategory[]> = { A: ['A1', 'A'], B: ['B'], B1: ['B1'], C: ['C1'] };

export function isLicenceCategory(v: unknown): v is LicenceCategory {
  return typeof v === 'string' && (LICENCE_CATEGORIES as readonly string[]).includes(v);
}

/** A package's categories, in card order; the class's defaults when none were saved. */
export function categoriesOf(p: { cls: VehicleClass; categories?: readonly string[] | null }): LicenceCategory[] {
  const saved = (p.categories ?? []).filter(isLicenceCategory);
  const list = saved.length ? saved : DEFAULTS[p.cls];
  return LICENCE_CATEGORIES.filter((c) => list.includes(c));
}

/** Vehicle types a package's lessons can be booked in (its main class first). */
export function vehicleTypes(p: { cls: VehicleClass; categories?: readonly string[] | null }): VehicleClass[] {
  const out: VehicleClass[] = [p.cls];
  for (const c of categoriesOf(p)) {
    const v = VEHICLE[c];
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

export function isHeavy(p: { cls: VehicleClass; categories?: readonly string[] | null }): boolean {
  return categoriesOf(p).some((c) => HEAVY_CATEGORIES.includes(c));
}

/**
 * The package's main vehicle (lessons, fleet, search): a car course with a motorcycle added is a car
 * course. Null when nothing is taught on the road (only tractors or special-purpose vehicles).
 */
export function mainClass(categories: readonly LicenceCategory[]): VehicleClass | null {
  if (categories.includes('B')) return 'B';
  if (categories.some((c) => HEAVY_CATEGORIES.includes(c))) return 'C';
  if (categories.includes('B1')) return 'B1';
  if (categories.includes('A1') || categories.includes('A')) return 'A';
  return null;
}
