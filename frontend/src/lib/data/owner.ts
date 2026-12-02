"use client";
/** api mode: school owner tools (settings, packages, leave, reminders). Each change reloads the portal data. */
import { useDemo } from "@/lib/store";
import type { AppointmentInput, BranchInput, CalEvent, Enrolment, Instructor, InstructorInput, LeaveRequest, Payment, StaffMember, Student } from "@/lib/types";
import { apiFetch } from "./api";
import { USE_API } from "./config";

const school = () => useDemo.getState().session.schoolId;
const reload = () => useDemo.getState().refreshPortal();

/**
 * The offline demo (mock mode) keeps only the original sample data, so school set-up changes are
 * refused with a clear message instead of pretending to save.
 */
export function needsApi() {
  if (!USE_API) throw new Error("This works with the live system. Run the API and start the app with pnpm dev:api.");
}

export async function saveBookingRules(rules: { cancelCutoffHours: number; depositPercent: number; bookingBalanceLimit?: number }) {
  await apiFetch(`/schools/${school()}/settings`, { method: "PUT", body: JSON.stringify(rules) });
  await reload();
}

export async function saveTagline(tagline: string) {
  await saveProfile({ tagline });
}

/** Settings "Public profile": any of these; omitted fields stay as they are. */
export async function saveProfile(profile: { tagline?: string; about?: string; phone?: string; languages?: string[]; photos?: string[]; yearsActive?: number }) {
  needsApi();
  await apiFetch(`/schools/${school()}/profile`, { method: "PATCH", body: JSON.stringify(profile) });
  await reload();
}

export async function saveBranch(input: BranchInput, branchId?: string) {
  needsApi();
  await apiFetch(branchId ? `/schools/${school()}/branches/${branchId}` : `/schools/${school()}/branches`, { method: branchId ? "PUT" : "POST", body: JSON.stringify(input) });
  await reload();
}

export async function addStaff(input: { name: string; phone: string; role: StaffMember["role"] }) {
  needsApi();
  await apiFetch(`/schools/${school()}/staff`, { method: "POST", body: JSON.stringify(input) });
  await reload();
}

export async function updateStaff(staffId: string, input: { name: string; role: StaffMember["role"] }) {
  needsApi();
  await apiFetch(`/schools/${school()}/staff/${staffId}`, { method: "PUT", body: JSON.stringify(input) });
  await reload();
}

export async function removeStaff(staffId: string) {
  needsApi();
  await apiFetch(`/schools/${school()}/staff/${staffId}`, { method: "DELETE" });
  await reload();
}

export async function saveInstructor(input: InstructorInput, instructorId?: string): Promise<Instructor> {
  needsApi();
  const r = await apiFetch<Instructor>(instructorId ? `/schools/${school()}/instructors/${instructorId}` : `/schools/${school()}/instructors`, {
    method: instructorId ? "PUT" : "POST",
    body: JSON.stringify({ ...input, phone: input.phone.trim() || null }),
  });
  await reload();
  return r;
}

export async function removeInstructor(instructorId: string) {
  needsApi();
  await apiFetch(`/schools/${school()}/instructors/${instructorId}`, { method: "DELETE" });
  await reload();
}

export async function retireVehicle(vehicleId: string) {
  needsApi();
  await apiFetch(`/schools/${school()}/vehicles/${vehicleId}`, { method: "DELETE" });
  await reload();
}

export async function changeInstructor(enrolmentId: string, instructorId: string): Promise<Enrolment> {
  needsApi();
  const r = await apiFetch<Enrolment>(`/schools/${school()}/enrolments/${enrolmentId}/instructor`, { method: "PUT", body: JSON.stringify({ instructorId }) });
  await reload();
  return r;
}

export async function changePackage(enrolmentId: string, packageId: string): Promise<Enrolment> {
  needsApi();
  const r = await apiFetch<Enrolment>(`/schools/${school()}/enrolments/${enrolmentId}/package`, { method: "PUT", body: JSON.stringify({ packageId }) });
  await reload();
  return r;
}

export async function cancelEnrolment(enrolmentId: string, reason: string) {
  needsApi();
  await apiFetch(`/schools/${school()}/enrolments/${enrolmentId}/cancel`, { method: "POST", body: JSON.stringify({ reason }) });
  await reload();
}

/** A DMT written test or trial result without a calendar entry (pass moves the stage on, fail counts the attempt). */
export async function recordResult(enrolmentId: string, test: "written" | "trial", passed: boolean) {
  needsApi();
  await apiFetch(`/schools/${school()}/enrolments/${enrolmentId}/result`, { method: "POST", body: JSON.stringify({ test, passed }) });
  await reload();
}

/** Owner or accountant. `reopen` (default): the student owes the amount again. */
export async function refundPayment(paymentId: string, reason: string, reopen = true): Promise<Payment> {
  needsApi();
  const r = await apiFetch<Payment>(`/schools/${school()}/payments/${paymentId}/refund`, { method: "POST", body: JSON.stringify({ reason, reopen }) });
  await reload();
  return r;
}

export async function createAppointment(input: AppointmentInput): Promise<CalEvent> {
  needsApi();
  const r = await apiFetch<CalEvent>(`/schools/${school()}/appointments`, { method: "POST", body: JSON.stringify(input) });
  await reload();
  return r;
}

/** Office: record a written test or trial result on its calendar entry. */
export async function recordEventResult(eventId: string, passed: boolean) {
  needsApi();
  await apiFetch(`/events/${eventId}/result`, { method: "POST", body: JSON.stringify({ passed }) });
  await reload();
}

export interface StudentDetails {
  name?: string;
  nic?: string;
  dob?: string;
  phone?: string;
  language?: Student["language"];
  gender?: string;
  town?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianRelation?: string;
  removeGuardian?: boolean;
}

export async function updateStudent(studentId: string, details: StudentDetails) {
  needsApi();
  await apiFetch(`/schools/${school()}/students/${studentId}`, { method: "PUT", body: JSON.stringify(details) });
  await reload();
}

export async function setPackageVisible(packageId: string, visible: boolean) {
  await apiFetch(`/schools/${school()}/packages/${packageId}`, { method: "PATCH", body: JSON.stringify({ visible }) });
  await reload();
}

export async function decideLeave(leaveId: string, approve: boolean): Promise<LeaveRequest> {
  const r = await apiFetch<LeaveRequest>(`/schools/${school()}/leave/${leaveId}/decision`, { method: "POST", body: JSON.stringify({ approve }) });
  await reload();
  return r;
}

export async function sendReminder(enrolmentId: string) {
  return apiFetch<{ sent: number; phone: string }>(`/schools/${school()}/enrolments/${enrolmentId}/reminder`, { method: "POST" });
}

export async function remindOverdue() {
  return apiFetch<{ sent: number }>(`/schools/${school()}/payments/reminders`, { method: "POST" });
}
