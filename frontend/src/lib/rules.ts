/**
 * Business rules shared by the mock adapter and (later) the real API.
 * Pure functions — unit tested in rules.test.ts.
 */
import type { CalEvent, DemoData, Enrolment, Skills, SkillKey, Stage, Student, Vehicle, Instructor, Package, PackageInput, VehicleInput } from "./types";
import { addDays, addMonths, ageOn, isoDay, overlaps, startOfDay } from "./dates";

/** Configurable licence rules (would come from the platform rule library, PA-07). */
export const LICENCE_RULES = {
  medicalValidMonths: 6,
  permitValidMonths: 18,
  minWaitAfterPermitMonths: 3,
  minAgeTrial: 18,
  minAgeWritten: 17,
  writtenRetakeFee: 100,
  maxWrittenAttempts: 3,
  noviceMonthlyCap: 40,
};

export const STAGES: Stage[] = ["medical", "written", "permit", "training", "trial", "licensed"];

export const SKILL_KEYS: SkillKey[] = [
  "mirrors",
  "movingOff",
  "steering",
  "reverseParking",
  "lManoeuvre",
  "roadRules",
  "speed",
  "junctions",
];

export interface LicenceDates {
  medicalExpiry: Date;
  permitExpiry?: Date;
  earliestTrial?: Date;
  trialEligibleReason?: "wait" | "age";
}

export function computeLicenceDates(enrolment: Enrolment, student: Student): LicenceDates {
  const medicalExpiry = addMonths(enrolment.medicalDate, LICENCE_RULES.medicalValidMonths);
  if (!enrolment.permitDate) return { medicalExpiry };
  const permitExpiry = addMonths(enrolment.permitDate, LICENCE_RULES.permitValidMonths);
  const afterWait = addMonths(enrolment.permitDate, LICENCE_RULES.minWaitAfterPermitMonths);
  const eighteen = addMonths(student.dob, 12 * LICENCE_RULES.minAgeTrial);
  const earliestTrial = afterWait > eighteen ? afterWait : eighteen;
  return {
    medicalExpiry,
    permitExpiry,
    earliestTrial,
    trialEligibleReason: afterWait > eighteen ? "wait" : "age",
  };
}

export function skillScore(skills: Skills): number {
  const vals = SKILL_KEYS.map((k) => skills[k]);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length; // 0..5
  return Math.round((avg / 5) * 100);
}

export function isTrialReady(skills: Skills): boolean {
  return SKILL_KEYS.every((k) => skills[k] >= 4);
}

export function stageIndex(stage: Stage): number {
  return STAGES.indexOf(stage);
}

export function balance(e: Enrolment): number {
  return Math.max(0, e.total - e.paid);
}

export type SlotProblem =
  | "past"
  | "instructor_busy"
  | "vehicle_busy"
  | "student_busy"
  | "no_permit"
  | "vehicle_docs"
  | "instructor_docs"
  | "vehicle_class"
  | "balance"
  | "maintenance"
  | "trial_too_early"
  /** Server only (api mode): outside the instructor's weekly hours, or on approved leave. */
  | "instructor_unavailable"
  | "instructor_leave";

export interface SlotCheck {
  ok: boolean;
  problems: SlotProblem[];
}

/** SRS 4.3 booking rules: validates one proposed lesson. */
export function checkSlot(args: {
  start: string;
  end: string;
  enrolment: Enrolment;
  pkg: Package;
  instructor: Instructor;
  vehicle: Vehicle;
  events: CalEvent[];
  now?: Date;
  balanceLimit?: number;
  ignoreEventId?: string;
}): SlotCheck {
  const { start, end, enrolment, pkg, instructor, vehicle, events } = args;
  const now = args.now ?? new Date();
  const problems: SlotProblem[] = [];
  if (new Date(start) < now) problems.push("past");
  if (!enrolment.permitDate) problems.push("no_permit");
  if (vehicle.status === "maintenance") problems.push("maintenance");
  if (vehicle.cls !== pkg.cls || vehicle.transmission !== pkg.transmission) problems.push("vehicle_class");
  const day = new Date(start);
  if (new Date(vehicle.revenueExpiry) < day || new Date(vehicle.insuranceExpiry) < day) problems.push("vehicle_docs");
  if (new Date(instructor.licenceExpiry) < day) problems.push("instructor_docs");
  const limit = args.balanceLimit ?? 25_000;
  if (enrolment.total - enrolment.paid > limit) problems.push("balance");

  for (const ev of events) {
    if (ev.id === args.ignoreEventId) continue;
    if (ev.status === "cancelled") continue;
    if (!overlaps(start, end, ev.start, ev.end)) continue;
    if (ev.instructorId && ev.instructorId === instructor.id) problems.push("instructor_busy");
    if (ev.vehicleId && ev.vehicleId === vehicle.id) problems.push("vehicle_busy");
    if (ev.studentId && ev.studentId === enrolment.studentId) problems.push("student_busy");
  }
  return { ok: problems.length === 0, problems: Array.from(new Set(problems)) };
}

/** Novice intake this calendar month (SRS RP-02). */
export function monthlyIntake(data: DemoData, schoolId: string, now = new Date()): number {
  return data.enrolments.filter((e) => {
    if (e.schoolId !== schoolId) return false;
    const c = new Date(e.createdAt);
    return c.getFullYear() === now.getFullYear() && c.getMonth() === now.getMonth();
  }).length;
}

export interface Deadline {
  id: string;
  enrolmentId: string;
  studentId: string;
  schoolId: string;
  kind: "medical" | "permit" | "earliestTrial";
  date: Date;
  daysLeft: number;
}

/** Computed deadline events (never stored), shown on calendars and dashboards. */
export function deadlinesFor(data: DemoData, filter: (e: Enrolment) => boolean, now = new Date()): Deadline[] {
  const out: Deadline[] = [];
  for (const e of data.enrolments.filter(filter)) {
    if (e.stage === "licensed") continue;
    const st = data.students.find((s) => s.id === e.studentId);
    if (!st) continue;
    const d = computeLicenceDates(e, st);
    const push = (kind: Deadline["kind"], date?: Date) => {
      if (!date) return;
      const daysLeft = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / 86_400_000);
      out.push({ id: `dl-${e.id}-${kind}`, enrolmentId: e.id, studentId: e.studentId, schoolId: e.schoolId, kind, date, daysLeft });
    };
    if (!e.permitDate) push("medical", d.medicalExpiry);
    else push("permit", d.permitExpiry);
    if (e.stage === "training") push("earliestTrial", d.earliestTrial);
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function canSitWritten(student: Student, now = new Date()): boolean {
  return ageOn(student.dob, now) >= LICENCE_RULES.minAgeWritten;
}

export function todayKey(now = new Date()): string {
  return isoDay(now);
}

export { addDays };

/* ------------------------------------------------------------------ */
/* Vehicles and packages forms. Same limits and wording as drivehub-api (FleetService, PackageService). */

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

/** "  wp   cab-4521 " -> "WP CAB-4521" (the API stores plates this way). */
export const normalizeReg = (reg: string) => reg.trim().replace(/\s+/g, " ").toUpperCase();

const REG = /^[A-Z0-9][A-Z0-9 -]{1,19}$/;

/** Field errors for the vehicle form; empty when it can be saved. `others` = the school's other vehicles. */
export function checkVehicle(v: VehicleInput, others: Pick<Vehicle, "reg">[], branchIds: string[], now = new Date()): FieldErrors<VehicleInput> {
  const errors: FieldErrors<VehicleInput> = {};
  const reg = normalizeReg(v.reg);
  if (!REG.test(reg)) errors.reg = "Enter the registration number, for example WP CAB-4521.";
  else if (others.some((o) => normalizeReg(o.reg) === reg)) errors.reg = `You already have a vehicle registered as ${reg}.`;
  const model = v.model.trim();
  if (!model || model.length > 80) errors.model = "Enter the make and model (up to 80 characters).";
  if (!branchIds.includes(v.branchId)) errors.branchId = "Choose one of your branches.";
  const docs = [
    ["revenueExpiry", "revenue licence"],
    ["insuranceExpiry", "insurance"],
    ["emissionExpiry", "emission test"],
  ] as const;
  const earliest = isoDay(addMonths(now, -60)), latest = isoDay(addMonths(now, 120));
  for (const [key, label] of docs) {
    const d = v[key];
    if (!d) errors[key] = `Enter the ${label} expiry date.`;
    else if (d < earliest || d > latest) errors[key] = `Check the ${label} expiry date.`;
  }
  return errors;
}

/** Field errors for the package form; empty when it can be saved. */
export function checkPackage(p: PackageInput): FieldErrors<PackageInput> {
  const errors: FieldErrors<PackageInput> = {};
  const name = p.name.trim();
  if (!name || name.length > 120) errors.name = "Enter a package name (up to 120 characters).";
  const whole = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
  if (!whole(p.lessons, 1, 100)) errors.lessons = "Choose 1 to 100 practical lessons.";
  if (!whole(p.theoryHours, 0, 100)) errors.theoryHours = "Choose 0 to 100 theory hours.";
  if (!whole(p.durationWeeks, 1, 104)) errors.durationWeeks = "Choose 1 to 104 weeks.";
  if (!whole(p.price, 1, 1_000_000)) errors.price = "Enter a price from Rs 1 to Rs 1,000,000, in whole rupees.";
  return errors;
}
