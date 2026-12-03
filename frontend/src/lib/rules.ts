/**
 * Business rules shared by the mock adapter and (later) the real API.
 * Pure functions — unit tested in rules.test.ts.
 */
import type { CalEvent, DemoData, Enrolment, ExamAttempt, Skills, SkillKey, Stage, StartPoint, StartStage, Student, Vehicle, Instructor, Package, PackageInput, PriorLicence, VehicleInput } from "./types";
import { PRIOR, isHeavy, mainClass, vehicleTypes } from "./licence";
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
  /** Heavy vehicles (lorries, buses): licence age; the learner's permit a year earlier. */
  minAgeHeavy: 21,
  /** Heavy vehicles: years a light licence (B or B1) must be held first. */
  heavyPriorLicenceYears: 2,
  /** Re-sits after a fail (DMT practice; the admin's rule library sets the real values). */
  writtenRetakeWaitDays: 14,
  trialRetakeWaitDays: 14,
  maxTrialAttempts: 3,
  trialRetakeFee: 1000,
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

/** `heavy`: a lorry or bus course, where the licence age is higher (rule library, 21). */
export function computeLicenceDates(enrolment: Enrolment, student: Student, heavy = false): LicenceDates {
  const medicalExpiry = addMonths(enrolment.medicalDate, LICENCE_RULES.medicalValidMonths);
  if (!enrolment.permitDate) return { medicalExpiry };
  const permitExpiry = addMonths(enrolment.permitDate, LICENCE_RULES.permitValidMonths);
  const afterWait = addMonths(enrolment.permitDate, LICENCE_RULES.minWaitAfterPermitMonths);
  const eighteen = addMonths(student.dob, 12 * (heavy ? LICENCE_RULES.minAgeHeavy : LICENCE_RULES.minAgeTrial));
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

export function balance(e: Pick<Enrolment, "total" | "paid" | "status">): number {
  // Nothing is owed on a cancelled course (its open instalments are cancelled with it).
  if (e.status === "cancelled") return 0;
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
  // Any vehicle type the package covers (car + motorcycle); the gearbox must match for its main vehicle.
  if (!vehicleTypes(pkg).includes(vehicle.cls) || (vehicle.cls === pkg.cls && vehicle.transmission !== pkg.transmission)) problems.push("vehicle_class");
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
    const pkg = data.packages.find((p) => p.id === e.packageId);
    const d = computeLicenceDates(e, st, !!pkg && isHeavy(pkg));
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
  const cats = p.categories ?? [];
  if (cats.length === 0) errors.categories = "Choose the licence categories this course is for.";
  else if (cats.length > 6) errors.categories = "Choose up to 6 categories for one course.";
  else if (!mainClass(cats)) errors.categories = "Add a category taught on the road: motorcycle, three-wheeler, car or a heavy vehicle.";
  const whole = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
  if (!whole(p.lessons, 1, 100)) errors.lessons = "Choose 1 to 100 practical lessons.";
  if (!whole(p.theoryHours, 0, 100)) errors.theoryHours = "Choose 0 to 100 theory hours.";
  if (!whole(p.durationWeeks, 1, 104)) errors.durationWeeks = "Choose 1 to 104 weeks.";
  if (!whole(p.price, 1, 1_000_000)) errors.price = "Enter a price from Rs 1 to Rs 1,000,000, in whole rupees.";
  return errors;
}

/* ------------------------------------------------------------------ */
/* Stage-wise registration. Same rules and wording as drivehub-api (EnrolmentService.startPoint). */

export const START_STAGES: StartStage[] = ["medical", "written", "training", "trial"];

/** "2026-06-02" as local midnight (Date parses a bare date as UTC). */
const localDay = (d: string) => new Date(`${d}T00:00:00`);

export const FRESH_START: StartPoint = { startStage: "medical", medicalDate: "", permitDate: "" };

/** Which dates a starting point asks for. */
export const startNeeds = (stage: StartStage) => ({ medical: stage !== "medical", permit: stage === "training" || stage === "trial" });

/**
 * Field errors for the starting point; empty when it can be saved. `dob` (yyyy-mm-dd) is checked for
 * "just the trial" when known.
 */
export function checkStartPoint(p: StartPoint, dob?: string, now = new Date(), heavy = false): FieldErrors<StartPoint> {
  const errors: FieldErrors<StartPoint> = {};
  const today = isoDay(now);
  const expired = (date: string, months: number) => isoDay(addMonths(localDay(date), months)) < today;
  if (p.startStage === "medical") return errors;
  if (p.startStage === "written") {
    const m = LICENCE_RULES.medicalValidMonths;
    if (!p.medicalDate) errors.medicalDate = "Enter the date of the medical.";
    else if (p.medicalDate > today) errors.medicalDate = "The medical date can't be in the future.";
    else if (expired(p.medicalDate, m)) errors.medicalDate = `A medical is valid for ${m} months, so this one has expired. Start from the beginning instead.`;
    return errors;
  }
  const m = LICENCE_RULES.permitValidMonths;
  if (!p.permitDate) errors.permitDate = "Enter the date on the learner's permit.";
  else if (p.permitDate > today) errors.permitDate = "The permit date can't be in the future.";
  else if (expired(p.permitDate, m)) errors.permitDate = `A learner's permit is valid for ${m} months, so this one has expired. Start from the beginning instead.`;
  if (p.medicalDate && p.permitDate && p.medicalDate > p.permitDate) errors.medicalDate = "The medical comes before the learner's permit. Check the dates.";
  const trialAge = heavy ? LICENCE_RULES.minAgeHeavy : LICENCE_RULES.minAgeTrial;
  if (p.startStage === "trial" && dob && ageOn(dob, now) < trialAge) errors.startStage = `The DMT trial is from age ${trialAge}. Choose "learner's permit" instead.`;
  return errors;
}

/** The dates that follow from a starting point (shown under the form), or null without enough input. */
export function startOutlook(p: StartPoint, dob?: string, heavy = false): { medicalValidUntil?: Date; permitValidUntil?: Date; earliestTrial?: Date } | null {
  if (p.startStage === "written" && p.medicalDate) return { medicalValidUntil: addMonths(localDay(p.medicalDate), LICENCE_RULES.medicalValidMonths) };
  if ((p.startStage === "training" || p.startStage === "trial") && p.permitDate) {
    const permit = localDay(p.permitDate);
    const afterWait = addMonths(permit, LICENCE_RULES.minWaitAfterPermitMonths);
    const ofAge = dob ? addMonths(localDay(dob), 12 * (heavy ? LICENCE_RULES.minAgeHeavy : LICENCE_RULES.minAgeTrial)) : afterWait;
    return { permitValidUntil: addMonths(permit, LICENCE_RULES.permitValidMonths), earliestTrial: ofAge > afterWait ? ofAge : afterWait };
  }
  return null;
}

/** The enrolment fields a starting point sets (mock mode; the API does the same). */
export function startFields(p: StartPoint): Partial<Enrolment> {
  if (p.startStage === "medical") return {};
  if (p.startStage === "written") return { stage: "written", startStage: "written", medicalDate: p.medicalDate };
  return {
    stage: p.startStage,
    startStage: p.startStage,
    medicalDate: p.medicalDate || p.permitDate,
    writtenDate: p.permitDate,
    writtenResult: "pass",
    writtenAttempts: 1,
    permitDate: p.permitDate,
  };
}

/**
 * False when a student who registered with a learner's permit gave no medical date: the permit date
 * stands in for it, so it shouldn't be shown as the medical (or its expiry).
 */
export function medicalDateKnown(e: Pick<Enrolment, "startStage" | "medicalDate" | "permitDate">): boolean {
  return !((e.startStage === "training" || e.startStage === "trial") && e.medicalDate === e.permitDate);
}

/* ------------------------------------------------------------------ */
/* Licence journey: the next step for the school office, and when it may be taken. Each step is
   recorded on the day it really happened (same rules as drivehub-api, EnrolmentService). */

export type StepAction = "medical" | "written" | "training" | "toTrial" | "trial" | "reapply";

export interface NextStep {
  action: StepAction;
  /** Student file button. */
  label: string;
  /** False until the day it may be recorded: the booked exam or medical, or the earliest trial date. */
  ready: boolean;
  /** Why, in a sentence (shown under the journey, since phones have no hover tooltips). */
  note: string;
  /** The booked calendar entry the result goes on. */
  exam?: CalEvent;
  /** Nothing booked yet: the result is recorded with a date, or the office books one. */
  unbooked?: boolean;
  /** Earliest date a result may carry (yyyy-mm-dd). */
  minDate?: string;
  /** "reapply": which test reached its attempt limit. */
  test?: "written" | "trial";
}

const EXAM_NAME = { medical: "NTMI medical", written: "written test", trial: "trial" } as const;
const dayOf = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** The next booked (still scheduled) entry of a type for this enrolment. */
export function bookedExam(events: CalEvent[], enrolmentId: string, type: "medical" | "written" | "trial"): CalEvent | undefined {
  return events.filter((ev) => ev.enrolmentId === enrolmentId && ev.type === type && ev.status === "scheduled").sort((a, b) => a.start.localeCompare(b.start))[0];
}

/** What the office records next for an enrolment, and whether today it may. Null once licensed or closed. */
/** `heavy`: a lorry or bus course (the trial waits for the heavy licence age). */
export function nextStep(e: Enrolment, student: Student, events: CalEvent[], now = new Date(), heavy = false): NextStep | null {
  if (e.status === "cancelled" || e.status === "completed" || e.stage === "licensed") return null;
  const today = isoDay(now);
  const exam = (type: "medical" | "written" | "trial", label: string, after: string) => {
    const ev = bookedExam(events, e.id, type);
    const name = EXAM_NAME[type];
    const cap = name[0].toUpperCase() + name.slice(1);
    // After a fail with no re-sit booked yet: the waiting period, or a new application at the limit.
    if (!ev && type !== "medical") {
      const r = retakeState(e, type);
      if (r.limit)
        return { action: "reapply" as const, test: type, label: "New DMT application", ready: true, note: `All ${r.allowed} ${name} attempts are used. Record the student's new DMT application, then book the re-sit.` };
      if (r.lastFail)
        return {
          label,
          ready: true,
          unbooked: true,
          note: `Didn't pass on ${fmtShort(r.lastFail.on)} (attempt ${r.fails} of ${r.allowed}). Book the re-sit from ${fmtShort(r.retakeFrom!)}${type === "trial" && r.lastFail.faults.length ? " after refresher lessons" : ""}.`,
        };
    }
    if (!ev) return { label, ready: true, unbooked: true, note: `No ${name} booked. Book one, or record ${type === "medical" ? "it" : "the result"} with the date it happened.` };
    if (isoDay(ev.start) > today) return { label, ready: false, exam: ev, note: `${cap} on ${dayOf(ev.start)}. You can record ${type === "medical" ? "it" : "the result"} from that day.` };
    return { label, ready: true, exam: ev, note: `${cap} was on ${dayOf(ev.start)}. Record ${type === "medical" ? "it" : "the result"} ${after}.` };
  };
  const d = computeLicenceDates(e, student, heavy);
  switch (e.stage) {
    case "medical":
      return { action: "medical", ...exam("medical", "Record medical", "to move on to the written test") };
    case "written":
      return { action: "written", minDate: e.medicalDate, ...exam("written", "Record written test result", "(a pass issues the learner's permit on that day)") };
    case "permit":
      return { action: "training", label: "Start training", ready: true, note: `Learner's permit from ${e.permitDate ? fmtShort(e.permitDate) : "the written test"}. Practical lessons can start.` };
    case "training": {
      const from = d.earliestTrial;
      const ok = !from || isoDay(from) <= today;
      const why = d.trialEligibleReason === "age" ? `when they turn ${heavy ? LICENCE_RULES.minAgeHeavy : LICENCE_RULES.minAgeTrial}` : `${LICENCE_RULES.minWaitAfterPermitMonths} months after the permit`;
      return {
        action: "toTrial",
        label: "Move to trial",
        ready: ok,
        note: from ? (ok ? `Eligible for the trial since ${fmtShort(from)}.` : `Eligible for the trial from ${fmtShort(from)} (${why}).`) : "Eligible for the trial.",
      };
    }
    case "trial":
      return { action: "trial", minDate: d.earliestTrial ? isoDay(d.earliestTrial) : e.permitDate, ...exam("trial", "Record trial result", "(a pass records the licence on that day)") };
  }
}

const fmtShort = (d: Date | string) => new Date(typeof d === "string" && d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/* ------------------------------------------------------------------ */
/* Heavy vehicle courses (lorries, buses): same rules and wording as drivehub-api (EnrolmentService.priorLicence). */

/** The first day an applicant with this light licence may join a heavy course. */
export function heavyEligibleFrom(prior: PriorLicence): Date | null {
  return prior.date ? addMonths(localDay(prior.date), 12 * LICENCE_RULES.heavyPriorLicenceYears) : null;
}

/** Field errors for the "Your current licence" section (and the applicant's age); empty when they may join. */
export function checkPriorLicence(prior: PriorLicence, dob?: string, now = new Date()): FieldErrors<PriorLicence & { dob: string }> {
  const errors: FieldErrors<PriorLicence & { dob: string }> = {};
  const today = isoDay(now);
  const years = LICENCE_RULES.heavyPriorLicenceYears;
  if (!prior.category || !PRIOR.includes(prior.category)) errors.category = "A heavy vehicle course needs a car (B) or three-wheeler (B1) licence. Choose the one held.";
  if (!prior.date) errors.date = "Enter the date that licence was issued (column 10 on the back of the card).";
  else if (prior.date > today) errors.date = "The licence date can't be in the future.";
  else {
    const from = heavyEligibleFrom(prior)!;
    if (isoDay(from) > today) errors.date = `Heavy vehicle courses need a light licence held for ${years} years. You can join from ${from.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.`;
  }
  const age = LICENCE_RULES.minAgeHeavy;
  if (dob && ageOn(dob, now) < age - 1) errors.dob = `Heavy vehicle courses are from age ${age - 1} (the licence itself from ${age}).`;
  return errors;
}

/* ------------------------------------------------------------------ */
/* Failed written tests and trials: same rules as drivehub-api (EnrolmentService.retakeState). */

export interface RetakeState {
  /** Fails since the last new DMT application. */
  fails: number;
  allowed: number;
  left: number;
  /** All attempts used: a new DMT application is needed before another re-sit. */
  limit: boolean;
  lastFail?: ExamAttempt;
  /** yyyy-mm-dd: the first day a re-sit can be booked. */
  retakeFrom?: string;
  /** DMT re-sit fee (paid at the DMT). */
  fee: number;
}

export function retakeState(e: Pick<Enrolment, "attempts" | "reapplied">, test: "written" | "trial"): RetakeState {
  const since = (e.reapplied ?? []).filter((r) => r.test === test).at(-1)?.on;
  // Fails after the latest new application count (the one that used the last attempt doesn't).
  const fails = (e.attempts ?? []).filter((a) => a.test === test && !a.passed && (!since || a.on > since));
  const allowed = test === "written" ? LICENCE_RULES.maxWrittenAttempts : LICENCE_RULES.maxTrialAttempts;
  const wait = test === "written" ? LICENCE_RULES.writtenRetakeWaitDays : LICENCE_RULES.trialRetakeWaitDays;
  const lastFail = fails.at(-1);
  return {
    fails: fails.length,
    allowed,
    left: Math.max(0, allowed - fails.length),
    limit: fails.length >= allowed,
    lastFail,
    retakeFrom: lastFail ? isoDay(addDays(localDay(lastFail.on), wait)) : undefined,
    fee: test === "written" ? LICENCE_RULES.writtenRetakeFee : LICENCE_RULES.trialRetakeFee,
  };
}

/** A booked re-sit date that breaks the waiting period or the attempt limit, as a message; undefined when fine. */
export function retakeProblem(e: Pick<Enrolment, "attempts" | "reapplied">, test: "written" | "trial", day: string): string | undefined {
  const s = retakeState(e, test);
  const name = test === "written" ? "written test" : "trial";
  if (s.limit) return `All ${s.allowed} ${name} attempts are used. Record a new DMT application on the student file first.`;
  if (s.retakeFrom && day < s.retakeFrom) return `After a failed ${name} the re-sit is from ${fmtShort(s.retakeFrom)}.`;
  return undefined;
}
