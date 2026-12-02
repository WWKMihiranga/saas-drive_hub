"use client";
/** api mode: platform admin tools (plans, licence rule library). Each change reloads the admin data. */
import { useDemo } from "@/lib/store";
import type { Lead, LeadStatus, LicenceRuleKey, PlanRow } from "@/lib/types";
import { apiFetch } from "./api";
import { needsApi } from "./owner";

/** Each licence rule's label and unit (Licence rules page, a school's own rules). */
export const RULE_LABELS: Record<LicenceRuleKey, [string, string]> = {
  medicalValidMonths: ["Medical certificate valid for", "months"],
  permitValidMonths: ["Learner's permit valid for", "months"],
  minWaitAfterPermitMonths: ["Wait after permit before trial", "months"],
  minAgeTrial: ["Minimum age for practical trial", "years"],
  minAgeWritten: ["Minimum age for written test", "years"],
  writtenRetakeFee: ["Written test retake fee", "LKR"],
  maxWrittenAttempts: ["Written test attempts allowed", "attempts"],
  noviceMonthlyCap: ["New learners per school per month", "learners"],
  minAgeHeavy: ["Minimum age for a heavy vehicle licence", "years"],
  heavyPriorLicenceYears: ["Light licence held before a heavy vehicle course", "years"],
  writtenRetakeWaitDays: ["Wait before re-sitting a failed written test", "days"],
  trialRetakeWaitDays: ["Wait before a re-trial after a failed trial", "days"],
  maxTrialAttempts: ["Trial attempts allowed", "attempts"],
  trialRetakeFee: ["Trial re-sit fee", "LKR"],
};

const reload = () => useDemo.getState().refreshPortal();

export async function savePlans(plans: PlanRow[]) {
  await apiFetch<PlanRow[]>("/admin/plans", { method: "PUT", body: JSON.stringify(plans) });
  await reload();
}

export async function saveLicenceRules(rules: Partial<Record<LicenceRuleKey, number>>) {
  await apiFetch("/admin/licence-rules", { method: "PUT", body: JSON.stringify(rules) });
  await reload();
}

export async function followUpLead(leadId: string, status: LeadStatus, note: string): Promise<Lead> {
  needsApi();
  const r = await apiFetch<Lead>(`/admin/leads/${leadId}`, { method: "PATCH", body: JSON.stringify({ status, note }) });
  await reload();
  return r;
}

/** One school's exceptions to the rule library: each rule's default and the school's own value (if any). */
export interface SchoolRule {
  key: LicenceRuleKey;
  platformDefault: number;
  override?: number;
}

export async function loadSchoolRules(schoolId: string) {
  needsApi();
  return apiFetch<SchoolRule[]>(`/admin/schools/${schoolId}/licence-rules`);
}

/** A number sets the school's own value; null puts it back on the platform default. */
export async function saveSchoolRules(schoolId: string, values: Partial<Record<LicenceRuleKey, number | null>>) {
  needsApi();
  return apiFetch<SchoolRule[]>(`/admin/schools/${schoolId}/licence-rules`, { method: "PUT", body: JSON.stringify(values) });
}

export interface AdminAccount {
  id: string;
  name: string;
  email: string;
  lastLoginAt?: string;
  you: boolean;
}

export async function loadAdmins() {
  needsApi();
  return apiFetch<AdminAccount[]>("/admin/admins");
}

export async function addAdmin(input: { name: string; email: string; password: string }) {
  needsApi();
  return apiFetch<AdminAccount>("/admin/admins", { method: "POST", body: JSON.stringify(input) });
}

export async function removeAdmin(userId: string) {
  needsApi();
  await apiFetch(`/admin/admins/${userId}`, { method: "DELETE" });
}

export async function changePassword(current: string, next: string) {
  needsApi();
  await apiFetch("/auth/password/change", { method: "POST", body: JSON.stringify({ current, next }) });
}
