/**
 * Dashboard and Reports figures: money by month, cash position over time, collections, students by
 * stage and month, instructor activity, and the exported report tables. Pure, unit tested.
 */
import { addDays, isoDay } from "./dates";
import { CATEGORY_LABEL, monthLabel, profitByMonth } from "./expenses";
import { STAGES } from "./rules";
import type { ExportTable } from "./export";
import type { LedgerRow } from "./cashbook";
import type { CalEvent, Enrolment, Expense, Instructor, Package, Payment, Stage } from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;

export const STAGE_TEXT: Record<Stage, string> = { medical: "Medical", written: "Written test", permit: "Learner's permit", training: "Training", trial: "Trial", licensed: "Licensed" };

/** "Nov" */
export const shortMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "short" });
};

/** Collected, spent and profit per month (oldest first), and their totals. */
export function moneyByMonth(months: string[], payments: Payment[], expenses: Expense[]) {
  const rows = profitByMonth(months, payments, expenses);
  const sum = (k: "income" | "expenses" | "net") => round2(rows.reduce((a, r) => a + r[k], 0));
  const income = sum("income");
  const net = sum("net");
  return { rows, income, expenses: sum("expenses"), net, margin: income > 0 ? Math.round((net / income) * 100) : undefined };
}

/**
 * Total of all accounts at the end of each of the last `days` days (oldest first). `ledgers` are the
 * accounts' ledgers (each with its running balance).
 */
export function cashPosition(ledgers: LedgerRow[][], days: number, now = new Date()): { date: string; value: number }[] {
  const out: { date: string; value: number }[] = [];
  const idx = ledgers.map(() => -1);
  const start = addDays(now, -(days - 1));
  for (let i = 0; i < days; i++) {
    const day = isoDay(addDays(start, i));
    let total = 0;
    ledgers.forEach((rows, a) => {
      while (idx[a] + 1 < rows.length && rows[idx[a] + 1].date <= day) idx[a]++;
      total += idx[a] >= 0 ? rows[idx[a]].balance : 0;
    });
    out.push({ date: day, value: round2(total) });
  }
  return out;
}

/** This month's collections against what's still to come in: due in the next 30 days, and overdue. */
export function collections(payments: Payment[], now = new Date()) {
  const month = isoDay(now).slice(0, 7);
  const soon = isoDay(addDays(now, 30));
  const collected = payments.filter((p) => p.status === "paid" && isoDay(p.date).slice(0, 7) === month);
  const due = payments.filter((p) => p.status === "due" && isoDay(p.date) <= soon);
  const overdue = payments.filter((p) => p.status === "overdue");
  const sum = (l: Payment[]) => round2(l.reduce((a, p) => a + p.amount, 0));
  return { collected: sum(collected), due: sum(due), overdue: sum(overdue), dueCount: due.length, overdueCount: overdue.length };
}

/** New enrolments per month (oldest first). */
export function enrolmentsByMonth(months: string[], enrolments: Enrolment[]) {
  return [...months].reverse().map((m) => ({ month: m, value: enrolments.filter((e) => isoDay(e.createdAt).slice(0, 7) === m).length }));
}

/** Students at each stage, in licence order (active and licensed enrolments). */
export function stageCounts(enrolments: Enrolment[]) {
  return STAGES.map((s) => ({ stage: s, value: enrolments.filter((e) => e.stage === s && (e.status === "active" || e.status === "completed")).length }));
}

/** Lessons per week, the 6 weeks around now (3 back, this week, 2 ahead). */
export function lessonsByWeek(events: CalEvent[], weekStart: Date) {
  return Array.from({ length: 6 }, (_, i) => {
    const s = addDays(weekStart, (i - 3) * 7);
    const e = addDays(s, 7);
    return { start: isoDay(s), label: s.toLocaleDateString("en-GB", { day: "numeric", month: "short" }), value: events.filter((x) => x.type === "lesson" && x.status !== "cancelled" && new Date(x.start) >= s && new Date(x.start) < e).length };
  });
}

/** Per instructor: students, lessons taught (completed and no-show), no-shows and the no-show rate. */
export function instructorRows(instructors: Instructor[], events: CalEvent[], enrolments: Enrolment[]) {
  return instructors.map((i) => {
    const done = events.filter((e) => e.instructorId === i.id && e.type === "lesson" && (e.status === "completed" || e.status === "no_show"));
    const noShow = done.filter((e) => e.status === "no_show").length;
    return { id: i.id, name: i.name, students: enrolments.filter((e) => e.instructorId === i.id && e.status === "active").length, lessons: done.length, noShow, rate: done.length ? Math.round((noShow / done.length) * 100) : 0 };
  });
}

/** Collected per package (paid payments of its enrolments), largest first. */
export function collectedByPackage(packages: Package[], payments: Payment[], enrolments: Enrolment[], months?: string[]) {
  const inRange = (p: Payment) => !months || months.includes(isoDay(p.date).slice(0, 7));
  return packages
    .map((pkg) => ({ id: pkg.id, pkg, value: round2(payments.filter((p) => p.status === "paid" && inRange(p) && enrolments.find((e) => e.id === p.enrolmentId)?.packageId === pkg.id).reduce((a, p) => a + p.amount, 0)) }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value);
}

/* ------------------------------ Exports ------------------------------ */

const stamp = (d: Date) => `Generated ${d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}`;

export function profitLossTable(m: ReturnType<typeof moneyByMonth>, categories: { category: Expense["category"]; total: number }[], o: { school: string; scope: string; generated: Date }): ExportTable {
  return {
    title: "Income and expenses",
    meta: [o.school, o.scope, stamp(o.generated)],
    columns: [
      { label: "Month", width: 18 },
      { label: "Collected (LKR)", kind: "money", width: 16 },
      { label: "Spent (LKR)", kind: "money", width: 16 },
      { label: "Profit (LKR)", kind: "money", width: 16 },
      { label: "Margin", width: 10 },
    ],
    tones: m.rows.map((r) => (r.net < 0 ? "overdue" : undefined)),
    summary: [
      { label: "Collected", value: m.income, tone: "paid" },
      { label: "Spent", value: m.expenses, tone: "overdue" },
      { label: "Profit", value: m.net, tone: m.net < 0 ? "overdue" : "due" },
      { label: "Margin", value: m.margin == null ? "—" : `${m.margin}%`, tone: "neutral" },
    ],
    rows: m.rows.map((r) => [monthLabel(r.month), r.income, r.expenses, r.net, r.income > 0 ? `${Math.round((r.net / r.income) * 100)}%` : "—"]),
    totals: [["Collected", m.income], ["Spent", m.expenses], ...categories.map((c): [string, number] => [`  ${CATEGORY_LABEL[c.category]}`, c.total]), ["Profit", m.net]],
  };
}

export function studentsTable(enrolments: Enrolment[], o: { school: string; nameOf: (id: string) => string; packageOf: (id: string) => string; generated: Date }): ExportTable {
  const total = round2(enrolments.reduce((a, e) => a + e.total, 0));
  const paid = round2(enrolments.reduce((a, e) => a + e.paid, 0));
  return {
    title: "Students",
    meta: [o.school, `${enrolments.length} enrolments`, stamp(o.generated)],
    columns: [
      { label: "Student", width: 24 },
      { label: "Package", width: 20 },
      { label: "Stage", width: 15 },
      { label: "Enrolled", kind: "date", width: 12 },
      { label: "Fee (LKR)", kind: "money", width: 13 },
      { label: "Paid (LKR)", kind: "money", width: 13 },
      { label: "Balance (LKR)", kind: "money", width: 14 },
    ],
    tones: enrolments.map((e) => (e.total - e.paid > 0 ? "due" : undefined)),
    summary: [
      { label: "Students", value: String(enrolments.length), tone: "neutral" },
      { label: "Fees", value: total, tone: "neutral" },
      { label: "Paid", value: paid, tone: "paid" },
      { label: "Balance", value: round2(total - paid), tone: "due" },
    ],
    rows: enrolments.map((e) => [o.nameOf(e.studentId), o.packageOf(e.packageId), STAGE_TEXT[e.stage], { date: isoDay(e.createdAt) }, e.total, e.paid, round2(Math.max(0, e.total - e.paid))]),
    totals: [["Fees", total], ["Paid", paid], ["Balance", round2(total - paid)]],
  };
}

export function instructorsTable(rows: ReturnType<typeof instructorRows>, o: { school: string; generated: Date }): ExportTable {
  const lessons = rows.reduce((a, r) => a + r.lessons, 0);
  const noShow = rows.reduce((a, r) => a + r.noShow, 0);
  return {
    title: "Instructors",
    meta: [o.school, "Lessons in the calendar so far", stamp(o.generated)],
    columns: [
      { label: "Instructor", width: 26 },
      { label: "Active students", width: 16 },
      { label: "Lessons", width: 12 },
      { label: "No-shows", width: 12 },
      { label: "No-show rate", width: 14 },
    ],
    summary: [
      { label: "Instructors", value: String(rows.length), tone: "neutral" },
      { label: "Lessons", value: String(lessons), tone: "paid" },
      { label: "No-shows", value: String(noShow), tone: "due" },
    ],
    rows: rows.map((r) => [r.name, String(r.students), String(r.lessons), String(r.noShow), `${r.rate}%`]),
    totals: [["Lessons", String(lessons)], ["No-shows", String(noShow)]],
  };
}

