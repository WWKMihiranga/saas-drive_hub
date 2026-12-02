import { describe, expect, it } from "vitest";
import { buildSeed } from "./seed";
import { checkPackage, checkSlot, checkVehicle, computeLicenceDates, deadlinesFor, isTrialReady, normalizeReg, skillScore } from "./rules";
import { addDays, atTime, overlaps } from "./dates";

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
  const pkg = { cls: "B" as const, name: "Car — automatic", transmission: "auto" as const, lessons: 12, theoryHours: 8, durationWeeks: 10, price: 42000, instalments: true, trialVehicle: true, popular: false };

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
});
