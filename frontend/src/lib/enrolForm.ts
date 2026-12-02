/**
 * The online enrolment form: normalising what learners type and checking it live.
 * Pure functions (no React) so the rules are tested and match the API's checks.
 */
import { ageOn } from "./dates";
import { LICENCE_RULES, checkPriorLicence } from "./rules";
import type { Locale, PriorLicence, StartPoint } from "./types";

export interface EnrolDetails {
  name: string;
  nic: string;
  dob: string;
  phone: string;
  language: Locale;
  gender: "female" | "male";
  town: string;
  guardianName: string;
  guardianPhone: string;
  consent: boolean;
}

export type DetailKey = keyof EnrolDetails;
export type DetailErrors = Partial<Record<DetailKey, string>>;

export const EMPTY_DETAILS: EnrolDetails = { name: "", nic: "", dob: "", phone: "", language: "si", gender: "female", town: "", guardianName: "", guardianPhone: "", consent: false };

/** The order fields appear on the form: the first invalid one gets focus on submit. */
export const DETAIL_ORDER: DetailKey[] = ["name", "nic", "dob", "phone", "town", "guardianName", "guardianPhone", "consent"];

/**
 * A Sri Lankan mobile as 07XXXXXXXX, or null. Accepts +94 / 0094 / 94 / 0 prefixes, spaces and dashes
 * (the same rules as the API's normaliser).
 */
export function normalizeMobile(input: string): string | null {
  let digits = input.replace(/[\s()-]/g, "");
  if (digits.startsWith("+94")) digits = digits.slice(3);
  else if (digits.startsWith("0094")) digits = digits.slice(4);
  else if (digits.startsWith("94") && digits.length === 11) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  return /^7\d{8}$/.test(digits) ? `0${digits}` : null;
}

/** "0771234567" → "077 123 4567"; anything that isn't a mobile is returned as typed. */
export function formatMobile(input: string): string {
  const m = normalizeMobile(input);
  return m ? `${m.slice(0, 3)} ${m.slice(3, 6)} ${m.slice(6)}` : input;
}

/** NIC as the API stores it: no spaces, V/X upper-case. */
export const cleanNic = (nic: string) => nic.replace(/\s/g, "").toUpperCase();

export const NIC_PATTERN = /^(\d{9}[VX]|\d{12})$/;

// The NIC counts every year as a leap year: day 60 is always 29 February.
const NIC_MONTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Date of birth (YYYY-MM-DD) read from a Sri Lankan NIC: old 9-digit + V/X (19YY, day) or new
 * 12-digit (YYYY, day); women's day numbers have 500 added. Null when it can't be read.
 */
export function dobFromNic(nic: string): string | null {
  const n = cleanNic(nic);
  if (!NIC_PATTERN.test(n)) return null;
  const old = n.length === 10;
  const year = old ? 1900 + Number(n.slice(0, 2)) : Number(n.slice(0, 4));
  let day = Number(old ? n.slice(2, 5) : n.slice(4, 7));
  if (day > 500) day -= 500;
  if (day < 1 || day > 366) return null;
  let month = 0;
  while (day > NIC_MONTHS[month]) day -= NIC_MONTHS[month++];
  // 29 Feb in a year that isn't a leap year: the NIC has no real date to give.
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  if (month === 1 && day === 29 && !leap) return null;
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Old enough to enrol (17) but under 18: a parent or guardian joins them. */
export function isMinor(dob: string, now = new Date()): boolean {
  if (!dob || new Date(dob) > now) return false;
  const age = ageOn(dob, now);
  return age >= 17 && age < 18;
}

/** Every problem with the details as they stand (shown per field once it was touched). */
export function checkDetails(d: EnrolDetails, ctx: { heavy: boolean; start: StartPoint; prior: PriorLicence; now?: Date }): DetailErrors {
  const now = ctx.now ?? new Date();
  const e: DetailErrors = {};
  const name = d.name.trim();
  if (!name) e.name = "Enter your full name as on your NIC.";
  else if (name.split(/\s+/).length < 2) e.name = "Add your surname too, as on your NIC.";

  const nic = cleanNic(d.nic);
  if (!nic) e.nic = "Enter your NIC number.";
  else if (!NIC_PATTERN.test(nic)) e.nic = "Use 9 digits + V/X, or the new 12-digit NIC.";
  else if (!dobFromNic(nic)) e.nic = "That NIC number doesn't look right. Check the digits.";

  if (!d.dob) e.dob = "Enter your date of birth.";
  else if (new Date(d.dob) > now) e.dob = "Date of birth can't be in the future.";
  else {
    const age = ageOn(d.dob, now);
    const trialAge = ctx.heavy ? LICENCE_RULES.minAgeHeavy : LICENCE_RULES.minAgeTrial;
    const prior = ctx.heavy ? checkPriorLicence(ctx.prior, d.dob, now).dob : undefined;
    if (age < 17) e.dob = "You must be 17 or older to register for the written test.";
    else if (prior) e.dob = prior;
    else if (ctx.start.startStage === "trial" && age < trialAge) e.dob = `The DMT trial is from age ${trialAge}. Go back and choose "I have my learner's permit".`;
  }

  if (!d.phone.trim()) e.phone = "Enter your mobile number.";
  else if (!normalizeMobile(d.phone)) e.phone = "Enter a Sri Lankan mobile number, e.g. 077 123 4567.";

  if (isMinor(d.dob, now)) {
    if (d.guardianName.trim().length < 2) e.guardianName = "A parent or guardian is required for students under 18.";
    if (!d.guardianPhone.trim()) e.guardianPhone = "Enter the guardian's mobile number.";
    else if (!normalizeMobile(d.guardianPhone)) e.guardianPhone = "Enter a Sri Lankan mobile number, e.g. 077 123 4567.";
    else if (normalizeMobile(d.guardianPhone) === normalizeMobile(d.phone)) e.guardianPhone = "Use the guardian's own number, not yours.";
  }
  if (!d.consent) e.consent = "Please agree so the school can see your details.";
  return e;
}

/** Where an error the API returned while creating the enrolment belongs in the flow. */
export type ServerErrorTarget =
  | { step: 1; start?: keyof StartPoint; prior?: keyof PriorLicence }
  | { step: 2; field: DetailKey }
  | { step: 3 }
  | { step: "alert" };

export function routeEnrolError(code: string | undefined, parameter: string | undefined, status: number | undefined): ServerErrorTarget {
  if (parameter === "startStage" || parameter === "medicalDate" || parameter === "permitDate") return { step: 1, start: parameter };
  if (parameter === "priorCategory") return { step: 1, prior: "category" };
  if (parameter === "priorLicenceDate") return { step: 1, prior: "date" };
  if (code === "nic-in-use") return { step: 2, field: "nic" };
  if (code === "too-young") return { step: 2, field: "dob" };
  const fields: Record<string, DetailKey> = { name: "name", nic: "nic", dob: "dob", phone: "phone", town: "town", guardianName: "guardianName", guardianPhone: "guardianPhone", consent: "consent" };
  if (parameter && fields[parameter]) return { step: 2, field: fields[parameter] };
  if (status === 401 || code === "phone-not-verified") return { step: 3 };
  return { step: "alert" };
}
