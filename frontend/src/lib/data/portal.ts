"use client";
/**
 * "api" mode: the portals keep reading the same DemoData shape from the store; it is filled from
 * the API snapshot for the signed-in area (already filtered by the server to what the user may see).
 */
import type { CalEvent, DemoData, Expense, ExpenseInput, ExpenseMethod, FailDetails, MoneyAccount, MoneyAccountInput, MoneyTransfer, TransferInput, Package, PackageInput, Payee, PayeeInput, PaymentMethod, PriorLicence, Role, SalaryRun, Session, Skills, Stage, StartPoint, Student, Vehicle, VehicleInput } from "@/lib/types";
import { cleanExpense } from "@/lib/expenses";
import { LICENCE_RULES } from "@/lib/rules";
import { ApiError, apiFetch } from "./api";
import { refresh, type ApiRole, type Me } from "./auth";

export type Area = Exclude<Role, "visitor">;

export const EMPTY_DATA: DemoData = { schools: [], branches: [], instructors: [], vehicles: [], packages: [], students: [], enrolments: [], events: [], payments: [], reviews: [], leads: [], notices: [] };

const ROLES_FOR: Record<Area, ApiRole[]> = {
  student: ["STUDENT", "GUARDIAN"],
  owner: ["SCHOOL_OWNER", "FRONT_DESK", "ACCOUNTANT"],
  instructor: ["INSTRUCTOR"],
  admin: ["PLATFORM_ADMIN"],
};

/** The session ids for an area, from the user's grants; null when the user can't open it. */
export function sessionFor(area: Area, me: Me | null): Session | null {
  const g = me?.grants.find((x) => ROLES_FOR[area].includes(x.role));
  if (!g) return null;
  return { role: area, studentId: g.studentId ?? "", schoolId: g.schoolId ?? "", instructorId: g.instructorId ?? "" };
}

export async function loadPortal(session: Session): Promise<DemoData> {
  const path =
    session.role === "student" ? "/me/portal" : session.role === "owner" ? `/schools/${session.schoolId}/portal` : session.role === "instructor" ? "/instructor/me/portal" : "/admin/portal";
  const d = await apiFetch<DemoData>(path);
  // Dates and limits computed in the browser (licence journey, intake cap) use the admin's rule library.
  if (d.licenceRules) Object.assign(LICENCE_RULES, d.licenceRules);
  return { ...EMPTY_DATA, ...d };
}

type Get = () => { data: DemoData; session: Session };
type Set = (p: { data?: DemoData; session?: Session }) => void;

/** The store's actions, against the API. Each mutation reloads the area's snapshot afterwards. */
export function apiActions(set: Set, get: Get) {
  const reload = async () => set({ data: await loadPortal(get().session) });
  const school = () => get().session.schoolId;

  return {
    async bookLesson(a: { enrolmentId: string; start: string; minutes?: number; instructorId: string; vehicleId?: string; pickup?: string }): Promise<CalEvent> {
      const ev =
        get().session.role === "owner"
          ? await apiFetch<CalEvent>(`/schools/${school()}/lessons`, { method: "POST", body: JSON.stringify({ enrolmentId: a.enrolmentId, start: a.start, instructorId: a.instructorId, vehicleId: a.vehicleId }) })
          : await apiFetch<CalEvent>("/me/lessons", { method: "POST", body: JSON.stringify({ enrolmentId: a.enrolmentId, start: a.start }) });
      await reload();
      return ev;
    },
    async rescheduleEvent(eventId: string, start: string): Promise<void> {
      await apiFetch(`/events/${eventId}/reschedule`, { method: "POST", body: JSON.stringify({ start }) });
      await reload();
    },
    async cancelEvent(eventId: string) {
      await apiFetch(`/events/${eventId}/cancel`, { method: "POST" });
      await reload();
    },
    async setAttendance(eventId: string, status: CalEvent["status"]) {
      await apiFetch(`/events/${eventId}/attendance`, { method: "POST", body: JSON.stringify({ status }) });
      await reload();
    },
    async rateSkills(_enrolmentId: string, skills: Skills, eventId?: string, note?: string) {
      if (!eventId) throw new ApiError(400, "invalid", "Ratings are saved with a lesson.");
      await apiFetch(`/instructor/me/lessons/${eventId}/complete`, { method: "POST", body: JSON.stringify({ skills, note }) });
      await reload();
    },
    async recordPayment(a: { enrolmentId: string; amount: number; method: PaymentMethod; label?: string }): Promise<string> {
      let ref: string;
      if (get().session.role === "owner") {
        ref = (await apiFetch<{ ref: string }>(`/schools/${school()}/enrolments/${a.enrolmentId}/payments`, { method: "POST", body: JSON.stringify(a) })).ref;
      } else {
        ref = await payOnline(a.enrolmentId, a.amount, a.method, a.label);
      }
      await reload();
      return ref;
    },
    /** Walk-in (school portal) or online (marketplace, after the phone was verified). */
    async enrol(a: {
      student: Omit<Student, "id"> & { id?: string };
      schoolId: string;
      schoolSlug?: string;
      packageId: string;
      deposit: number;
      method: PaymentMethod;
      instructorPreference?: "female" | "any";
      consent?: boolean;
      start?: StartPoint;
      prior?: PriorLicence;
    }): Promise<{ enrolmentId: string; studentId: string; ref?: string }> {
      const s = a.student;
      // Stage-wise registration: only the dates that starting point asks for.
      // Heavy vehicle courses: the light licence held (the API checks it).
      const priorLicence = a.prior?.category ? { priorCategory: a.prior.category, priorLicenceDate: a.prior.date || null } : {};
      const start = a.start && a.start.startStage !== "medical" ? { startStage: a.start.startStage, medicalDate: a.start.medicalDate || null, permitDate: a.start.startStage === "written" ? null : a.start.permitDate || null } : {};
      if (get().session.role === "owner") {
        const r = await apiFetch<{ enrolmentId: string; studentId: string }>(`/schools/${a.schoolId}/enrolments`, {
          method: "POST",
          body: JSON.stringify({ name: s.name, phone: s.phone, nic: s.nic || null, dob: s.dob || null, packageId: a.packageId, deposit: a.deposit, method: a.method, ...start, ...priorLicence }),
        });
        await reload();
        return r;
      }
      const r = await apiFetch<{ enrolmentId: string; studentId: string; payment?: { paymentId: string } }>("/me/enrolments", {
        method: "POST",
        body: JSON.stringify({
          schoolSlug: a.schoolSlug,
          packageId: a.packageId,
          name: s.name,
          nic: s.nic,
          dob: s.dob,
          language: s.language,
          instructorPreference: a.instructorPreference ?? "any",
          town: s.town,
          guardianName: s.guardian?.name,
          guardianPhone: s.guardian?.phone,
          consent: a.consent ?? true,
          ...start,
          ...priorLicence,
        }),
      });
      // The new enrolment gave this account a student profile: pick up the STUDENT grant first.
      await refresh();
      let ref: string | undefined;
      if (r.payment) ref = (await apiFetch<{ ref: string }>(`/me/payments/${r.payment.paymentId}/complete-local`, { method: "POST", body: JSON.stringify({ method: a.method }) })).ref;
      return { ...r, ref };
    },
    async setStage(enrolmentId: string, stage: Stage) {
      await apiFetch(`/schools/${school()}/enrolments/${enrolmentId}/stage`, { method: "POST", body: JSON.stringify({ to: stage }) });
      await reload();
    },
    async recordMedical(enrolmentId: string, on: string, eventId?: string) {
      if (eventId) await apiFetch(`/events/${eventId}/result`, { method: "POST", body: JSON.stringify({ passed: true }) });
      else await apiFetch(`/schools/${school()}/enrolments/${enrolmentId}/stage`, { method: "POST", body: JSON.stringify({ to: "written", on }) });
      await reload();
    },
    async recordExamResult(eventId: string, passed: boolean, fail?: FailDetails) {
      await apiFetch(`/events/${eventId}/result`, { method: "POST", body: JSON.stringify({ passed, ...(fail && !passed ? { faults: fail.faults, note: fail.note.trim() || null } : {}) }) });
      await reload();
    },
    async recordTestResult(enrolmentId: string, test: "written" | "trial", passed: boolean, on: string, fail?: FailDetails) {
      await apiFetch(`/schools/${school()}/enrolments/${enrolmentId}/result`, { method: "POST", body: JSON.stringify({ test, passed, on, ...(fail && !passed ? { faults: fail.faults, note: fail.note.trim() || null } : {}) }) });
      await reload();
    },
    async reapply(enrolmentId: string, test: "written" | "trial") {
      await apiFetch(`/schools/${school()}/enrolments/${enrolmentId}/reapply`, { method: "POST", body: JSON.stringify({ test }) });
      await reload();
    },
    async setSchoolStatus(schoolId: string, status: "active" | "pending" | "suspended") {
      // The admin pages "reject" an application by suspending it; the API records that as "rejected".
      const current = get().data.schools.find((s) => s.id === schoolId)?.status;
      const next = current === "pending" && status === "suspended" ? "rejected" : status;
      await apiFetch(`/admin/schools/${schoolId}/status`, { method: "POST", body: JSON.stringify({ status: next }) });
      await reload();
    },
    async toggleVehicleMaintenance(vehicleId: string, reason?: string) {
      const v = get().data.vehicles.find((x) => x.id === vehicleId);
      const status = v?.status === "active" ? "maintenance" : "active";
      await apiFetch(`/schools/${school()}/vehicles/${vehicleId}`, { method: "PATCH", body: JSON.stringify(status === "maintenance" ? { status, reason } : { status }) });
      await reload();
    },
    async saveExpense(input: ExpenseInput, expenseId?: string): Promise<Expense> {
      const path = expenseId ? `/schools/${school()}/expenses/${expenseId}` : `/schools/${school()}/expenses`;
      const e = await apiFetch<Expense>(path, { method: expenseId ? "PUT" : "POST", body: JSON.stringify({ ...cleanExpense(input), fee: input.interbank ? input.fee : undefined }) });
      await reload();
      return e;
    },
    async deleteExpense(expenseId: string) {
      await apiFetch(`/schools/${school()}/expenses/${expenseId}`, { method: "DELETE" });
      await reload();
    },
    async savePayee(input: PayeeInput, payeeId?: string): Promise<Payee> {
      const path = payeeId ? `/schools/${school()}/payees/${payeeId}` : `/schools/${school()}/payees`;
      const p = await apiFetch<Payee>(path, { method: payeeId ? "PUT" : "POST", body: JSON.stringify(input) });
      await reload();
      return p;
    },
    async recordSalaries(month: string, paidOn: string, method: ExpenseMethod, accountId?: string): Promise<SalaryRun> {
      const run = await apiFetch<SalaryRun>(`/schools/${school()}/salaries`, { method: "POST", body: JSON.stringify({ month, paidOn, method, accountId: accountId || null }) });
      await reload();
      return run;
    },
    async saveAccount(input: MoneyAccountInput, accountId?: string): Promise<MoneyAccount> {
      const path = accountId ? `/schools/${school()}/accounts/${accountId}` : `/schools/${school()}/accounts`;
      const a = await apiFetch<MoneyAccount>(path, { method: accountId ? "PUT" : "POST", body: JSON.stringify({ ...input, openingDate: input.openingDate || null }) });
      await reload();
      return a;
    },
    async recordTransfer(input: TransferInput): Promise<MoneyTransfer> {
      const t = await apiFetch<MoneyTransfer>(`/schools/${school()}/transfers`, { method: "POST", body: JSON.stringify({ ...input, fromAccountId: input.kind === "other" ? null : input.fromAccountId }) });
      await reload();
      return t;
    },
    async deleteTransfer(transferId: string) {
      await apiFetch(`/schools/${school()}/transfers/${transferId}`, { method: "DELETE" });
      await reload();
    },
    async undoSalaries(runId: string) {
      await apiFetch(`/schools/${school()}/salaries/${runId}`, { method: "DELETE" });
      await reload();
    },
    async saveVehicle(input: VehicleInput, vehicleId?: string): Promise<Vehicle> {
      const path = vehicleId ? `/schools/${school()}/vehicles/${vehicleId}` : `/schools/${school()}/vehicles`;
      const v = await apiFetch<Vehicle>(path, { method: vehicleId ? "PUT" : "POST", body: JSON.stringify(input) });
      await reload();
      return v;
    },
    async savePackage(input: PackageInput, packageId?: string): Promise<Package> {
      const path = packageId ? `/schools/${school()}/packages/${packageId}` : `/schools/${school()}/packages`;
      const p = await apiFetch<Package>(path, { method: packageId ? "PUT" : "POST", body: JSON.stringify(input) });
      await reload();
      return p;
    },
    async addLead(lead: { name: string; school: string; phone: string; town: string }) {
      await apiFetch("/public/leads", { method: "POST", auth: false, body: JSON.stringify(lead) });
    },
    refreshPortal: reload,
    resetDemo() {
      // Nothing to reset: the data lives in the API.
    },
  };
}

/** Pays online. Without PayHere credentials the API runs a local gateway that completes in-app. */
async function payOnline(enrolmentId: string, amount: number, method: PaymentMethod, label?: string): Promise<string> {
  const start = await apiFetch<{ paymentId: string; checkout: { mode: string } }>("/me/payments", { method: "POST", body: JSON.stringify({ enrolmentId, amount, label }) });
  if (start.checkout.mode !== "local") throw new ApiError(501, "gateway", "Online payments open PayHere in this environment.");
  return (await apiFetch<{ ref: string }>(`/me/payments/${start.paymentId}/complete-local`, { method: "POST", body: JSON.stringify({ method }) })).ref;
}

/**
 * Online enrolment in two steps, so a refusal (NIC on another number, intake full…) is shown before
 * the learner pays and a failed payment can be retried without enrolling twice. Call after the
 * learner verified their phone (which signed them in).
 */
export async function startOnlineEnrolment(body: {
  schoolSlug: string;
  packageId: string;
  name: string;
  nic: string;
  dob: string;
  language: string;
  instructorPreference: "female" | "any";
  town?: string;
  guardianName?: string;
  guardianPhone?: string;
  consent: boolean;
  start: StartPoint;
  prior?: PriorLicence;
}): Promise<{ enrolmentId: string; studentId: string; deposit?: number; paymentId?: string }> {
  const { start: s, prior: p, ...rest } = body;
  const start = s.startStage !== "medical" ? { startStage: s.startStage, medicalDate: s.medicalDate || null, permitDate: s.startStage === "written" ? null : s.permitDate || null } : {};
  const prior = p?.category ? { priorCategory: p.category, priorLicenceDate: p.date || null } : {};
  const r = await apiFetch<{ enrolmentId: string; studentId: string; deposit?: number; payment?: { paymentId: string; amount?: number } }>("/me/enrolments", {
    method: "POST",
    body: JSON.stringify({ ...rest, ...start, ...prior }),
  });
  // The new enrolment gave this account a student profile: pick up the STUDENT grant.
  await refresh();
  return { enrolmentId: r.enrolmentId, studentId: r.studentId, deposit: r.deposit ?? r.payment?.amount, paymentId: r.payment?.paymentId };
}

/** Pays the deposit started by startOnlineEnrolment (local checkout in this environment). */
export async function completeDeposit(paymentId: string, method: PaymentMethod): Promise<string> {
  return (await apiFetch<{ ref: string }>(`/me/payments/${paymentId}/complete-local`, { method: "POST", body: JSON.stringify({ method }) })).ref;
}
