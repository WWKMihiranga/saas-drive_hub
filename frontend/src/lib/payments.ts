/**
 * Payments page: filtering by status, period, method and student, sorting either way, totals, and
 * the table that's exported. Pure, unit tested.
 */
import { addDays, isoDay } from "./dates";
import type { ExportTable, Tone } from "./export";
import type { Payment, PaymentMethod } from "./types";

export type PayStatus = "all" | "paid" | "due" | "overdue";
export type Period = "all" | "thisMonth" | "lastMonth" | "next30" | "custom";
export type SortKey = "date" | "amount" | "student" | "status" | "method";
export interface PaySort {
  key: SortKey;
  dir: "asc" | "desc";
}

export const PERIOD_LABEL: Record<Period, string> = {
  all: "All time",
  thisMonth: "This month",
  lastMonth: "Last month",
  next30: "Due in the next 30 days",
  custom: "Custom dates",
};

/** First and last day (yyyy-mm-dd, inclusive) of a period; null = open. */
export function periodRange(p: Period, now = new Date(), from = "", to = ""): [string | null, string | null] {
  const y = now.getFullYear(), m = now.getMonth();
  if (p === "thisMonth") return [isoDay(new Date(y, m, 1)), isoDay(new Date(y, m + 1, 0))];
  if (p === "lastMonth") return [isoDay(new Date(y, m - 1, 1)), isoDay(new Date(y, m, 0))];
  if (p === "next30") return [isoDay(now), isoDay(addDays(now, 30))];
  if (p === "custom") return [from || null, to || null];
  return [null, null];
}

export interface PayFilter {
  status: PayStatus;
  period: Period;
  from?: string;
  to?: string;
  /** Only paid rows have a method. */
  method: PaymentMethod | "";
  query: string;
}

/** Paid rows are dated when paid; due and overdue rows when they fall due. */
export function filterPayments(rows: Payment[], f: PayFilter, nameOf: (studentId: string) => string, now = new Date()): Payment[] {
  const [lo, hi] = periodRange(f.period, now, f.from, f.to);
  const q = f.query.trim().toLowerCase();
  return rows.filter((p) => {
    if (f.status !== "all" && p.status !== f.status) return false;
    // "Due in the next 30 days" is about what's still to pay.
    if (f.period === "next30" && p.status === "paid") return false;
    const day = isoDay(p.date);
    if (lo && day < lo) return false;
    if (hi && day > hi) return false;
    if (f.method && (p.status !== "paid" || p.method !== f.method)) return false;
    if (q && !nameOf(p.studentId).toLowerCase().includes(q) && !p.label.toLowerCase().includes(q) && !p.ref.toLowerCase().includes(q)) return false;
    return true;
  });
}

const STATUS_ORDER: Record<Payment["status"], number> = { overdue: 0, due: 1, paid: 2, refunded: 3 };

export function sortPayments(rows: Payment[], s: PaySort, nameOf: (studentId: string) => string, methodLabel: (p: Payment) => string): Payment[] {
  const by: Record<SortKey, (a: Payment, b: Payment) => number> = {
    date: (a, b) => a.date.localeCompare(b.date),
    amount: (a, b) => a.amount - b.amount,
    student: (a, b) => nameOf(a.studentId).localeCompare(nameOf(b.studentId)),
    status: (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
    method: (a, b) => methodLabel(a).localeCompare(methodLabel(b)),
  };
  const sign = s.dir === "asc" ? 1 : -1;
  // Ties fall back to the date (newest first), so the order is stable and sensible.
  return [...rows].sort((a, b) => sign * by[s.key](a, b) || b.date.localeCompare(a.date));
}

export function paymentTotals(rows: Payment[]) {
  const sum = (st: Payment["status"]) => rows.filter((p) => p.status === st).reduce((a, p) => a + p.amount, 0);
  return { count: rows.length, paid: sum("paid"), due: sum("due"), overdue: sum("overdue"), refunded: sum("refunded") };
}

/** The selection as an export table (CSV, Excel, PDF): same columns as the page. */
export function paymentsTable(rows: Payment[], o: { school: string; scope: string; nameOf: (id: string) => string; methodLabel: (p: Payment) => string; statusLabel: (p: Payment) => string; generated: Date }): ExportTable {
  const t = paymentTotals(rows);
  return {
    title: "Payments",
    meta: [o.school, o.scope, `Generated ${o.generated.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}`],
    columns: [
      { label: "Student", width: 22 },
      { label: "Item", width: 18 },
      { label: "Date", kind: "date", width: 12 },
      { label: "Method", width: 14 },
      { label: "Reference", width: 14 },
      { label: "Amount (LKR)", kind: "money", width: 14 },
      { label: "Status", kind: "status", width: 11 },
    ],
    tones: rows.map((p) => p.status as Tone),
    summary: [
      { label: "Payments", value: String(t.count), tone: "neutral" },
      { label: "Paid", value: t.paid, tone: "paid" },
      { label: "Due", value: t.due, tone: "due" },
      { label: "Overdue", value: t.overdue, tone: "overdue" },
    ],
    rows: rows.map((p) => [o.nameOf(p.studentId), p.label, { date: isoDay(p.date) }, o.methodLabel(p), p.status === "paid" || p.status === "refunded" ? p.ref : "", p.amount, o.statusLabel(p)]),
    totals: [
      ["Payments", String(t.count)],
      ["Paid", t.paid],
      ["Due", t.due],
      ["Overdue", t.overdue],
      ...(t.refunded ? ([["Refunded", t.refunded]] as [string, number][]) : []),
    ],
  };
}
