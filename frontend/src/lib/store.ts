"use client";
/**
 * One Zustand store the portals read. "mock" mode (default): the in-browser demo, persisted,
 * every mutation implemented here. "api" mode: `data` is the signed-in area's snapshot from
 * drivehub-api (see data/portal.ts) and the actions call the API; only preferences persist.
 * Actions may return a Promise in api mode, so call sites `await` them (harmless in mock mode).
 */
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { CalEvent, DemoData, Enrolment, EventStatus, Expense, ExpenseInput, ExpenseMethod, FailDetails, MoneyAccount, MoneyAccountInput, MoneyTransfer, TransferInput, Locale, Package, PackageInput, Payee, PayeeInput, PaymentMethod, PriorLicence, Role, SalaryRun, Session, Skills, Stage, StartPoint, Student, Vehicle, VehicleInput } from "./types";
import { buildSeed } from "./seed";
import { isoDay } from "./dates";
import { normalizeReg, startFields } from "./rules";
import { cleanExpense, salaryRunOf, salarySheet } from "./expenses";
import { INTERBANK_FEE, transferOf } from "./cashbook";
import { USE_API } from "./data/config";
import { EMPTY_DATA, apiActions } from "./data/portal";

/** Value-returning actions are async in api mode. Void actions may return a Promise too (awaitable). */
type MaybePromise<T> = T | Promise<T>;

export type ThemePref = "system" | "light" | "dark";

interface State {
  data: DemoData;
  seedDay: string;
  session: Session;
  locale: Locale;
  theme: ThemePref;
  hydrated: boolean;
}

interface Actions {
  setRole: (role: Role) => void;
  setSession: (patch: Partial<Session>) => void;
  setLocale: (l: Locale) => void;
  setTheme: (t: ThemePref) => void;
  resetDemo: () => void;
  bookLesson: (a: { enrolmentId: string; start: string; minutes?: number; instructorId: string; vehicleId?: string; pickup?: string }) => MaybePromise<CalEvent>;
  rescheduleEvent: (eventId: string, start: string) => void;
  cancelEvent: (eventId: string) => void;
  setAttendance: (eventId: string, status: EventStatus) => void;
  /** `note` is the instructor's note to the student (stored in api mode). */
  rateSkills: (enrolmentId: string, skills: Skills, eventId?: string, note?: string) => void;
  recordPayment: (a: { enrolmentId: string; amount: number; method: PaymentMethod; label?: string }) => MaybePromise<string>;
  enrol: (a: {
    student: Omit<Student, "id"> & { id?: string };
    schoolId: string;
    /** api mode, online enrolment */
    schoolSlug?: string;
    packageId: string;
    deposit: number;
    method: PaymentMethod;
    instructorPreference?: "female" | "any";
    consent?: boolean;
    /** Stage-wise registration: where the learner is in the licence process (default: from the medical). */
    start?: StartPoint;
    /** Heavy vehicle courses: the applicant's light licence. */
    prior?: PriorLicence;
  }) => MaybePromise<{ enrolmentId: string; studentId: string; ref?: string }>;
  setStage: (enrolmentId: string, stage: Stage, patch?: Partial<Enrolment>) => void;
  /** NTMI medical done on `on` (yyyy-mm-dd); with `eventId`, on its calendar entry. Moves to the written test. */
  recordMedical: (enrolmentId: string, on: string, eventId?: string) => MaybePromise<void>;
  /** A result on a booked written test, trial or medical, dated that entry's day; `fail`: what went wrong. */
  recordExamResult: (eventId: string, passed: boolean, fail?: FailDetails) => MaybePromise<void>;
  /** A written test or trial result without a calendar entry, dated `on`. */
  recordTestResult: (enrolmentId: string, test: "written" | "trial", passed: boolean, on: string, fail?: FailDetails) => MaybePromise<void>;
  /** After the attempt limit: the student's new DMT application (re-sits can be booked again). */
  reapply: (enrolmentId: string, test: "written" | "trial") => MaybePromise<void>;
  setSchoolStatus: (schoolId: string, status: "active" | "pending" | "suspended") => void;
  /** Vehicles page: into maintenance (with the reason, for its history) or back in service. */
  toggleVehicleMaintenance: (vehicleId: string, reason?: string) => MaybePromise<void>;
  /** Expenses: add (no id) or edit. Front desk may add fuel only (the API checks). */
  saveExpense: (input: ExpenseInput, expenseId?: string) => MaybePromise<Expense>;
  deleteExpense: (expenseId: string) => MaybePromise<void>;
  /** Salaries: someone's pay terms (add with no id). */
  savePayee: (input: PayeeInput, payeeId?: string) => MaybePromise<Payee>;
  /** "Record as paid": the month's salary sheet and its salary expenses. */
  recordSalaries: (month: string, paidOn: string, method: ExpenseMethod, accountId?: string) => MaybePromise<SalaryRun>;
  /** Cash book: add (no id) or edit a bank account, or the main cash book's opening balance. */
  saveAccount: (input: MoneyAccountInput, accountId?: string) => MaybePromise<MoneyAccount>;
  /** "Record transaction": deposit, withdrawal or other; between two banks, the fee is its own expense. */
  recordTransfer: (input: TransferInput) => MaybePromise<MoneyTransfer>;
  deleteTransfer: (transferId: string) => MaybePromise<void>;
  undoSalaries: (runId: string) => MaybePromise<void>;
  /** Vehicles page: add (no id) or edit a vehicle of the signed-in school. */
  saveVehicle: (input: VehicleInput, vehicleId?: string) => MaybePromise<Vehicle>;
  /** Packages page: add (no id) or edit a package of the signed-in school. */
  savePackage: (input: PackageInput, packageId?: string) => MaybePromise<Package>;
  addLead: (lead: { name: string; school: string; phone: string; town: string }) => void;
  /** api mode: reload the signed-in area's data from the API (no-op in mock mode). */
  refreshPortal: () => void;
}

const fresh = () => {
  const now = new Date();
  // api mode starts empty: each portal loads its own snapshot after sign-in.
  return { data: USE_API ? EMPTY_DATA : buildSeed(now), seedDay: isoDay(now) };
};

const DEFAULT_SESSION: Session = { role: "visitor", studentId: "stu-01", schoolId: "sch-01", instructorId: "ins-02" };

let counter = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}${(++counter).toString(36)}`;

export const useDemo = create<State & Actions>()(
  persist(
    (set, get) => ({
      ...fresh(),
      session: DEFAULT_SESSION,
      locale: "en",
      theme: "system",
      hydrated: false,

      setRole: (role) => set((s) => ({ session: { ...s.session, role } })),
      setSession: (patch) => set((s) => ({ session: { ...s.session, ...patch } })),
      setLocale: (locale) => set({ locale }),
      setTheme: (theme) => set({ theme }),
      resetDemo: () => set({ ...fresh() }),

      bookLesson: ({ enrolmentId, start, minutes = 60, instructorId, vehicleId, pickup }) => {
        const { data } = get();
        const e = data.enrolments.find((x) => x.id === enrolmentId)!;
        const pkg = data.packages.find((p) => p.id === e.packageId)!;
        // Named after the vehicle used: a car + motorcycle course has motorcycle lessons too.
        const cls = data.vehicles.find((v) => v.id === vehicleId)?.cls ?? pkg.cls;
        const kind = cls === "A" ? "Motorcycle" : cls === "B1" ? "Three-wheeler" : cls === "C" ? "Heavy vehicle" : "Car";
        const ev: CalEvent = {
          id: uid("evt"), schoolId: e.schoolId, type: "lesson", title: `${kind} lesson`, start,
          end: new Date(new Date(start).getTime() + minutes * 60_000).toISOString(), status: "scheduled",
          studentId: e.studentId, enrolmentId, instructorId, vehicleId, branchId: e.branchId, pickup,
        };
        set({ data: { ...data, events: [...data.events, ev].sort((a, b) => a.start.localeCompare(b.start)) } });
        return ev;
      },
      rescheduleEvent: (eventId, start) =>
        set(({ data }) => ({
          data: {
            ...data,
            events: data.events.map((ev) => {
              if (ev.id !== eventId) return ev;
              const dur = new Date(ev.end).getTime() - new Date(ev.start).getTime();
              return { ...ev, start, end: new Date(new Date(start).getTime() + dur).toISOString() };
            }),
          },
        })),
      cancelEvent: (eventId) =>
        set(({ data }) => ({ data: { ...data, events: data.events.map((ev) => (ev.id === eventId ? { ...ev, status: "cancelled" } : ev)) } })),
      setAttendance: (eventId, status) =>
        set(({ data }) => ({ data: { ...data, events: data.events.map((ev) => (ev.id === eventId ? { ...ev, status } : ev)) } })),
      rateSkills: (enrolmentId, skills, eventId) =>
        set(({ data }) => ({
          data: {
            ...data,
            enrolments: data.enrolments.map((e) => (e.id === enrolmentId ? { ...e, skills } : e)),
            events: eventId ? data.events.map((ev) => (ev.id === eventId ? { ...ev, status: "completed" } : ev)) : data.events,
          },
        })),
      recordPayment: ({ enrolmentId, amount, method, label = "Payment" }) => {
        const ref = `PH-${Math.floor(100000 + Math.random() * 899999)}`;
        set(({ data }) => {
          const e = data.enrolments.find((x) => x.id === enrolmentId)!;
          let remaining = amount;
          const payments = data.payments.map((p) => {
            if (p.enrolmentId !== enrolmentId || (p.status !== "due" && p.status !== "overdue") || remaining <= 0) return p;
            if (remaining >= p.amount) {
              remaining -= p.amount;
              return { ...p, status: "paid" as const, method, date: new Date().toISOString(), ref };
            }
            const left = p.amount - remaining;
            remaining = 0;
            return { ...p, amount: left };
          });
          const paidRow = { id: uid("pay"), enrolmentId, schoolId: e.schoolId, studentId: e.studentId, amount, method, date: new Date().toISOString(), status: "paid" as const, ref, label };
          const merged = payments.some((p) => p.ref === ref) ? payments : [...payments, paidRow];
          return {
            data: {
              ...data,
              payments: merged,
              enrolments: data.enrolments.map((x) => (x.id === enrolmentId ? { ...x, paid: Math.min(x.total, x.paid + amount) } : x)),
            },
          };
        });
        return ref;
      },
      enrol: ({ student, schoolId, packageId, deposit, method, start, prior }) => {
        const { data } = get();
        const pkg = data.packages.find((p) => p.id === packageId)!;
        const studentId = student.id ?? uid("stu");
        const instructor = data.instructors.find((i) => i.schoolId === schoolId && i.classes.includes(pkg.cls)) ?? data.instructors.find((i) => i.schoolId === schoolId)!;
        const enrolmentId = uid("enr");
        const now = new Date();
        const enrolment: Enrolment = {
          id: enrolmentId, studentId, schoolId, packageId, instructorId: instructor.id, branchId: instructor.branchId, status: "active", stage: "medical",
          createdAt: now.toISOString(), medicalDate: isoDay(now), writtenAttempts: 0, trialAttempts: 0, total: pkg.price, paid: deposit, lessonsTotal: pkg.lessons,
          skills: { mirrors: 0, movingOff: 0, steering: 0, reverseParking: 0, lManoeuvre: 0, roadRules: 0, speed: 0, junctions: 0 },
          ...(start ? startFields(start) : {}),
          ...(prior?.category ? { priorCategory: prior.category, priorLicenceDate: prior.date } : {}),
        };
        const students = student.id ? data.students : [...data.students, { ...student, id: studentId } as Student];
        const pays = [
          { id: uid("pay"), enrolmentId, schoolId, studentId, amount: deposit, method, date: now.toISOString(), status: "paid" as const, ref: `PH-${Math.floor(100000 + Math.random() * 899999)}`, label: "Deposit" },
        ];
        if (pkg.price - deposit > 0)
          pays.push({ id: uid("pay"), enrolmentId, schoolId, studentId, amount: pkg.price - deposit, method: "card", date: new Date(now.getTime() + 30 * 86400000).toISOString(), status: "due" as never, ref: "—", label: "Balance" });
        set({ data: { ...data, students, enrolments: [...data.enrolments, enrolment], payments: [...data.payments, ...pays] } });
        return { enrolmentId, studentId };
      },
      setStage: (enrolmentId, stage, patch) =>
        set(({ data }) => ({ data: { ...data, enrolments: data.enrolments.map((e) => (e.id === enrolmentId ? { ...e, ...patch, stage } : e)) } })),
      recordMedical: (enrolmentId, on, eventId) => {
        set(({ data }) => ({
          data: {
            ...data,
            enrolments: data.enrolments.map((e) => (e.id === enrolmentId ? { ...e, stage: "written", medicalDate: on } : e)),
            events: eventId ? data.events.map((ev) => (ev.id === eventId ? { ...ev, status: "completed" } : ev)) : data.events,
          },
        }));
      },
      recordExamResult: (eventId, passed, fail) => {
        const ev = get().data.events.find((x) => x.id === eventId);
        if (!ev?.enrolmentId) return;
        const on = isoDay(ev.start);
        set(({ data }) => ({ data: { ...data, events: data.events.map((x) => (x.id === eventId ? { ...x, status: "completed" } : x)) } }));
        if (ev.type === "medical") {
          if (passed) get().recordMedical(ev.enrolmentId, on);
        } else if (ev.type === "written" || ev.type === "trial") get().recordTestResult(ev.enrolmentId, ev.type, passed, on, fail);
      },
      recordTestResult: (enrolmentId, test, passed, on, fail) => {
        set(({ data }) => ({
          data: {
            ...data,
            enrolments: data.enrolments.map((x) => {
              if (x.id !== enrolmentId) return x;
              // Keep the attempt (and what went wrong) in the history, as the API does.
              const e = { ...x, attempts: [...(x.attempts ?? []), { test, on, passed, faults: passed ? [] : (fail?.faults ?? []), note: passed ? undefined : fail?.note.trim() || undefined }] };
              if (test === "written")
                return passed
                  ? { ...e, stage: "permit", writtenDate: on, writtenResult: "pass", writtenAttempts: e.writtenAttempts + 1, permitDate: on }
                  : { ...e, writtenDate: on, writtenResult: "fail", writtenAttempts: e.writtenAttempts + 1 };
              return passed
                ? { ...e, stage: "licensed", status: "completed", licensedDate: on, trialDate: on, trialAttempts: e.trialAttempts + 1 }
                : { ...e, trialDate: on, trialAttempts: e.trialAttempts + 1 };
            }),
          },
        }));
      },
      reapply: (enrolmentId, test) => {
        set(({ data }) => ({ data: { ...data, enrolments: data.enrolments.map((e) => (e.id === enrolmentId ? { ...e, reapplied: [...(e.reapplied ?? []), { test, on: isoDay(new Date()) }] } : e)) } }));
      },
      setSchoolStatus: (schoolId, status) =>
        set(({ data }) => ({ data: { ...data, schools: data.schools.map((s) => (s.id === schoolId ? { ...s, status, verified: status === "active" ? true : s.verified } : s)) } })),
      toggleVehicleMaintenance: (vehicleId, reason) => {
        set(({ data }) => ({
          data: {
            ...data,
            vehicles: data.vehicles.map((v) =>
              v.id !== vehicleId ? v : v.status === "active" ? { ...v, status: "maintenance", maintenanceReason: reason?.trim(), maintenanceSince: isoDay(new Date()) } : { ...v, status: "active", maintenanceReason: undefined, maintenanceSince: undefined },
            ),
          },
        }));
      },
      saveExpense: (input, expenseId) => {
        const { data } = get();
        const list = data.expenses ?? [];
        const old = list.find((e) => e.id === expenseId);
        if (old?.salaryRunId) throw new Error("This is part of a salary run. Undo the run on the Salaries tab to change it.");
        if (old?.transferId || old?.parentExpenseId) throw new Error("This inter-bank fee goes with its transaction. Change or delete that instead.");
        const e: Expense = { ...cleanExpense(input), id: old?.id ?? uid("exp") };
        // The fee follows the expense: removed, and added again if it still applies (same amount unless a new one is given).
        const rest = (old ? list.map((x) => (x.id === old.id ? e : x)) : [e, ...list]).filter((x) => x.parentExpenseId !== e.id);
        const was = old ? list.find((x) => x.parentExpenseId === old.id)?.amount : undefined;
        if (e.interbank) rest.push({ id: uid("exp"), category: "bank_charges", amount: input.fee ?? was ?? INTERBANK_FEE, date: e.date, method: "bank", accountId: e.accountId, parentExpenseId: e.id, note: `Inter-bank transfer fee: ${e.vendor ?? e.category}` });
        const expenses = rest.sort((a, b) => b.date.localeCompare(a.date));
        set({ data: { ...data, expenses } });
        return e;
      },
      deleteExpense: (expenseId) => {
        const { data } = get();
        const e = data.expenses?.find((x) => x.id === expenseId);
        if (e?.salaryRunId) throw new Error("This is part of a salary run. Undo the run on the Salaries tab to change it.");
        if (e?.transferId || e?.parentExpenseId) throw new Error("This inter-bank fee goes with its transaction. Change or delete that instead.");
        set({ data: { ...data, expenses: (data.expenses ?? []).filter((x) => x.id !== expenseId && x.parentExpenseId !== expenseId) } });
      },
      savePayee: (input, payeeId) => {
        const { data } = get();
        const list = data.payees ?? [];
        if (input.instructorId && list.some((p) => p.instructorId === input.instructorId && p.id !== payeeId)) throw new Error("This instructor already has pay terms. Edit those instead.");
        const freelance = input.payType === "lessons";
        const p: Payee = {
          ...input,
          name: input.name.trim(),
          role: input.role.trim(),
          basic: freelance ? 0 : input.basic,
          lessonRate: input.payType === "monthly" ? 0 : input.lessonRate,
          epf: freelance ? false : input.epf,
          id: payeeId ?? uid("payee"),
        };
        set({ data: { ...data, payees: payeeId ? list.map((x) => (x.id === payeeId ? p : x)) : [...list, p] } });
        return p;
      },
      recordSalaries: (month, paidOn, method, accountId) => {
        const { data } = get();
        const runs = data.salaryRuns ?? [];
        if (runs.some((r) => r.month === month)) throw new Error("Salaries for this month are already recorded. Undo that run to record it again.");
        const sheet = salarySheet(month, data.payees ?? [], data.events, [], (id) => data.instructors.find((i) => i.id === id)?.name);
        if (!sheet.lines.some((l) => l.gross > 0)) throw new Error("No one has pay for this month. Add pay terms first.");
        const bank = data.accounts?.find((a) => a.id === accountId && a.kind === "bank")?.id;
        const { run, expenses } = salaryRunOf(sheet, paidOn, method, uid("run"), () => uid("exp"), bank);
        set({ data: { ...data, salaryRuns: [run, ...runs].sort((a, b) => b.month.localeCompare(a.month)), expenses: [...expenses, ...(data.expenses ?? [])].sort((a, b) => b.date.localeCompare(a.date)) } });
        return run;
      },
      saveAccount: (input, accountId) => {
        const { data } = get();
        const list = data.accounts ?? [];
        const old = list.find((a) => a.id === accountId);
        const a: MoneyAccount =
          old?.kind === "cash"
            ? { ...old, openingBalance: input.openingBalance, openingDate: input.openingDate || undefined }
            : { kind: "bank", id: old?.id ?? uid("acc"), bank: input.bank?.trim(), branch: input.branch?.trim() || undefined, accountNo: input.accountNo?.trim(), openingBalance: input.openingBalance, openingDate: input.openingDate || undefined, active: input.active };
        set({ data: { ...data, accounts: old ? list.map((x) => (x.id === old.id ? a : x)) : [...list, a] } });
        return a;
      },
      recordTransfer: (input) => {
        const { data } = get();
        const { transfer, fee } = transferOf(input, data.accounts ?? [], uid("trf"), uid("exp"));
        set({ data: { ...data, transfers: [transfer, ...(data.transfers ?? [])], expenses: fee ? [fee, ...(data.expenses ?? [])].sort((a, b) => b.date.localeCompare(a.date)) : data.expenses } });
        return transfer;
      },
      deleteTransfer: (transferId) => {
        set(({ data }) => ({ data: { ...data, transfers: (data.transfers ?? []).filter((t) => t.id !== transferId), expenses: (data.expenses ?? []).filter((e) => e.transferId !== transferId) } }));
      },
      undoSalaries: (runId) => {
        set(({ data }) => ({ data: { ...data, salaryRuns: (data.salaryRuns ?? []).filter((r) => r.id !== runId), expenses: (data.expenses ?? []).filter((e) => e.salaryRunId !== runId) } }));
      },
      saveVehicle: (input, vehicleId) => {
        const { data, session } = get();
        const old = data.vehicles.find((v) => v.id === vehicleId);
        const v: Vehicle = { ...input, reg: normalizeReg(input.reg), model: input.model.trim(), id: old?.id ?? uid("veh"), schoolId: session.schoolId, status: old?.status ?? "active" };
        set({ data: { ...data, vehicles: old ? data.vehicles.map((x) => (x.id === old.id ? v : x)) : [...data.vehicles, v] } });
        return v;
      },
      savePackage: (input, packageId) => {
        const { data, session } = get();
        const old = data.packages.find((p) => p.id === packageId);
        const p: Package = { ...old, ...input, name: input.name.trim(), id: old?.id ?? uid("pkg"), schoolId: session.schoolId };
        set({ data: { ...data, packages: old ? data.packages.map((x) => (x.id === old.id ? p : x)) : [...data.packages, p] } });
        return p;
      },
      addLead: (lead) => set(({ data }) => ({ data: { ...data, leads: [...data.leads, { ...lead, id: uid("lead"), createdAt: new Date().toISOString() }] } })),

      refreshPortal: () => {},

      // api mode: the same actions, against drivehub-api.
      ...(USE_API ? apiActions(set, get) : {}),
    }),
    {
      name: USE_API ? "drivehub-prefs-v1" : "drivehub-demo-v1",
      version: 1,
      storage: createJSONStorage(() => {
        try {
          return localStorage;
        } catch {
          return sessionStorage;
        }
      }),
      skipHydration: true,
      // api mode keeps only preferences in the browser; data and session come from the API.
      partialize: (s) => (USE_API ? { locale: s.locale, theme: s.theme } : { data: s.data, seedDay: s.seedDay, session: s.session, locale: s.locale, theme: s.theme }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        // Regenerate dated demo data when the stored copy is from an earlier day.
        if (!USE_API && state.seedDay !== isoDay(new Date())) useDemo.setState({ ...fresh() });
        useDemo.setState({ hydrated: true });
      },
    },
  ),
);

/* ------------------------------ Selectors ----------------------------- */
export const byId = <T extends { id: string }>(arr: T[], id?: string) => (id ? arr.find((x) => x.id === id) : undefined);
