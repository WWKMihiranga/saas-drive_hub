import { describe, expect, it } from "vitest";
import { checkExpense, cleanExpense, expenseTotals, expensesTable, filterExpenses, payFor, profitByMonth, salaryRunOf, salarySheet, salaryTable, sortExpenses, vehicleCosts } from "./expenses";
import { seedExpenses } from "./seedExpenses";
import { toCsv, toPdf, toXlsx } from "./export";
import type { CalEvent, Expense, ExpenseInput, Payee } from "./types";

const now = new Date("2026-12-02T09:00:00");
const vehicles = [
  { id: "v1", reg: "WP CAB-4521" },
  { id: "v2", reg: "WP CBK-7720" },
];
const ex = (id: string, over: Partial<Expense>): Expense => ({ id, category: "rent", amount: 1000, date: "2026-12-01", method: "cash", ...over });
const rows = [
  ex("a", { category: "rent", amount: 85000, date: "2026-12-01", method: "bank", vendor: "Perera Holdings" }),
  ex("b", { category: "fuel", amount: 5980, date: "2026-11-28", vehicleId: "v1", litres: 20, odometer: 48100 }),
  ex("c", { category: "fuel", amount: 4485, date: "2026-12-02", vehicleId: "v1", litres: 15, odometer: 48390 }),
  ex("d", { category: "maintenance", amount: 18500, date: "2026-11-14", vehicleId: "v1", reason: "Brake pads replaced" }),
  ex("e", { category: "maintenance", amount: 14500, date: "2026-11-06", vehicleId: "v2", reason: "Full service" }),
  ex("f", { category: "utilities", amount: 9200, date: "2026-11-10", note: "CEB electricity", vendor: "CEB" }),
];

describe("expense checks", () => {
  const ok: ExpenseInput = { category: "fuel", amount: 6000, date: "2026-12-01", method: "cash", vehicleId: "v1" };
  it("fuel and maintenance need a vehicle; maintenance needs a reason; other needs a note", () => {
    expect(checkExpense(ok, "2026-12-02")).toBeNull();
    expect(checkExpense({ ...ok, vehicleId: undefined }, "2026-12-02")?.field).toBe("vehicleId");
    expect(checkExpense({ ...ok, category: "maintenance" }, "2026-12-02")?.field).toBe("reason");
    expect(checkExpense({ ...ok, category: "maintenance", reason: "Clutch" }, "2026-12-02")).toBeNull();
    expect(checkExpense({ ...ok, category: "other", vehicleId: undefined }, "2026-12-02")?.field).toBe("note");
  });
  it("checks the amount and date", () => {
    expect(checkExpense({ ...ok, amount: 0 }, "2026-12-02")?.field).toBe("amount");
    expect(checkExpense({ ...ok, amount: 12.345 }, "2026-12-02")?.field).toBe("amount");
    expect(checkExpense({ ...ok, date: "2026-12-03" }, "2026-12-02")?.field).toBe("date");
  });
  it("keeps only the fields of the category, trimmed", () => {
    expect(cleanExpense({ category: "rent", amount: 5, date: "2026-12-01", method: "cash", vehicleId: "v1", litres: 3, vendor: "  Perera   Holdings " })).toEqual({
      category: "rent", amount: 5, date: "2026-12-01", method: "cash", vehicleId: undefined, reason: undefined, litres: undefined, odometer: undefined, vendor: "Perera Holdings", reference: undefined, note: undefined, accountId: undefined, interbank: false,
    });
  });
});

describe("expense list", () => {
  const f = { period: "all" as const, category: "" as const, vehicleId: "", query: "" };
  it("filters by period, vehicle and search (vehicle number, reason, vendor)", () => {
    expect(filterExpenses(rows, { ...f, period: "thisMonth" }, vehicles, now).map((e) => e.id)).toEqual(["a", "c"]);
    expect(filterExpenses(rows, { ...f, vehicleId: "v1" }, vehicles, now).map((e) => e.id)).toEqual(["b", "c", "d"]);
    expect(filterExpenses(rows, { ...f, query: "cbk" }, vehicles, now).map((e) => e.id)).toEqual(["e"]);
    expect(filterExpenses(rows, { ...f, query: "brake" }, vehicles, now).map((e) => e.id)).toEqual(["d"]);
    expect(filterExpenses(rows, { ...f, query: "ceb" }, vehicles, now).map((e) => e.id)).toEqual(["f"]);
  });
  it("sorts either way", () => {
    expect(sortExpenses(rows, { key: "amount", dir: "desc" }).map((e) => e.id)).toEqual(["a", "d", "e", "f", "b", "c"]);
    expect(sortExpenses(rows, { key: "date", dir: "asc" })[0].id).toBe("e");
  });
  it("totals by category, largest first", () => {
    const t = expenseTotals(rows);
    expect(t.total).toBe(137665);
    expect(t.categories.map((c) => c.category)).toEqual(["rent", "maintenance", "fuel", "utilities"]);
    expect(t.categories[1].total).toBe(33000);
  });
  it("income against expenses per month", () => {
    const income = [
      { date: "2026-11-12T10:00:00", amount: 120000, status: "paid" },
      { date: "2026-11-20T10:00:00", amount: 9000, status: "due" },
      { date: "2026-12-01T10:00:00", amount: 40000, status: "paid" },
    ];
    expect(profitByMonth(["2026-12", "2026-11"], income, rows)).toEqual([
      { month: "2026-11", income: 120000, expenses: 48180, net: 71820 },
      { month: "2026-12", income: 40000, expenses: 89485, net: -49485 },
    ]);
  });
  it("vehicle running costs: fuel this month, last fill, maintenance history newest first", () => {
    const c = vehicleCosts({ id: "v1" }, rows, "2026-12");
    expect([c.fuelMonth, c.litresMonth, c.fuelAll, c.maintenanceAll]).toEqual([4485, 15, 10465, 18500]);
    expect(c.lastFill?.odometer).toBe(48390);
    expect(c.repairs.map((r) => r.reason)).toEqual(["Brake pads replaced"]);
  });
});

describe("salaries", () => {
  const payees: Payee[] = [
    { id: "p1", instructorId: "i1", name: "Sunil", role: "Instructor", payType: "basic_lessons", basic: 25000, lessonRate: 500, epf: true, active: true },
    { id: "p2", instructorId: "i2", name: "Imran", role: "Instructor", payType: "lessons", basic: 0, lessonRate: 800, epf: false, active: true },
    { id: "p3", name: "Nimali", role: "Front desk", payType: "monthly", basic: 35000, lessonRate: 0, epf: true, active: true },
    { id: "p4", name: "Left", role: "Cleaner", payType: "monthly", basic: 30000, lessonRate: 0, epf: true, active: false },
  ];
  const lesson = (instructorId: string, start: string, status: CalEvent["status"]) => ({ type: "lesson" as const, instructorId, start, status });
  const events = [
    lesson("i1", "2026-11-03T04:30:00Z", "completed"),
    lesson("i1", "2026-11-04T04:30:00Z", "completed"),
    lesson("i1", "2026-11-05T04:30:00Z", "no_show"),
    lesson("i1", "2026-11-06T04:30:00Z", "cancelled"),
    lesson("i1", "2026-10-30T04:30:00Z", "completed"), // last month
    lesson("i2", "2026-11-07T04:30:00Z", "completed"),
    { type: "theory" as const, instructorId: "i1", start: "2026-11-05T11:30:00Z", status: "completed" as const },
  ];

  it("works out pay as the API does: EPF 8% deducted, EPF 12% + ETF 3% on top", () => {
    expect(payFor(payees[0], 40, 2)).toMatchObject({ gross: 46000, employeeEpf: 3680, net: 42320, employerEpf: 5520, etf: 1380, cost: 52900 });
    expect(payFor({ ...payees[1], epf: true }, 30, 1)).toMatchObject({ gross: 24800, employeeEpf: 0, cost: 24800 });
    expect(payFor(payees[2], 99, 0)).toMatchObject({ lessons: 0, gross: 35000, net: 32200, cost: 40250 });
  });

  it("the month's sheet counts completed and no-show lessons, for active people only", () => {
    const s = salarySheet("2026-11", payees, events);
    expect(s.lines.map((l) => l.payeeId)).toEqual(["p1", "p2", "p3"]);
    expect(s.lines[0]).toMatchObject({ lessons: 2, noShows: 1, lessonPay: 1500, gross: 26500 });
    expect(s.lines[1]).toMatchObject({ lessons: 1, gross: 800, employeeEpf: 0 });
    expect(s.totals.gross).toBe(62300);
  });

  it("recording adds one salary expense per person and one for the employer's EPF/ETF", () => {
    const s = salarySheet("2026-11", payees, events);
    let n = 0;
    const { run, expenses } = salaryRunOf(s, "2026-11-30", "bank", "r1", () => `x${++n}`);
    expect(expenses).toHaveLength(4);
    expect(expenses.every((e) => e.category === "salary" && e.salaryRunId === "r1")).toBe(true);
    expect(expenses.reduce((a, e) => a + e.amount, 0)).toBeCloseTo(run.cost, 2);
    // A recorded month shows as paid, whatever the pay terms say now.
    expect(salarySheet("2026-11", [], [], [run]).run?.id).toBe("r1");
  });

  it("exports the salary sheet and the expenses list", () => {
    const sheet = salarySheet("2026-11", payees, events);
    const t = salaryTable(sheet, { school: "Lanka Drive Academy", generated: now });
    expect(t.title).toBe("Salaries for November 2026");
    expect(t.rows[0]).toEqual(["Sunil", "Basic + per lesson", "3", 25000, 1500, 26500, 2120, 24380, 3975]);
    expect(toCsv(t).size).toBeGreaterThan(100);
    const e = expensesTable(rows, { school: "Lanka Drive Academy", scope: "All time", vehicles, generated: now });
    expect(e.rows[3]).toEqual([{ date: "2026-11-14" }, "Maintenance", "WP CAB-4521, Brake pads replaced", "", "Cash", "", 18500]);
    expect(toXlsx(e).size).toBeGreaterThan(1000);
    expect(toPdf(e, (x) => `Rs ${x}`).size).toBeGreaterThan(1000);
  });
});

describe("demo expenses", () => {
  it("are all in the past, with a reason on every repair and two salary months recorded", () => {
    const d = seedExpenses(new Date(2026, 11, 2));
    expect(d.expenses.every((e) => e.date <= "2026-12-02")).toBe(true);
    expect(d.expenses.filter((e) => e.category === "maintenance").every((e) => e.vehicleId && e.reason)).toBe(true);
    expect(d.salaryRuns.map((r) => r.month)).toEqual(["2026-10", "2026-09"]);
    const run = d.salaryRuns[0];
    expect(d.expenses.filter((e) => e.salaryRunId === run.id).reduce((a, e) => a + e.amount, 0)).toBeCloseTo(run.cost, 2);
  });
});
