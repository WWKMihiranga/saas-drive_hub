import { describe, expect, it } from "vitest";
import { byMethod, cashPosition, collectedByPackage, collections, enrolmentsByMonth, enrolmentsByPackage, expectedByWeek, feeSummary, instructorRows, lessonsByWeek, moneyByMonth, overdueAging, paceByDay, periodMonths, profitLossTable, stageCounts, studentsTable } from "./reports";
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

describe("pace, forecast, methods and ageing", () => {
  it("report periods and the period before", () => {
    expect(periodMonths("3", now)).toEqual({ months: ["2026-12", "2026-11", "2026-10"], previous: ["2026-09", "2026-08", "2026-07"] });
    const ytd = periodMonths("ytd", new Date("2026-03-05T09:00:00"));
    expect(ytd).toEqual({ months: ["2026-03", "2026-02", "2026-01"], previous: ["2025-03", "2025-02", "2025-01"] });
  });

  it("this month against last month, day by day", () => {
    const p = paceByDay([pay("a", {}), pay("b", { date: "2026-11-01T10:00:00", amount: 4000 }), pay("c", { date: "2026-11-20T10:00:00", amount: 9000 }), pay("d", { status: "due", date: "2026-12-05T00:00:00" })], now);
    expect([p.days, p.today, p.thisMonth.length, p.lastMonth.length]).toEqual([31, 10, 10, 31]);
    expect([p.thisMonth[0], p.thisMonth[1], p.thisMonth[9]]).toEqual([0, 10000, 10000]);
    expect([p.lastMonth[9], p.lastMonth[29], p.lastMonth[30]]).toEqual([4000, 13000, 13000]);
    expect([p.ahead, p.change]).toEqual([6000, 150]);
  });

  it("instalments due per week ahead", () => {
    const weeks = expectedByWeek(payments, now, 3);
    expect(weeks.map((w) => [w.start, w.value, w.count])).toEqual([["2026-12-07", 0, 0], ["2026-12-14", 5000, 1], ["2026-12-21", 0, 0]]);
    expect(weeks[0].label).toBe("This wk");
  });

  it("paid by method, with shares, and overdue by age", () => {
    const rows = [...payments, pay("f", { method: "card", amount: 30000 })];
    expect(byMethod(rows)).toEqual([{ method: "cash", value: 50000, share: 63 }, { method: "card", value: 30000, share: 38 }]);
    expect(byMethod(rows, ["2026-11"])).toEqual([{ method: "cash", value: 40000, share: 100 }]);
    const late = overdueAging([...payments, pay("g", { status: "overdue", date: "2026-09-01T00:00:00", amount: 2000 })], now);
    expect(late.map((b) => [b.key, b.value, b.count])).toEqual([["30", 3000, 1], ["60", 0, 0], ["60+", 2000, 1]]);
  });
});

describe("students and instructors", () => {
  const ens = [en("e1", {}), en("e2", { createdAt: "2026-11-20T00:00:00", stage: "licensed", status: "completed" }), en("e3", { status: "cancelled" as Enrolment["status"], stage: "medical" })];
  it("new enrolments per month and students by stage", () => {
    expect(enrolmentsByMonth(["2026-12", "2026-11"], ens)).toEqual([{ month: "2026-11", value: 1 }, { month: "2026-12", value: 2 }]);
    expect(stageCounts(ens).filter((s) => s.value)).toEqual([{ stage: "training", value: 1 }, { stage: "licensed", value: 1 }]);
  });

  it("enrolments per package and fees still owed", () => {
    const pkgs = [{ id: "p1" }, { id: "p2" }] as Package[];
    expect(enrolmentsByPackage(pkgs, [...ens, en("e4", { packageId: "p2", createdAt: "2026-10-01T00:00:00" })], ["2026-12", "2026-11"]).map((x) => [x.id, x.value])).toEqual([["p1", 3]]);
    expect(feeSummary(ens)).toEqual({ fees: 80000, paid: 20000, owed: 60000, owing: 2 });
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
