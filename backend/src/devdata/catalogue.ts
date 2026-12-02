/** Shape of resources/devdata/demo-catalogue.json (the frontend's seed catalogue). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resourcesDir } from '../shared/resources.js';
import { nameUuid } from '../shared/persistence/uuid.js';

export interface SchoolRow {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  about: string;
  town: string;
  district: string;
  dmtReg: string;
  verified: boolean;
  status: string;
  rating: number;
  reviewCount: number;
  passRate: number;
  yearsActive: number;
  languages: string[];
  classes: string[];
  femaleInstructors: boolean;
  phone: string;
  monogram: string;
  hue: number;
  photos: string[];
  plan: string;
}
export interface BranchRow {
  id: string;
  schoolId: string;
  name: string;
  address: string;
  town: string;
  lat: number;
  lon: number;
  hours: string;
}
export interface InstructorRow {
  id: string;
  schoolId: string;
  branchId: string;
  name: string;
  gender: string;
  languages: string[];
  classes: string[];
  licenceNo: string;
  licenceExpiry: string;
  rating: number;
  years: number;
}
export interface VehicleRow {
  id: string;
  schoolId: string;
  branchId: string;
  reg: string;
  model: string;
  cls: string;
  transmission: string;
  revenueExpiry: string;
  insuranceExpiry: string;
  emissionExpiry: string;
  status: string;
}
export interface PackageRow {
  id: string;
  schoolId: string;
  cls: string;
  name: string;
  transmission: string;
  lessons: number;
  theoryHours: number;
  durationWeeks: number;
  price: number;
  instalments: boolean;
  trialVehicle: boolean;
  popular: boolean | null;
  sort: number;
}
export interface ReviewRow {
  id: string;
  schoolId: string;
  author: string;
  town: string;
  rating: number;
  text: string;
  cls: string;
  daysAgo: number;
}

export interface Catalogue {
  schools: SchoolRow[];
  branches: BranchRow[];
  instructors: InstructorRow[];
  vehicles: VehicleRow[];
  packages: PackageRow[];
  reviews: ReviewRow[];
  /** NAMES in seed.ts: the 40 demo learners. */
  names: { name: string; gender: string; language: string; town: string }[];
  /** PLAN in seed.ts: school, package number, stage and weeks since enrolling, index-aligned with names. */
  plan: { school: string; pkg: number; stage: string; weeksIn: number }[];
}

export function loadCatalogue(): Catalogue {
  return JSON.parse(readFileSync(resolve(resourcesDir(), 'devdata/demo-catalogue.json'), 'utf8'));
}

/** Stable UUIDs for demo records, derived from the frontend's readable ids ("sch-01", "ins-02"). */
export const DemoIds = {
  of(demoId: string): string {
    return nameUuid('drivehub-demo/' + demoId);
  },
};
