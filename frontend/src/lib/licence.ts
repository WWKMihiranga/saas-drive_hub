/**
 * DMT driving licence categories (as on the back of the Sri Lankan licence card), how packages use
 * them, and the vehicle types lessons are booked in. Same table as drivehub-api (shared/domain/licence.ts).
 * Pure, unit tested.
 */
import type { LicenceCategory, Package, VehicleClass } from "./types";

export interface CategoryInfo {
  code: LicenceCategory;
  /** Short everyday name. */
  name: string;
  /** What the DMT category covers. */
  detail: string;
  group: "motorcycle" | "light" | "heavy" | "other";
}

/** In card order. Definitions: Motor Traffic Act categories as printed on the licence card. */
export const CATEGORIES: CategoryInfo[] = [
  { code: "A1", name: "Light motorcycle", detail: "Engine up to 100cc", group: "motorcycle" },
  { code: "A", name: "Motorcycle", detail: "Engine over 100cc", group: "motorcycle" },
  { code: "B1", name: "Three-wheeler", detail: "Motor tricycle or van, up to 1,000 kg", group: "light" },
  { code: "B", name: "Car", detail: "Car or dual purpose, up to 3,500 kg and 9 seats", group: "light" },
  { code: "C1", name: "Light lorry", detail: "3,500 to 17,000 kg", group: "heavy" },
  { code: "C", name: "Lorry", detail: "Over 17,000 kg", group: "heavy" },
  { code: "CE", name: "Heavy lorry with trailer", detail: "Lorry with a trailer over 750 kg, articulated", group: "heavy" },
  { code: "D1", name: "Light bus", detail: "9 to 33 seats", group: "heavy" },
  { code: "D", name: "Bus", detail: "Large motor coach", group: "heavy" },
  { code: "DE", name: "Bus with trailer", detail: "Coach with a trailer, or articulated", group: "heavy" },
  { code: "G1", name: "Hand tractor", detail: "Two-wheel tractor with trailer", group: "other" },
  { code: "G", name: "Land vehicle", detail: "Agricultural tractor", group: "other" },
  { code: "J", name: "Special purpose", detail: "Construction and loading machines", group: "other" },
];

export const CATEGORY = Object.fromEntries(CATEGORIES.map((c) => [c.code, c])) as Record<LicenceCategory, CategoryInfo>;
export const CATEGORY_CODES = CATEGORIES.map((c) => c.code);

export const GROUP_LABEL: Record<CategoryInfo["group"], string> = {
  motorcycle: "Motorcycles",
  light: "Light vehicles",
  heavy: "Heavy vehicles",
  other: "Tractors and machines",
};

/** Lorries and buses: minimum age and light-licence experience apply (rule library). */
export const HEAVY: LicenceCategory[] = ["C1", "C", "CE", "D1", "D", "DE"];
/** The light licences a heavy course needs. */
export const PRIOR: LicenceCategory[] = ["B", "B1"];

/** Common Sri Lankan packages, one tap in the package form. */
export const PRESETS: { label: string; categories: LicenceCategory[] }[] = [
  { label: "Car", categories: ["B"] },
  { label: "Car + motorcycle", categories: ["A1", "A", "B"] },
  { label: "Motorcycle", categories: ["A1", "A"] },
  { label: "Three-wheeler", categories: ["B1"] },
  { label: "Car + three-wheeler", categories: ["B1", "B"] },
  { label: "Light lorry", categories: ["C1"] },
  { label: "Bus", categories: ["D1", "D"] },
];

const VEHICLE: Partial<Record<LicenceCategory, VehicleClass>> = { A1: "A", A: "A", B1: "B1", B: "B", C1: "C", C: "C", CE: "C", D1: "C", D: "C", DE: "C" };
const DEFAULTS: Record<VehicleClass, LicenceCategory[]> = { A: ["A1", "A"], B: ["B"], B1: ["B1"], C: ["C1"] };

/** Card order, duplicates removed. */
export const sortCategories = (list: LicenceCategory[]) => CATEGORY_CODES.filter((c) => list.includes(c));

/** A package's categories; its class's defaults for packages saved before categories existed. */
export function categoriesOf(p: Pick<Package, "cls" | "categories">): LicenceCategory[] {
  return sortCategories(p.categories?.length ? p.categories : DEFAULTS[p.cls]);
}

/** Vehicle types the package's lessons can be booked in (main class first). */
export function vehicleTypes(p: Pick<Package, "cls" | "categories">): VehicleClass[] {
  const out: VehicleClass[] = [p.cls];
  for (const c of categoriesOf(p)) {
    const v = VEHICLE[c];
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

export const isHeavy = (p: Pick<Package, "cls" | "categories">) => categoriesOf(p).some((c) => HEAVY.includes(c));

/** Main vehicle (lessons, fleet, search): a car course with a motorcycle added is a car course. */
export function mainClass(categories: LicenceCategory[]): VehicleClass | null {
  if (categories.includes("B")) return "B";
  if (categories.some((c) => HEAVY.includes(c))) return "C";
  if (categories.includes("B1")) return "B1";
  if (categories.includes("A1") || categories.includes("A")) return "A";
  return null;
}

/** "Car + Motorcycle", "Light lorry + Light bus": one name per kind of vehicle, main one first. */
export function packageTitle(p: Pick<Package, "cls" | "categories">): string {
  const cats = categoriesOf(p);
  const parts: string[] = [];
  const add = (s: string) => !parts.includes(s) && parts.push(s);
  const main = mainClass(cats);
  const byClass: Record<VehicleClass, string> = { B: "Car", A: "Motorcycle", B1: "Three-wheeler", C: "Heavy vehicle" };
  // Heavy courses read better by what they are (lorry, bus) than as "heavy vehicle".
  const heavyNames = cats.filter((c) => HEAVY.includes(c)).map((c) => CATEGORY[c].name);
  if (main === "C") heavyNames.slice(0, 2).forEach(add);
  else if (main) add(byClass[main]);
  for (const c of cats) {
    const v = VEHICLE[c];
    if (v && v !== main) add(v === "C" ? CATEGORY[c].name : byClass[v]);
    if (!v) add(CATEGORY[c].name);
  }
  return parts.slice(0, 3).join(" + ");
}
