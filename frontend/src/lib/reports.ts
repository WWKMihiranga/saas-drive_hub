/**
 * Dashboard and Reports figures: money by month, cash position over time, collections, students by
 * stage and month, instructor activity, and the exported report tables. Pure, unit tested.
 */
import { addDays, daysBetween, isoDay, startOfWeek } from "./dates";
import { CATEGORY_LABEL, monthLabel, profitByMonth, recentMonths } from "./expenses";
import { STAGES } from "./rules";
import type { ExportTable } from "./export";
import type { LedgerRow } from "./cashbook";
import type { CalEvent, Enrolment, Expense, Instructor, Package, Payment, PaymentMethod, Stage } from "./types";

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

/* --------------------------- Periods and pace --------------------------- */

export type ReportPeriod = "3" | "6" | "12" | "ytd";

/**
 * The months (yyyy-mm, this month first) of a report period, and the same number of months just
 * before it, to compare with. "This year" compares with the same months of last year.
 */
export function periodMonths(period: ReportPeriod, now = new Date()): { months: string[]; previous: string[] } {
  if (period === "ytd") {
    const months = recentMonths(now.getMonth() + 1, now);
    return { months, previous: months.map((m) => `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`) };
  }
  const n = Number(period);
  const both = recentMonths(n * 2, now);
  return { months: both.slice(0, n), previous: both.slice(n) };
}

/**
 * Money collected so far this month, day by day, against last month (running totals). `thisMonth`
 * runs to today; `lastMonth` covers this month's length (a shorter last month holds its total).
 * `ahead` is how far this month is ahead of last month on the same day of the month.
 */
export function paceByDay(payments: Payment[], now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth();
  const days = new Date(y, m + 1, 0).getDate();
  const lastDays = new Date(y, m, 0).getDate();
  const today = now.getDate();
  const running = (year: number, month: number, upTo: number, length: number) => {
    const key = isoDay(new Date(year, month, 1)).slice(0, 7);
    const perDay = Array.from({ length: upTo }, () => 0);
    for (const p of payments) {
      if (p.status !== "paid") continue;
      const d = isoDay(p.date);
      if (d.slice(0, 7) !== key) continue;
      const day = Number(d.slice(8));
      if (day <= upTo) perDay[day - 1] += p.amount;
    }
    const out: number[] = [];
    perDay.forEach((v, i) => out.push(round2((out[i - 1] ?? 0) + v)));
    while (out.length < length) out.push(out.at(-1) ?? 0);
    return out;
  };
  const thisMonth = running(y, m, today, today);
  const lastMonth = running(y, m - 1, Math.min(lastDays, days), days);
  const now$ = thisMonth.at(-1) ?? 0;
  const then$ = lastMonth[today - 1] ?? 0;
  return { days, today, thisMonth, lastMonth, ahead: round2(now$ - then$), change: then$ > 0 ? Math.round(((now$ - then$) / then$) * 100) : undefined };
}

/** Instalments falling due in each of the next `weeks` weeks (from this week's Monday); overdue ones are counted apart. */
export function expectedByWeek(payments: Payment[], now = new Date(), weeks = 6) {
  const start = startOfWeek(now);
  return Array.from({ length: weeks }, (_, i) => {
    const s = addDays(start, i * 7);
    const e = addDays(s, 7);
    const rows = payments.filter((p) => p.status === "due" && new Date(p.date) >= s && new Date(p.date) < e);
    return { start: isoDay(s), label: i === 0 ? "This wk" : s.toLocaleDateString("en-GB", { day: "numeric", month: "short" }), value: round2(rows.reduce((a, p) => a + p.amount, 0)), count: rows.length };
  });
}

/** Paid money by payment method within `months` (all time when omitted), largest first, with each method's share. */
export function byMethod(payments: Payment[], months?: string[]) {
  const by = new Map<PaymentMethod, number>();
  for (const p of payments) {
    if (p.status !== "paid" || (months && !months.includes(isoDay(p.date).slice(0, 7)))) continue;
    by.set(p.method, round2((by.get(p.method) ?? 0) + p.amount));
  }
  const total = [...by.values()].reduce((a, v) => a + v, 0);
  return [...by.entries()].map(([method, value]) => ({ method, value, share: total > 0 ? Math.round((value / total) * 100) : 0 })).sort((a, b) => b.value - a.value);
}

/** Overdue money by how late it is. */
export function overdueAging(payments: Payment[], now = new Date()) {
  const buckets = [
    { key: "30", label: "1–30 days", max: 30 },
    { key: "60", label: "31–60 days", max: 60 },
    { key: "60+", label: "Over 60 days", max: Infinity },
  ].map((b) => ({ ...b, value: 0, count: 0 }));
  for (const p of payments) {
    if (p.status !== "overdue") continue;
    const late = Math.max(0, daysBetween(p.date, now));
    const b = buckets.find((x) => late <= x.max)!;
    b.value = round2(b.value + p.amount);
    b.count++;
  }
  return buckets.map(({ key, label, value, count }) => ({ key, label, value, count }));
}

/** New enrolments per package within `months`, most first. */
export function enrolmentsByPackage(packages: Package[], enrolments: Enrolment[], months: string[]) {
  return packages
    .map((pkg) => ({ id: pkg.id, pkg, value: enrolments.filter((e) => e.packageId === pkg.id && months.includes(isoDay(e.createdAt).slice(0, 7))).length }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value);
}

/** Course fees of current and finished enrolments: paid so far and still owed. */
export function feeSummary(enrolments: Enrolment[]) {
  const live = enrolments.filter((e) => e.status === "active" || e.status === "completed");
  const fees = round2(live.reduce((a, e) => a + e.total, 0));
  const paid = round2(live.reduce((a, e) => a + Math.min(e.paid, e.total), 0));
  return { fees, paid, owed: round2(fees - paid), owing: live.filter((e) => e.total - e.paid > 0).length };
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
      { label: "Margin", value: m.margin == null ? "N/A" : `${m.margin}%`, tone: "neutral" },
    ],
    rows: m.rows.map((r) => [monthLabel(r.month), r.income, r.expenses, r.net, r.income > 0 ? `${Math.round((r.net / r.income) * 100)}%` : "N/A"]),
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

