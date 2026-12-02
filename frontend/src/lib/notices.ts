/**
 * The bell's notifications: where each kind leads, and (demo mode) the notices the reminder jobs
 * would have created, worked out from the demo data with drivehub-api's rules. Pure, unit tested;
 * the hook is in useNotices.ts.
 */
import { deadlinesFor } from "./rules";
import { daysBetween } from "./dates";
import { EVENT_LABEL, fmtDate, rs } from "./format";
import type { DemoData, Notice, NoticeKind, Session } from "./types";

export type NoticeArea = "student" | "owner";

/** Where a notification takes you. */
export function noticeHref(area: NoticeArea, kind: NoticeKind = "general"): string | undefined {
  if (area === "student") return kind === "exam" || kind === "lesson" ? "/student/calendar/" : kind === "deadline" || kind === "trial" ? "/student/journey/" : kind === "payment" ? "/student/payments/" : undefined;
  return kind === "vehicle" ? "/school/vehicles/" : kind === "instructor" ? "/school/instructors/" : kind === "payment" ? "/school/payments/" : kind === "exam" || kind === "lesson" ? "/school/calendar/" : undefined;
}

const when = (d: string) => new Date(d).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Demo mode: the notices the reminder jobs would have created by now (same steps as drivehub-api). */
export function demoNotices(data: DemoData, area: NoticeArea, session: Session, now = new Date()): Notice[] {
  const out: Notice[] = [];
  const school = (id: string) => data.schools.find((s) => s.id === id)?.name ?? "Your school";
  const push = (n: Omit<Notice, "read" | "audience" | "ownerId" | "date"> & { date?: string }, ownerId: string) =>
    // No time: these are worked out for today, not created at a moment (the bell shows no "ago").
    out.push({ audience: area === "student" ? "student" : "school", ownerId, read: false, date: n.date ?? "", ...n });

  if (area === "student") {
    const sid = session.studentId;
    for (const ev of data.events) {
      if (ev.studentId !== sid || ev.status !== "scheduled" || !(ev.type === "written" || ev.type === "trial" || ev.type === "medical")) continue;
      const hours = (new Date(ev.start).getTime() - now.getTime()) / 3_600_000;
      if (hours <= 0 || hours > 72) continue;
      const soon = hours <= 24;
      push({ id: `demo-exam-${ev.id}`, kind: "exam", tone: soon ? "warning" : "info", title: soon ? "Exam tomorrow" : "Exam coming up", body: `${school(ev.schoolId)}: reminder, your ${EVENT_LABEL[ev.type].toLowerCase()} is on ${when(ev.start)}. Bring your NIC.` }, sid);
    }
    for (const d of deadlinesFor(data, (e) => e.studentId === sid && e.status === "active", now)) {
      if (d.kind === "earliestTrial") {
        if (d.daysLeft < 0 || d.daysLeft > 7) continue;
        push({ id: `demo-${d.id}`, kind: "trial", tone: "success", title: "Your trial is near", body: `${school(d.schoolId)}: you can sit your DMT practical trial from ${fmtDate(d.date)}. Ask us to book it.` }, sid);
      } else if (d.daysLeft >= 0 && d.daysLeft <= 30) {
        const what = d.kind === "permit" ? "learner's permit" : "medical certificate";
        push({ id: `demo-${d.id}`, kind: "deadline", tone: "warning", title: d.kind === "permit" ? "Learner's permit expiring" : "Medical expiring", body: `${school(d.schoolId)}: your ${what} expires on ${fmtDate(d.date)} (${d.daysLeft} days).` }, sid);
      }
    }
    for (const p of data.payments) {
      if (p.studentId !== sid || p.status !== "overdue") continue;
      push({ id: `demo-pay-${p.id}`, kind: "payment", tone: "error", title: "Payment overdue", body: `${school(p.schoolId)}: your "${p.label}" instalment of ${rs(p.amount)} was due on ${fmtDate(p.date)}.` }, sid);
    }
  } else {
    const sch = session.schoolId;
    for (const v of data.vehicles.filter((x) => x.schoolId === sch && x.status !== "retired")) {
      for (const [doc, d] of [["insurance", v.insuranceExpiry], ["revenue licence", v.revenueExpiry]] as const) {
        const days = daysBetween(now, d);
        if (days > 30 || days < -30) continue;
        push({ id: `demo-doc-${v.id}-${doc}`, kind: "vehicle", tone: days < 0 ? "error" : "warning", title: days < 0 ? "Vehicle document expired" : "Vehicle document expiring", body: `The ${doc} for ${v.reg} ${days < 0 ? "expired" : "expires"} on ${fmtDate(d)}${days < 0 ? "" : ` (${days} days)`}.` }, sch);
      }
    }
    for (const i of data.instructors.filter((x) => x.schoolId === sch)) {
      const days = daysBetween(now, i.licenceExpiry);
      if (days > 30 || days < -30) continue;
      push({ id: `demo-lic-${i.id}`, kind: "instructor", tone: days < 0 ? "error" : "warning", title: days < 0 ? "Instructor licence expired" : "Instructor licence expiring", body: `${i.name}'s instructor licence ${days < 0 ? "expired" : "expires"} on ${fmtDate(i.licenceExpiry)}.` }, sch);
    }
  }
  return out;
}

/** "Just now", "25 min ago", "3 h ago", "Yesterday", "4 days ago", then the date. */
export function ago(date: string, now = new Date()): string {
  const mins = Math.round((now.getTime() - new Date(date).getTime()) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  const days = daysBetween(date, now);
  if (days <= 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return fmtDate(date);
}

