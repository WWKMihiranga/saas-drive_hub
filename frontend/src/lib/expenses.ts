/**
 * Expenses page: categories, filtering and sorting, totals, vehicle running costs, the monthly salary
 * sheet (same calculation as the API) and the tables that are exported. Pure, unit tested.
 */
import { isoDay } from "./dates";
import { periodRange, type Period } from "./payments";
import type { ExportTable } from "./export";
import type { CalEvent, Expense, ExpenseCategory, ExpenseInput, ExpenseMethod, Payee, PayType, SalaryLine, SalaryRun, SalarySheet, SalaryTotals, Vehicle } from "./types";

export const CATEGORIES: ExpenseCategory[] = ["rent", "utilities", "stationery", "fuel", "maintenance", "insurance", "salary", "bank_charges", "other"];

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  rent: "Rent",
  utilities: "Utilities",
  stationery: "Stationery",
  fuel: "Fuel",
  maintenance: "Maintenance",
  insurance: "Insurance",
  salary: "Salaries",
  bank_charges: "Bank charges",
  other: "Other",
};

/** What each category covers (the add dialog's tiles). */
export const CATEGORY_HINT: Record<ExpenseCategory, string> = {
  rent: "Office, yard or branch",
  utilities: "Electricity, water, phone, internet",
  stationery: "Forms, printing, office supplies",
  fuel: "By vehicle",
  maintenance: "Repairs and service, by vehicle",
  insurance: "Vehicle or office cover",
  salary: "Bonus, advance or casual pay",
  bank_charges: "Account and transfer fees",
  other: "Anything else",
};

export const EXPENSE_METHOD_LABEL: Record<ExpenseMethod, string> = { cash: "Cash", bank: "Bank transfer", card: "Card", cheque: "Cheque" };

export const PAY_TYPE_LABEL: Record<PayType, string> = {
  basic_lessons: "Basic + per lesson",
  lessons: "Per lesson only",
  monthly: "Fixed monthly",
};

export const isVehicleCost = (c: ExpenseCategory) => c === "fuel" || c === "maintenance";

/* ------------------------------ Checks ------------------------------ */

/** The same checks as the API, so mistakes show under the field before anything is sent. */
export function checkExpense(e: ExpenseInput, today = isoDay(new Date())): { field: keyof ExpenseInput; message: string } | null {
  if (!e.category) return { field: "category", message: "Choose a category." };
  if (isVehicleCost(e.category) && !e.vehicleId) return { field: "vehicleId", message: "Choose the vehicle." };
  if (!(e.amount > 0)) return { field: "amount", message: "Enter the amount paid." };
  if (Math.round(e.amount * 100) !== e.amount * 100 || e.amount >= 100_000_000) return { field: "amount", message: "Check the amount." };
  if (!e.date) return { field: "date", message: "Enter the date it was paid." };
  if (e.date > today) return { field: "date", message: "The date can't be in the future." };
  if (e.category === "maintenance" && (e.reason ?? "").trim().length < 3) return { field: "reason", message: 'Say what the maintenance was for, e.g. "Brake pads replaced".' };
  if (e.category === "fuel" && e.litres != null && !(e.litres > 0 && e.litres < 1000)) return { field: "litres", message: "Check the litres." };
  if (e.category === "fuel" && e.odometer != null && !(e.odometer >= 0 && e.odometer <= 9_999_999)) return { field: "odometer", message: "Check the odometer reading." };
  if (e.category === "other" && !(e.note ?? "").trim()) return { field: "note", message: "Say what it was for." };
  if (e.interbank && e.method === "bank" && !e.accountId) return { field: "interbank", message: "The inter-bank fee applies to payments from a bank account." };
  return null;
}

/** Keeps only the fields that belong to the category, trimmed (as the API stores them). */
export function cleanExpense(e: ExpenseInput): ExpenseInput {
  const t = (s?: string) => s?.replace(/\s+/g, " ").trim() || undefined;
  const vehicle = isVehicleCost(e.category);
  return {
    category: e.category,
    amount: e.amount,
    date: e.date,
    method: e.method,
    vehicleId: vehicle ? e.vehicleId : undefined,
    reason: t(e.reason),
    litres: e.category === "fuel" ? e.litres : undefined,
    odometer: e.category === "fuel" ? e.odometer : undefined,
    vendor: t(e.vendor),
    reference: t(e.reference),
    note: t(e.note),
    accountId: e.accountId || undefined,
    // The fee is for a bank transfer from one of the school's banks.
    interbank: e.category !== "bank_charges" && e.method === "bank" && !!e.accountId && !!e.interbank,
  };
}

/* ----------------------------- Filtering ----------------------------- */

export type ExpenseSortKey = "date" | "amount" | "category" | "method";
export interface ExpenseSort {
  key: ExpenseSortKey;
  dir: "asc" | "desc";
}

export interface ExpenseFilter {
  period: Period;
  from?: string;
  to?: string;
  category: ExpenseCategory | "";
  vehicleId: string;
  query: string;
}

/** What a row is about, for search and the table: "WP CAB-4521 · Brake pads replaced". */
export function describe(e: Expense, vehicles: Pick<Vehicle, "id" | "reg">[]): string {
  const reg = e.vehicleId ? vehicles.find((v) => v.id === e.vehicleId)?.reg : undefined;
  const what = e.category === "maintenance" ? e.reason : e.category === "fuel" && e.litres ? `${e.litres} L` : e.note;
  return [reg, what].filter(Boolean).join(", ");
}

export function filterExpenses(rows: Expense[], f: ExpenseFilter, vehicles: Pick<Vehicle, "id" | "reg">[], now = new Date()): Expense[] {
  // "Due in the next 30 days" doesn't apply to money already spent; it reads as the last 30 days.
  const [lo, hi] = f.period === "next30" ? [isoDay(new Date(now.getTime() - 30 * 86_400_000)), isoDay(now)] : periodRange(f.period, now, f.from, f.to);
  const q = f.query.trim().toLowerCase();
  return rows.filter((e) => {
    if (f.category && e.category !== f.category) return false;
    if (f.vehicleId && e.vehicleId !== f.vehicleId) return false;
    if (lo && e.date < lo) return false;
    if (hi && e.date > hi) return false;
    if (q && ![describe(e, vehicles), e.vendor, e.reference, e.note, CATEGORY_LABEL[e.category]].some((x) => x?.toLowerCase().includes(q))) return false;
    return true;
  });
}

export function sortExpenses(rows: Expense[], s: ExpenseSort): Expense[] {
  const by: Record<ExpenseSortKey, (a: Expense, b: Expense) => number> = {
    date: (a, b) => a.date.localeCompare(b.date),
    amount: (a, b) => a.amount - b.amount,
    category: (a, b) => CATEGORY_LABEL[a.category].localeCompare(CATEGORY_LABEL[b.category]),
    method: (a, b) => EXPENSE_METHOD_LABEL[a.method].localeCompare(EXPENSE_METHOD_LABEL[b.method]),
  };
  const sign = s.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => sign * by[s.key](a, b) || b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Total and per-category totals, largest first. */
export function expenseTotals(rows: Expense[]) {
  const by = new Map<ExpenseCategory, number>();
  for (const e of rows) by.set(e.category, round2((by.get(e.category) ?? 0) + e.amount));
  const categories = [...by.entries()].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total);
  return { count: rows.length, total: round2(rows.reduce((s, e) => s + e.amount, 0)), categories };
}

/** yyyy-mm of a yyyy-mm-dd or ISO date. */
export const monthOf = (d: string) => d.slice(0, 7);

/** "November 2026" */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/** The last `n` months (yyyy-mm), this month first. */
export function recentMonths(n: number, now = new Date()): string[] {
  return Array.from({ length: n }, (_, i) => isoDay(new Date(now.getFullYear(), now.getMonth() - i, 1)).slice(0, 7));
}

/** Income (paid payments) against expenses per month, oldest first. */
export function profitByMonth(months: string[], income: { date: string; amount: number; status: string }[], expenses: Expense[]) {
  return [...months].reverse().map((month) => {
    const inc = round2(income.filter((p) => p.status === "paid" && monthOf(isoDay(p.date)) === month).reduce((s, p) => s + p.amount, 0));
    const out = round2(expenses.filter((e) => monthOf(e.date) === month).reduce((s, e) => s + e.amount, 0));
    return { month, income: inc, expenses: out, net: round2(inc - out) };
  });
}

/** Fuel and maintenance per vehicle: spend, litres, last fill and the maintenance history. */
export function vehicleCosts(vehicle: Pick<Vehicle, "id">, expenses: Expense[], month: string) {
  const mine = expenses.filter((e) => e.vehicleId === vehicle.id);
  const fuel = mine.filter((e) => e.category === "fuel");
  const fuelMonth = fuel.filter((e) => monthOf(e.date) === month);
  const repairs = mine.filter((e) => e.category === "maintenance").sort((a, b) => b.date.localeCompare(a.date));
  const lastFill = [...fuel].sort((a, b) => b.date.localeCompare(a.date))[0];
  return {
    fuelMonth: round2(fuelMonth.reduce((s, e) => s + e.amount, 0)),
    litresMonth: round2(fuelMonth.reduce((s, e) => s + (e.litres ?? 0), 0)),
    fuelAll: round2(fuel.reduce((s, e) => s + e.amount, 0)),
    maintenanceAll: round2(repairs.reduce((s, e) => s + e.amount, 0)),
    lastFill,
    repairs,
  };
}

/* ------------------------------ Salaries ------------------------------ */

export const EPF_EMPLOYEE_PERCENT = 8;
export const EPF_EMPLOYER_PERCENT = 12;
export const ETF_PERCENT = 3;
/** National minimum monthly wage from 1 January 2026. */
export const MINIMUM_MONTHLY_WAGE = 30_000;

const pct = (amount: number, percent: number) => Math.round(amount * percent) / 100;

/**
 * One person's pay (as the API works it out): gross = basic + (lessons + no-shows) x rate; EPF 8% is
 * deducted; employer EPF 12% and ETF 3% are the school's cost on top. Not for freelance instructors.
 */
export function payFor(p: Pick<Payee, "payType" | "basic" | "lessonRate" | "epf">, completed: number, noShows: number): Omit<SalaryLine, "payeeId" | "instructorId" | "name" | "role" | "payType" | "lessonRate"> {
  const basic = p.payType === "lessons" ? 0 : p.basic;
  const counted = p.payType !== "monthly";
  const lessonPay = counted ? round2(p.lessonRate * (completed + noShows)) : 0;
  const gross = round2(basic + lessonPay);
  const epf = p.epf && p.payType !== "lessons";
  const employeeEpf = epf ? pct(gross, EPF_EMPLOYEE_PERCENT) : 0;
  const employerEpf = epf ? pct(gross, EPF_EMPLOYER_PERCENT) : 0;
  const etf = epf ? pct(gross, ETF_PERCENT) : 0;
  return { basic, lessons: counted ? completed : 0, noShows: counted ? noShows : 0, lessonPay, gross, employeeEpf, employerEpf, etf, net: round2(gross - employeeEpf), cost: round2(gross + employerEpf + etf) };
}

export function salaryTotals(lines: SalaryTotals[]): SalaryTotals {
  const sum = (k: keyof SalaryTotals) => round2(lines.reduce((s, l) => s + l[k], 0));
  return { gross: sum("gross"), employeeEpf: sum("employeeEpf"), employerEpf: sum("employerEpf"), etf: sum("etf"), net: sum("net"), cost: sum("cost") };
}

/** The month's sheet from pay terms and the calendar (lessons in the month, by start); a recorded month as it was paid. */
export function salarySheet(month: string, payees: Payee[], events: Pick<CalEvent, "type" | "status" | "instructorId" | "start">[], runs: SalaryRun[] = [], nameOf: (instructorId: string) => string | undefined = () => undefined): SalarySheet {
  const run = runs.find((r) => r.month === month);
  if (run) return { month, lines: run.lines, totals: salaryTotals(run.lines), run };
  const lessons = events.filter((e) => e.type === "lesson" && e.instructorId && monthOf(isoDay(e.start)) === month);
  const lines = payees
    .filter((p) => p.active)
    .map((p): SalaryLine => {
      const mine = p.instructorId ? lessons.filter((e) => e.instructorId === p.instructorId) : [];
      const pay = payFor(p, mine.filter((e) => e.status === "completed").length, mine.filter((e) => e.status === "no_show").length);
      return { payeeId: p.id, instructorId: p.instructorId, name: (p.instructorId && nameOf(p.instructorId)) || p.name, role: p.role, payType: p.payType, lessonRate: p.payType === "monthly" ? 0 : p.lessonRate, ...pay };
    });
  return { month, lines, totals: salaryTotals(lines) };
}

/** "Record as paid": the run and its expenses (one per person, plus the employer's EPF/ETF), as the API stores them. */
export function salaryRunOf(sheet: SalarySheet, paidOn: string, method: ExpenseMethod, id: string, nextId: () => string, accountId?: string): { run: SalaryRun; expenses: Expense[] } {
  const lines = sheet.lines.filter((l) => l.gross > 0);
  const t = salaryTotals(lines);
  const run: SalaryRun = { id, month: sheet.month, paidOn, method, accountId, lines, ...t };
  const label = monthLabel(sheet.month);
  const expenses: Expense[] = lines.map((l) => ({ id: nextId(), category: "salary", amount: l.gross, date: paidOn, method, vendor: l.name, note: `${label} salary (${l.role})`, salaryRunId: id, payeeId: l.payeeId, accountId }));
  const employer = round2(t.employerEpf + t.etf);
  if (employer > 0) expenses.push({ id: nextId(), category: "salary", amount: employer, date: paidOn, method, vendor: "EPF / ETF", note: `${label} employer EPF 12% and ETF 3%`, salaryRunId: id, accountId });
  return { run, expenses };
}

/* ------------------------------ Exports ------------------------------ */

const generatedAt = (d: Date) => `Generated ${d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}`;

export function expensesTable(rows: Expense[], o: { school: string; scope: string; vehicles: Pick<Vehicle, "id" | "reg">[]; generated: Date }): ExportTable {
  const t = expenseTotals(rows);
  return {
    title: "Expenses",
    meta: [o.school, o.scope, generatedAt(o.generated)],
    columns: [
      { label: "Date", kind: "date", width: 12 },
      { label: "Category", width: 13 },
      { label: "Details", width: 30 },
      { label: "Paid to", width: 18 },
      { label: "Method", width: 13 },
      { label: "Receipt", width: 12 },
      { label: "Amount (LKR)", kind: "money", width: 14 },
    ],
    summary: [
      { label: "Expenses", value: String(t.count), tone: "neutral" },
      { label: "Total spent", value: t.total, tone: "overdue" },
      ...t.categories.slice(0, 2).map((c) => ({ label: CATEGORY_LABEL[c.category], value: c.total, tone: "neutral" as const })),
    ],
    rows: rows.map((e) => [{ date: e.date }, CATEGORY_LABEL[e.category], describe(e, o.vehicles), e.vendor ?? "", EXPENSE_METHOD_LABEL[e.method], e.reference ?? "", e.amount]),
    totals: [["Expenses", String(t.count)], ...t.categories.map((c): [string, number] => [CATEGORY_LABEL[c.category], c.total]), ["Total", t.total]],
  };
}

export function salaryTable(sheet: SalarySheet, o: { school: string; generated: Date }): ExportTable {
  const t = sheet.totals;
  return {
    title: `Salaries for ${monthLabel(sheet.month)}`,
    meta: [o.school, sheet.run ? `Paid on ${new Date(`${sheet.run.paidOn}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} (${EXPENSE_METHOD_LABEL[sheet.run.method]})` : "Not yet recorded as paid", generatedAt(o.generated)],
    columns: [
      { label: "Name", width: 22 },
      { label: "Pay type", width: 17 },
      { label: "Lessons", width: 9 },
      { label: "Basic", kind: "money", width: 12 },
      { label: "Lesson pay", kind: "money", width: 12 },
      { label: "Gross", kind: "money", width: 12 },
      { label: "EPF 8%", kind: "money", width: 11 },
      { label: "Net pay", kind: "money", width: 12 },
      { label: "EPF 12% + ETF 3%", kind: "money", width: 15 },
    ],
    summary: [
      { label: "Gross pay", value: t.gross, tone: "neutral" },
      { label: "Net pay", value: t.net, tone: "paid" },
      { label: "EPF + ETF (school)", value: round2(t.employerEpf + t.etf), tone: "due" },
      { label: "Cost to the school", value: t.cost, tone: "overdue" },
    ],
    rows: sheet.lines.map((l) => [l.name, PAY_TYPE_LABEL[l.payType], l.payType === "monthly" ? "" : `${l.lessons + l.noShows}`, l.basic, l.lessonPay, l.gross, l.employeeEpf, l.net, round2(l.employerEpf + l.etf)]),
    totals: [
      ["Gross pay", t.gross],
      ["EPF 8% (deducted)", t.employeeEpf],
      ["Net pay", t.net],
      ["EPF 12% (school)", t.employerEpf],
      ["ETF 3% (school)", t.etf],
      ["Cost to the school", t.cost],
    ],
  };
}
