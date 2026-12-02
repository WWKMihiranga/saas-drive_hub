/**
 * Owner dashboard and report figures computed from real data (api mode). The mock demo keeps its
 * illustrative deltas. Pure functions, tested in kpis.test.ts.
 */
import type { Enrolment, Payment } from "./types";
import { isoDay } from "./dates";

/** Whole-percent change, or undefined when there is nothing to compare with. */
export function pctChange(now: number, before: number): number | undefined {
  if (before <= 0) return undefined;
  return Math.round(((now - before) / before) * 100);
}

/** Enrolments that were in progress at the start of `day`: started before it, not cancelled, not yet licensed. */
export function activeAt(enrolments: Enrolment[], day: Date): number {
  const d = isoDay(day);
  return enrolments.filter((e) => (e.status as string) !== "cancelled" && new Date(e.createdAt) < day && (!e.licensedDate || e.licensedDate >= d)).length;
}

/** Active students now vs at the start of this month. */
export function activeStudentsDelta(enrolments: Enrolment[], now = new Date()): number | undefined {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const current = enrolments.filter((e) => e.status === "active").length;
  return pctChange(current, activeAt(enrolments, monthStart));
}

/**
 * Collected this month so far vs the same number of days last month (a fair comparison early in
 * the month, unlike the whole of last month).
 */
export function collectedDelta(payments: Payment[], now = new Date()): number | undefined {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastUntil = new Date(lastStart.getTime() + (now.getTime() - monthStart.getTime()));
  const sum = (from: Date, to: Date) =>
    payments.filter((p) => p.status === "paid" && new Date(p.date) >= from && new Date(p.date) < to).reduce((a, p) => a + p.amount, 0);
  return pctChange(sum(monthStart, now), sum(lastStart, lastUntil));
}

/** Students licensed since the start of the current calendar quarter. */
export function licensedThisQuarter(enrolments: Enrolment[], now = new Date()): number {
  const q = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
  const from = isoDay(q);
  return enrolments.filter((e) => e.stage === "licensed" && !!e.licensedDate && e.licensedDate >= from).length;
}
