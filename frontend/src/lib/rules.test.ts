import { describe, expect, it } from "vitest";
import { buildSeed } from "./seed";
import { FRESH_START, checkPackage, checkPriorLicence, checkSlot, checkStartPoint, checkVehicle, computeLicenceDates, deadlinesFor, isTrialReady, medicalDateKnown, nextStep, normalizeReg, retakeProblem, retakeState, skillScore, startFields, startOutlook } from "./rules";
import { addDays, atTime, overlaps } from "./dates";
import type { CalEvent, Enrolment, Student } from "./types";

const today = new Date("2026-11-16T09:00:00");
const data = buildSeed(today);

describe("seed data", () => {
  it("has no double-booked instructor, vehicle or student", () => {
    const evs = data.events.filter((e) => e.type === "lesson" || e.type === "trial" || e.type === "theory");
    for (let i = 0; i < evs.length; i++)
      for (let j = i + 1; j < evs.length; j++) {
        const a = evs[i], b = evs[j];
        if (!overlaps(a.start, a.end, b.start, b.end)) continue;
        if (a.type === "trial" || b.type === "trial") continue;
        if (a.type === "theory" && b.type === "theory") continue;
        expect(a.instructorId && a.instructorId === b.instructorId, `${a.id}/${b.id} instructor`).toBeFalsy();
        expect(a.vehicleId && a.vehicleId === b.vehicleId, `${a.id}/${b.id} vehicle`).toBeFalsy();
        expect(a.studentId && a.studentId === b.studentId, `${a.id}/${b.id} student`).toBeFalsy();
      }
  });
  it("is deterministic for a day", () => {
    expect(buildSeed(today).events.length).toBe(data.events.length);
  });
  it("gives the demo student two schools", () => {
    expect(data.enrolments.filter((e) => e.studentId === "stu-01").map((e) => e.schoolId).sort()).toEqual(["sch-01", "sch-02"]);
  });
});

describe("licence dates", () => {
  it("earliest trial is 3 months after permit for adults", () => {
    const e = data.enrolments[0];
    const s = data.students[0];
    const d = computeLicenceDates(e, s);
    expect(d.earliestTrial!.getTime()).toBeGreaterThan(new Date(e.permitDate!).getTime());
    expect(d.permitExpiry!.getTime()).toBeGreaterThan(d.earliestTrial!.getTime());
  });
  it("deadlines are sorted", () => {
    const dl = deadlinesFor(data, (e) => e.schoolId === "sch-01", today);
    for (let i = 1; i < dl.length; i++) expect(dl[i].date >= dl[i - 1].date).toBe(true);
  });
});

describe("checkSlot", () => {
  const e = data.enrolments[0];
  const pkg = data.packages.find((p) => p.id === e.packageId)!;
  const instructor = data.instructors.find((i) => i.id === e.instructorId)!;
  const vehicle = data.vehicles.find((v) => v.cls === pkg.cls && v.transmission === pkg.transmission && v.schoolId === e.schoolId)!;

  it("accepts a free future slot", () => {
    const day = addDays(today, 20);
    const start = atTime(day, 5).toISOString();
    const end = atTime(day, 6).toISOString();
    expect(checkSlot({ start, end, enrolment: e, pkg, instructor, vehicle, events: data.events, now: today }).ok).toBe(true);
  });
  it("rejects a slot that clashes with the instructor", () => {
    const busy = data.events.find((x) => x.instructorId === instructor.id && new Date(x.start) > today && x.type === "lesson")!;
    const r = checkSlot({ start: busy.start, end: busy.end, enrolment: e, pkg, instructor, vehicle, events: data.events, now: today });
    expect(r.ok).toBe(false);
    expect(r.problems).toContain("instructor_busy");
  });
  it("rejects a past slot and a wrong vehicle class", () => {
    const moto = data.vehicles.find((v) => v.cls === "A")!;
    const r = checkSlot({ start: addDays(today, -1).toISOString(), end: today.toISOString(), enrolment: e, pkg, instructor, vehicle: moto, events: [], now: today });
    expect(r.problems).toEqual(expect.arrayContaining(["past", "vehicle_class"]));
  });
});

describe("skills", () => {
  it("scores and readiness", () => {
    const s = { mirrors: 5, movingOff: 5, steering: 5, reverseParking: 4, lManoeuvre: 4, roadRules: 5, speed: 4, junctions: 4 };
    expect(skillScore(s)).toBe(90);
    expect(isTrialReady(s)).toBe(true);
    expect(isTrialReady({ ...s, junctions: 3 })).toBe(false);
  });
});

describe("vehicle and package forms", () => {
  const vehicle = {
    branchId: "br-01", reg: "  wp   cad-9001 ", model: "Toyota Vitz", cls: "B" as const, transmission: "auto" as const,
    revenueExpiry: "2027-06-30", insuranceExpiry: "2027-05-31", emissionExpiry: "2027-06-15",
  };
  const pkg = { cls: "B" as const, categories: ["B" as const], name: "Car (automatic)", transmission: "auto" as const, lessons: 12, theoryHours: 8, durationWeeks: 10, price: 42000, instalments: true, trialVehicle: true, popular: false };

  it("normalises plates the way the API stores them", () => {
    expect(normalizeReg(vehicle.reg)).toBe("WP CAD-9001");
  });

  it("accepts a complete vehicle and rejects a duplicate plate or a foreign branch", () => {
    expect(checkVehicle(vehicle, [{ reg: "WP CAB-4521" }], ["br-01"], today)).toEqual({});
    expect(checkVehicle(vehicle, [{ reg: "wp cad-9001" }], ["br-01"], today).reg).toMatch(/already have/);
    expect(checkVehicle(vehicle, [], ["br-02"], today).branchId).toBeDefined();
  });

  it("needs every document date, within a sensible range", () => {
    expect(checkVehicle({ ...vehicle, emissionExpiry: "" }, [], ["br-01"], today).emissionExpiry).toMatch(/Enter/);
    expect(checkVehicle({ ...vehicle, insuranceExpiry: "2099-01-01" }, [], ["br-01"], today).insuranceExpiry).toMatch(/Check/);
  });

  it("checks package ranges like the API", () => {
    expect(checkPackage(pkg)).toEqual({});
    expect(Object.keys(checkPackage({ ...pkg, name: " ", lessons: 0, durationWeeks: 0, price: 41000.5 })).sort()).toEqual(["durationWeeks", "lessons", "name", "price"]);
  });

  it("needs licence categories with something taught on the road", () => {
    expect(checkPackage({ ...pkg, categories: [] }).categories).toMatch(/Choose the licence categories/);
    expect(checkPackage({ ...pkg, categories: ["G1", "J"] }).categories).toMatch(/taught on the road/);
    expect(checkPackage({ ...pkg, categories: ["A1", "A", "B"] })).toEqual({});
  });
});

describe("stage-wise registration", () => {
  const now = new Date("2026-11-16T09:00:00");
  const start = (p: Partial<typeof FRESH_START>) => ({ ...FRESH_START, ...p });

  it("from the beginning needs nothing and changes nothing", () => {
    expect(checkStartPoint(FRESH_START, undefined, now)).toEqual({});
    expect(startFields(FRESH_START)).toEqual({});
  });

  it("medical done needs a medical date within its 6 months", () => {
    expect(checkStartPoint(start({ startStage: "written" }), undefined, now).medicalDate).toMatch(/Enter the date/);
    expect(checkStartPoint(start({ startStage: "written", medicalDate: "2026-11-17" }), undefined, now).medicalDate).toMatch(/future/);
    expect(checkStartPoint(start({ startStage: "written", medicalDate: "2026-05-15" }), undefined, now).medicalDate).toMatch(/expired/);
    expect(checkStartPoint(start({ startStage: "written", medicalDate: "2026-05-16" }), undefined, now)).toEqual({});
    expect(startFields(start({ startStage: "written", medicalDate: "2026-09-01" }))).toEqual({ stage: "written", startStage: "written", medicalDate: "2026-09-01" });
  });

  it("a permit holder needs a permit within its 18 months, after the medical", () => {
    expect(checkStartPoint(start({ startStage: "training" }), undefined, now).permitDate).toMatch(/Enter the date/);
    expect(checkStartPoint(start({ startStage: "training", permitDate: "2025-05-15" }), undefined, now).permitDate).toMatch(/expired/);
    expect(checkStartPoint(start({ startStage: "training", permitDate: "2026-06-01", medicalDate: "2026-07-01" }), undefined, now).medicalDate).toMatch(/before the learner's permit/);
    expect(checkStartPoint(start({ startStage: "training", permitDate: "2026-06-01" }), undefined, now)).toEqual({});
    // Without a medical date the permit date stands in, and the written test counts as passed once.
    expect(startFields(start({ startStage: "training", permitDate: "2026-06-01" }))).toMatchObject({ stage: "training", medicalDate: "2026-06-01", writtenResult: "pass", writtenAttempts: 1, permitDate: "2026-06-01" });
  });

  it("a stand-in medical date isn't shown as the medical", () => {
    expect(medicalDateKnown({ startStage: "training", medicalDate: "2026-06-01", permitDate: "2026-06-01" })).toBe(false);
    expect(medicalDateKnown({ startStage: "training", medicalDate: "2026-05-01", permitDate: "2026-06-01" })).toBe(true);
    // Recorded here on the same day (no start stage): a real date.
    expect(medicalDateKnown({ medicalDate: "2026-06-01", permitDate: "2026-06-01" })).toBe(true);
  });

  it("just the trial is for 18 and over", () => {
    const trial = start({ startStage: "trial", permitDate: "2026-06-01" });
    expect(checkStartPoint(trial, "2009-01-01", now).startStage).toMatch(/from age 18/);
    expect(checkStartPoint(trial, "2001-01-01", now)).toEqual({});
  });

  it("works out the permit expiry and the earliest trial", () => {
    const o = startOutlook(start({ startStage: "training", permitDate: "2026-10-01" }), "2001-01-01")!;
    expect(o.permitValidUntil!.toDateString()).toBe(new Date("2028-04-01T00:00:00").toDateString());
    expect(o.earliestTrial!.toDateString()).toBe(new Date("2027-01-01T00:00:00").toDateString());
    // Under 18: the trial waits for the birthday.
    expect(startOutlook(start({ startStage: "training", permitDate: "2026-10-01" }), "2009-03-10")!.earliestTrial!.toDateString()).toBe(new Date("2027-03-10T00:00:00").toDateString());
  });
});

describe("licence journey: next step", () => {
  const now = new Date("2026-11-16T09:00:00");
  const student = { id: "s", dob: "2000-01-01" } as Student;
  const enr = (over: Partial<Enrolment>) => ({ id: "e", status: "active", stage: "medical", medicalDate: "2026-11-01", writtenAttempts: 0, trialAttempts: 0, ...over }) as Enrolment;
  const exam = (type: CalEvent["type"], start: string, status: CalEvent["status"] = "scheduled") => ({ id: `${type}-${start}`, enrolmentId: "e", type, start, end: start, status }) as CalEvent;

  it("a booked medical can be recorded only from its day", () => {
    const future = nextStep(enr({}), student, [exam("medical", "2026-11-20T08:30:00")], now)!;
    expect(future).toMatchObject({ action: "medical", ready: false });
    expect(future.note).toMatch(/from that day/);
    expect(nextStep(enr({}), student, [exam("medical", "2026-11-16T08:30:00")], now)!.ready).toBe(true);
  });

  it("with nothing booked the office records it with a date, or books one", () => {
    expect(nextStep(enr({}), student, [], now)).toMatchObject({ action: "medical", ready: true, unbooked: true });
    expect(nextStep(enr({ stage: "written" }), student, [exam("written", "2026-11-01T09:00:00", "completed")], now)).toMatchObject({ action: "written", ready: true, unbooked: true, minDate: "2026-11-01" });
  });

  it("the written test result waits for the test day", () => {
    const s = nextStep(enr({ stage: "written" }), student, [exam("written", "2026-11-24T09:00:00")], now)!;
    expect(s).toMatchObject({ action: "written", ready: false, label: "Record written test result" });
    expect(s.exam?.id).toBe("written-2026-11-24T09:00:00");
  });

  it("move to trial waits for the earliest trial date", () => {
    expect(nextStep(enr({ stage: "training", permitDate: "2026-10-01" }), student, [], now)).toMatchObject({ action: "toTrial", ready: false });
    expect(nextStep(enr({ stage: "training", permitDate: "2026-08-01" }), student, [], now)).toMatchObject({ action: "toTrial", ready: true });
    // Under 18: waits for the birthday even after the 3 months.
    expect(nextStep(enr({ stage: "training", permitDate: "2026-06-01" }), { ...student, dob: "2009-03-10" }, [], now)!.note).toMatch(/turn 18/);
  });

  it("nothing to do once licensed or cancelled", () => {
    expect(nextStep(enr({ stage: "licensed", status: "completed" }), student, [], now)).toBeNull();
    expect(nextStep(enr({ status: "cancelled" }), student, [], now)).toBeNull();
  });
});

describe("heavy vehicle courses", () => {
  const now = new Date("2026-11-16T09:00:00");
  it("need a car or three-wheeler licence held for 2 years, from age 20", () => {
    expect(checkPriorLicence({ category: "", date: "" }, undefined, now)).toMatchObject({ category: expect.any(String), date: expect.any(String) });
    expect(checkPriorLicence({ category: "B", date: "2025-06-01" }, undefined, now).date).toMatch(/You can join from 1 Jun 2027/);
    expect(checkPriorLicence({ category: "B1", date: "2024-11-16" }, undefined, now)).toEqual({});
    expect(checkPriorLicence({ category: "B", date: "2020-01-01" }, "2007-06-01", now).dob).toMatch(/from age 20/);
  });

  it("wait for age 21 for the trial", () => {
    const e = { medicalDate: "2026-01-01", permitDate: "2026-06-01" } as Enrolment;
    const s = { dob: "2006-03-01" } as Student;
    expect(computeLicenceDates(e, s).trialEligibleReason).toBe("wait");
    const heavy = computeLicenceDates(e, s, true);
    expect(heavy.trialEligibleReason).toBe("age");
    expect(heavy.earliestTrial!.getFullYear()).toBe(2027);
  });
});

describe("failed tests and re-sits", () => {
  const now = new Date("2026-11-16T09:00:00");
  const fail = (test: "written" | "trial", on: string) => ({ test, on, passed: false, faults: [] });
  const base = { id: "e", status: "active", stage: "written", medicalDate: "2026-09-01", writtenAttempts: 1, trialAttempts: 0 } as Enrolment;
  const student = { id: "s", dob: "2000-01-01" } as Student;

  it("a fail sets the re-sit date and counts against the limit", () => {
    const e = { ...base, attempts: [fail("written", "2026-11-10")] };
    expect(retakeState(e, "written")).toMatchObject({ fails: 1, allowed: 3, left: 2, limit: false, retakeFrom: "2026-11-24" });
    expect(retakeProblem(e, "written", "2026-11-20")).toMatch(/re-sit is from 24 Nov 2026/);
    expect(retakeProblem(e, "written", "2026-11-24")).toBeUndefined();
  });

  it("the limit needs a new application; then the count starts again", () => {
    const three = [fail("written", "2026-08-01"), fail("written", "2026-09-01"), fail("written", "2026-10-01")];
    expect(retakeProblem({ attempts: three }, "written", "2026-12-01")).toMatch(/new DMT application/);
    expect(retakeState({ attempts: three, reapplied: [{ test: "written", on: "2026-10-20" }] }, "written")).toMatchObject({ fails: 0, limit: false });
  });

  it("the student file says what to do next", () => {
    const once = nextStep({ ...base, attempts: [fail("written", "2026-11-10")] }, student, [], now)!;
    expect(once).toMatchObject({ action: "written", unbooked: true });
    expect(once.note).toMatch(/attempt 1 of 3\). Book the re-sit from 24 Nov 2026/);
    const limit = nextStep({ ...base, attempts: [fail("written", "2026-08-01"), fail("written", "2026-09-01"), fail("written", "2026-10-01")] }, student, [], now)!;
    expect(limit).toMatchObject({ action: "reapply", test: "written", label: "New DMT application" });
  });
});
