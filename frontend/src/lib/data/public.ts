/**
 * Public marketplace data (home, school search, school profile).
 * Called from server components. In "mock" mode it derives everything from the local seed,
 * exactly as the pages did before; in "api" mode it calls drivehub-api.
 */
import { cache } from "react";
import { BRANCHES, INSTRUCTORS, PACKAGES, SCHOOLS, buildSeed } from "@/lib/seed";
import type { FeaturedReview, Package, PublicStats, Review, School, SchoolProfileData, SchoolSummary, VehicleClass } from "@/lib/types";
import { apiFetch } from "./api";
import { USE_API } from "./config";

const CLASSES: VehicleClass[] = ["B", "A", "B1", "C"];

/**
 * School profile pages are statically generated on first visit and refreshed in the background
 * (ISR), matching the API's own Cache-Control: max-age=60. Home and search render per request.
 */
const PROFILE_REVALIDATE_SECONDS = 60;

/** Listed schools in featured order (search filters them in the browser). */
export const getSchoolList = cache(async (): Promise<SchoolSummary[]> => {
  if (USE_API) return apiFetch<SchoolSummary[]>("/public/schools");
  return SCHOOLS.filter((s) => s.status === "active").map(mockSummary);
});

/** A school's public profile, or null when it isn't listed. */
export const getSchoolProfile = cache(async (slug: string): Promise<SchoolProfileData | null> => {
  if (USE_API) {
    try {
      return await apiFetch<SchoolProfileData>(`/public/schools/${encodeURIComponent(slug)}`, { revalidate: PROFILE_REVALIDATE_SECONDS });
    } catch (e) {
      if ((e as { status?: number }).status === 404) return null;
      throw e;
    }
  }
  // The mock demo also shows pending schools' pages ("Awaiting verification").
  const school = SCHOOLS.find((s) => s.slug === slug);
  if (!school) return null;
  return {
    school: mockSummary(school),
    branches: BRANCHES.filter((b) => b.schoolId === school.id),
    instructors: INSTRUCTORS.filter((i) => i.schoolId === school.id),
    packages: PACKAGES.filter((p) => p.schoolId === school.id),
  };
});

/** Published reviews of a school, newest first. */
export const getSchoolReviews = cache(async (slug: string): Promise<Review[]> => {
  if (USE_API) {
    try {
      return await apiFetch<Review[]>(`/public/schools/${encodeURIComponent(slug)}/reviews`, { revalidate: PROFILE_REVALIDATE_SECONDS });
    } catch (e) {
      if ((e as { status?: number }).status === 404) return [];
      throw e;
    }
  }
  const school = SCHOOLS.find((s) => s.slug === slug);
  return school ? demoReviews().filter((r) => r.schoolId === school.id) : [];
});

/** Latest reviews across schools, for the home page. */
export const getFeaturedReviews = cache(async (): Promise<FeaturedReview[]> => {
  if (USE_API) return apiFetch<FeaturedReview[]>("/public/reviews/featured", { query: { limit: "6" } });
  return demoReviews()
    .slice(0, 6)
    .map((r) => ({ ...r, schoolName: SCHOOLS.find((s) => s.id === r.schoolId)!.name }));
});

/** Home page figures. */
export const getPublicStats = cache(async (): Promise<PublicStats> => {
  if (USE_API) return apiFetch<PublicStats>("/public/stats");
  const active = SCHOOLS.filter((s) => s.status === "active");
  // The demo has always priced categories over every package in the seed.
  const classes = Object.fromEntries(CLASSES.map((c) => [c, classStats(PACKAGES.filter((p) => p.cls === c))])) as PublicStats["classes"];
  return {
    activeSchools: active.length,
    avgPassRate: Math.round(active.reduce((a, s) => a + s.passRate, 0) / active.length),
    carFrom: Math.min(...PACKAGES.filter((p) => p.cls === "B").map((p) => p.price)),
    classes,
  };
});

/** Slugs to pre-render for the static (mock) export. The API build renders on request. */
export function staticSchoolSlugs(): { slug: string }[] {
  return USE_API ? [] : SCHOOLS.map((s) => ({ slug: s.slug }));
}

/* ------------------------------ mock only ------------------------------ */

/** Demo "nearby" groups (the API keeps these in its `town` table as areas). */
const NEAR_GROUPS = [
  ["Nugegoda", "Maharagama", "Kottawa"],
  ["Kelaniya", "Negombo", "Kadawatha", "Peliyagoda"],
];

function mockSummary(s: School): SchoolSummary {
  const pkgs = PACKAGES.filter((p) => p.schoolId === s.id);
  const fromPrice: SchoolSummary["fromPrice"] = {};
  if (pkgs.length) fromPrice.all = Math.min(...pkgs.map((p) => p.price));
  for (const c of CLASSES) {
    const xs = pkgs.filter((p) => p.cls === c).map((p) => p.price);
    if (xs.length) fromPrice[c] = Math.min(...xs);
  }
  const branches = BRANCHES.filter((b) => b.schoolId === s.id);
  const towns = new Set([s.town, ...branches.map((b) => b.town), ...(NEAR_GROUPS.find((g) => g.includes(s.town)) ?? [])]);
  return { ...s, fromPrice, pin: branches[0] && { lat: branches[0].lat, lon: branches[0].lon }, serviceTowns: [...towns] };
}

function classStats(pkgs: Package[]) {
  const min = (tr: "manual" | "auto") => {
    const xs = pkgs.filter((p) => p.transmission === tr).map((p) => p.price);
    return xs.length ? Math.min(...xs) : null;
  };
  return {
    packages: pkgs.length,
    manualFrom: min("manual"),
    autoFrom: min("auto"),
    avgWeeks: Math.round(pkgs.reduce((a, p) => a + p.durationWeeks, 0) / Math.max(1, pkgs.length)),
    avgLessons: Math.round(pkgs.reduce((a, p) => a + p.lessons, 0) / Math.max(1, pkgs.length)),
  };
}

/** Reviews as the demo showed them (fixed date, so the copy never shifts). */
const demoReviews = () => buildSeed(new Date("2026-11-16T09:00:00")).reviews;
