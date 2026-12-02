import { describe, expect, it } from "vitest";
import { cashPosition, collectedByPackage, collections, enrolmentsByMonth, instructorRows, lessonsByWeek, moneyByMonth, profitLossTable, stageCounts, studentsTable } from "./reports";
import { compact, ticksFor } from "../components/charts/ticks";
import { toCsv, toXlsx } from "./export";
import type { CalEvent, Enrolment, Expense, Instructor, Package, Payment } from "./types";

const now = new Date("2026-12-10T09:00:00");
const pay = (id: string, over: Partial<Payment>): Payment => ({ id, enrolmentId: "e1", schoolId: "s", studentId: "st1", amount: 10000, method: "cash", date: "2026-12-02T10:00:00", status: "paid", ref: "PH", label: "Deposit", ...over });
const payments = [
  pay("a", {}),
  pay("b", { date: "2026-11-15T10:00:00", amount: 40000, enrolmentId: "e2" }),
  pay("c", { status: "due", date: "2026-12-20T00:00:00", amount: 5000 }),
  pay("d", { status: "due", date: "2027-02-20T00:00:00", amount: 7000 }),
  pay("e", { status: "overdue", date: "2026-12-01T00:00:00", amount: 3000 }),
];
const expenses: Expense[] = [
  { id: "x1", category: "rent", amount: 30000, date: "2026-11-01", method: "bank" },
  { id: "x2", category: "fuel", amount: 4000, date: "2026-12-03", method: "cash", vehicleId: "v" },
];
const en = (id: string, over: Partial<Enrolment>) => ({ id, studentId: "st1", schoolId: "s", packageId: "p1", instructorId: "i1", branchId: "b", status: "active", stage: "training", createdAt: "2026-12-01T00:00:00", total: 40000, paid: 10000, ...over }) as Enrolment;

describe("money", () => {
  it("collected, spent, profit and margin by month", () => {
    const m = moneyByMonth(["2026-12", "2026-11"], payments, expenses);
    expect(m.rows.map((r) => [r.month, r.income, r.expenses, r.net])).toEqual([
      ["2026-11", 40000, 30000, 10000],
      ["2026-12", 10000, 4000, 6000],
    ]);
    expect([m.income, m.expenses, m.net, m.margin]).toEqual([50000, 34000, 16000, 32]);
  });

  it("collections: this month, due in 30 days, overdue", () => {
    expect(collections(payments, now)).toEqual({ collected: 10000, due: 5000, overdue: 3000, dueCount: 1, overdueCount: 1 });
  });

  it("cash position: all accounts at the end of each day", () => {
    const a = [
      { id: "1", date: "2026-12-01", kind: "opening" as const, title: "", in: 100, out: 0, balance: 100 },
      { id: "2", date: "2026-12-03", kind: "payment" as const, title: "", in: 50, out: 0, balance: 150 },
    ];
    const b = [{ id: "3", date: "2026-12-02", kind: "opening" as const, title: "", in: 1000, out: 0, balance: 1000 }];
    expect(cashPosition([a, b], 4, new Date("2026-12-04T12:00:00"))).toEqual([
      { date: "2026-12-01", value: 100 },
      { date: "2026-12-02", value: 1100 },
      { date: "2026-12-03", value: 1150 },
      { date: "2026-12-04", value: 1150 },
    ]);
  });

  it("collected by package, largest first, within the months", () => {
    const pkgs = [{ id: "p1" }, { id: "p2" }] as Package[];
    const ens = [en("e1", {}), en("e2", { packageId: "p2" })];
    expect(collectedByPackage(pkgs, payments, ens).map((x) => [x.id, x.value])).toEqual([["p2", 40000], ["p1", 10000]]);
    expect(collectedByPackage(pkgs, payments, ens, ["2026-12"]).map((x) => x.id)).toEqual(["p1"]);
  });
});

describe("students and instructors", () => {
  const ens = [en("e1", {}), en("e2", { createdAt: "2026-11-20T00:00:00", stage: "licensed", status: "completed" }), en("e3", { status: "cancelled" as Enrolment["status"], stage: "medical" })];
  it("new enrolments per month and students by stage", () => {
    expect(enrolmentsByMonth(["2026-12", "2026-11"], ens)).toEqual([{ month: "2026-11", value: 1 }, { month: "2026-12", value: 2 }]);
    expect(stageCounts(ens).filter((s) => s.value)).toEqual([{ stage: "training", value: 1 }, { stage: "licensed", value: 1 }]);
  });

  it("instructor activity and lessons per week", () => {
    const ev = (id: string, status: CalEvent["status"], start: string, instructorId = "i1") => ({ id, type: "lesson", status, start, instructorId }) as CalEvent;
    const events = [ev("1", "completed", "2026-12-01T04:00:00Z"), ev("2", "no_show", "2026-12-02T04:00:00Z"), ev("3", "scheduled", "2026-12-15T04:00:00Z"), ev("4", "cancelled", "2026-12-08T04:00:00Z")];
    expect(instructorRows([{ id: "i1", name: "Sunil" } as Instructor], events, ens)[0]).toMatchObject({ students: 1, lessons: 2, noShow: 1, rate: 50 });
    const weeks = lessonsByWeek(events, new Date("2026-12-07T00:00:00"));
    expect(weeks.map((w) => w.value)).toEqual([0, 0, 2, 0, 1, 0]);
  });

  it("exports the profit-and-loss and students reports", () => {
    const pl = profitLossTable(moneyByMonth(["2026-12", "2026-11"], payments, expenses), [{ category: "rent", total: 30000 }], { school: "LDA", scope: "Last 2 months", generated: now });
    expect(pl.rows[0]).toEqual(["November 2026", 40000, 30000, 10000, "25%"]);
    expect(toXlsx(pl).size).toBeGreaterThan(1000);
    const st = studentsTable(ens.slice(0, 1), { school: "LDA", nameOf: () => "Dilini", packageOf: () => "Car · manual", generated: now });
    expect(st.rows[0]).toEqual(["Dilini", "Car · manual", "Training", { date: "2026-12-01" }, 40000, 10000, 30000]);
    expect(toCsv(st).size).toBeGreaterThan(50);
  });
});

describe("chart axes", () => {
  it("clean ticks and compact labels", () => {
    expect(ticksFor(0, 186500)).toEqual([0, 50000, 100000, 150000, 200000]);
    expect(ticksFor(0, 7)).toEqual([0, 2, 4, 6, 8]);
    expect([compact(150000, true), compact(2500000, true), compact(2000, false)]).toEqual(["150K", "2.5M", "2,000"]);
  });
});
