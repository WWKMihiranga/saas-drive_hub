"use client";
import { useMemo } from "react";
import { useDemo } from "./store";
import { computeLicenceDates, deadlinesFor } from "./rules";
import { isHeavy } from "./licence";
import { ledger, type LedgerSources } from "./cashbook";
import type { CalEvent, EventType } from "./types";

/** Everything the signed-in demo student needs, across all their schools. */
export function useStudentView() {
  const data = useDemo((s) => s.data);
  const studentId = useDemo((s) => s.session.studentId);
  return useMemo(() => {
    const student = data.students.find((s) => s.id === studentId) ?? data.students[0];
    const enrolments = data.enrolments.filter((e) => e.studentId === student.id);
    const ids = new Set(enrolments.map((e) => e.id));
    const schoolIds = new Set(enrolments.map((e) => e.schoolId));
    const events = data.events.filter(
      (e) => e.status !== "cancelled" && (e.studentId === student.id || (e.type === "theory" && schoolIds.has(e.schoolId) && e.attendees?.includes(student.id))),
    );
    const payments = data.payments.filter((p) => ids.has(p.enrolmentId));
    // Courses still on the go or finished; a cancelled one (e.g. a checkout replaced by a new one) only
    // lives on in the payment history.
    const courses = enrolments.filter((e) => e.status !== "cancelled");
    const deadlines = deadlinesFor(data, (e) => e.studentId === student.id && e.status !== "cancelled");
    const primary = enrolments.find((e) => e.status === "active") ?? courses[0] ?? enrolments[0];
    const pkg = primary && data.packages.find((p) => p.id === primary.packageId);
    const dates = primary ? computeLicenceDates(primary, student, !!pkg && isHeavy(pkg)) : undefined;
    return { data, student, enrolments, courses, events, payments, deadlines, primary, dates };
  }, [data, studentId]);
}

/** Owner view: one tenant's data only (tenant isolation, SRS NF-SEC-01). */
export function useSchoolView() {
  const data = useDemo((s) => s.data);
  const schoolId = useDemo((s) => s.session.schoolId);
  return useMemo(() => {
    const school = data.schools.find((s) => s.id === schoolId)!;
    const enrolments = data.enrolments.filter((e) => e.schoolId === schoolId);
    const studentIds = new Set(enrolments.map((e) => e.studentId));
    return {
      data,
      school,
      enrolments,
      students: data.students.filter((s) => studentIds.has(s.id)),
      events: data.events.filter((e) => e.schoolId === schoolId),
      payments: data.payments.filter((p) => p.schoolId === schoolId),
      instructors: data.instructors.filter((i) => i.schoolId === schoolId),
      vehicles: data.vehicles.filter((v) => v.schoolId === schoolId),
      packages: data.packages.filter((p) => p.schoolId === schoolId),
      branches: data.branches.filter((b) => b.schoolId === schoolId),
      deadlines: deadlinesFor(data, (e) => e.schoolId === schoolId),
    };
  }, [data, schoolId]);
}

export function eventsOfType(events: CalEvent[], types: EventType[]) {
  return events.filter((e) => types.includes(e.type));
}

/**
 * Whether the signed-in office user sees what the school spends (owner and accountant). The API
 * only sends expenses to them; front desk can still log fuel.
 */
export function useMoneyAccess(): boolean {
  return useDemo((s) => s.data.expenses !== undefined);
}

/** Every account's ledger (main cash book and banks), with balances: owner and accountant only. */
export function useLedgers() {
  const { data, payments, vehicles } = useSchoolView();
  return useMemo(() => {
    const accounts = data.accounts ?? [];
    const sources: LedgerSources = { accounts, payments, expenses: data.expenses ?? [], transfers: data.transfers ?? [], vehicles, nameOf: (id: string) => data.students.find((s) => s.id === id)?.name ?? "Student" };
    const ledgers = Object.fromEntries(accounts.map((a) => [a.id, ledger(a, sources)]));
    const balances: Record<string, number> = Object.fromEntries(accounts.map((a) => [a.id, ledgers[a.id].at(-1)?.balance ?? 0]));
    return { accounts, sources, ledgers, balances };
  }, [data.accounts, data.expenses, data.transfers, data.students, payments, vehicles]);
}
