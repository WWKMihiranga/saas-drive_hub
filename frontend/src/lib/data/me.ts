"use client";
/** api mode: the student's own profile, reviews, and registering a new school. */
import { useDemo } from "@/lib/store";
import type { Locale, Review } from "@/lib/types";
import { apiFetch } from "./api";
import { needsApi } from "./owner";

const reload = () => useDemo.getState().refreshPortal();

/** Name, home town and language (the app's and the SMS messages'). */
export async function updateMyProfile(input: { name?: string; town?: string; language?: Locale }) {
  needsApi();
  await apiFetch("/me/profile", { method: "PATCH", body: JSON.stringify(input) });
  await reload();
}

export async function reviewSchool(enrolmentId: string, rating: number, text: string): Promise<Review> {
  needsApi();
  const r = await apiFetch<Review>(`/me/enrolments/${enrolmentId}/review`, { method: "POST", body: JSON.stringify({ rating, text }) });
  await reload();
  return r;
}

export interface SchoolApplicationInput {
  name: string;
  town: string;
  district: string;
  dmtReg: string;
  phone: string;
  languages: Locale[];
  ownerName: string;
  address: string;
  location: string;
  hours: string;
}

/** For Schools "Register your school": the signed-in applicant becomes the pending school's owner. */
export async function applyForSchool(input: SchoolApplicationInput) {
  needsApi();
  return apiFetch<{ schoolId: string; slug: string; status: string }>("/me/school-application", { method: "POST", body: JSON.stringify(input) });
}
