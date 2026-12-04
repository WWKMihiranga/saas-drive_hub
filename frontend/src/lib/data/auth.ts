"use client";
/**
 * Signed-in user for "api" mode. The access token lives only in memory (never localStorage);
 * the refresh token is an HttpOnly cookie on the API, so a reload signs back in via /auth/refresh.
 */
import { create } from "zustand";
import type { Role } from "@/lib/types";
import { ApiError, apiFetch, setTokenSource } from "./api";

export type ApiRole = "STUDENT" | "GUARDIAN" | "SCHOOL_OWNER" | "FRONT_DESK" | "ACCOUNTANT" | "INSTRUCTOR" | "PLATFORM_ADMIN";
export interface Grant {
  role: ApiRole;
  schoolId?: string;
  studentId?: string;
  instructorId?: string;
}
export interface Me {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  locale: string;
  grants: Grant[];
}
interface SessionResponse {
  accessToken: string;
  expiresIn: number;
  user: Me;
}
export interface DemoAccount {
  role: Exclude<Role, "visitor">;
  name: string;
  phone?: string;
  email?: string;
  password?: string;
}

/** Which portal area each API role opens (the demo's four roles). */
export const AREA_OF: Record<ApiRole, Exclude<Role, "visitor"> | null> = {
  STUDENT: "student",
  GUARDIAN: "student",
  SCHOOL_OWNER: "owner",
  FRONT_DESK: "owner",
  ACCOUNTANT: "owner",
  INSTRUCTOR: "instructor",
  PLATFORM_ADMIN: "admin",
};

/** What a portal is called for this person: the school office says which job they do there. */
const OFFICE_LABEL: Partial<Record<ApiRole, string>> = { SCHOOL_OWNER: "School owner", FRONT_DESK: "Front desk", ACCOUNTANT: "Accountant" };
export function areaLabel(area: Exclude<Role, "visitor">, me: Me | null): string | undefined {
  if (area === "owner") {
    const g = me?.grants.find((x) => OFFICE_LABEL[x.role]);
    return g && OFFICE_LABEL[g.role];
  }
  if (area === "student" && isGuardianOnly(me)) return "Parent or guardian";
  return undefined;
}

export const areasOf = (me: Me | null) => [...new Set((me?.grants ?? []).map((g) => AREA_OF[g.role]).filter(Boolean))] as Exclude<Role, "visitor">[];

interface AuthState {
  token: string | null;
  me: Me | null;
  /** "unknown" until the first refresh attempt finishes. */
  status: "unknown" | "signedIn" | "signedOut";
}

export const useAuth = create<AuthState>()(() => ({ token: null, me: null, status: "unknown" }));

let refreshing: Promise<boolean> | null = null;

/** New access token from the refresh cookie. Concurrent callers share one request. */
export function refresh(): Promise<boolean> {
  refreshing ??= apiFetch<SessionResponse>("/auth/refresh", { method: "POST", auth: false })
    .then((s) => (signedIn(s), true))
    .catch(() => (useAuth.setState({ token: null, me: null, status: "signedOut" }), false))
    .finally(() => (refreshing = null));
  return refreshing;
}

setTokenSource({ token: () => useAuth.getState().token, refresh });

/** Called once on load: restores the session if the refresh cookie is still valid. */
export function bootstrapAuth() {
  if (useAuth.getState().status === "unknown") void refresh();
}

export async function requestCode(phone: string, purpose: "login" | "enrol" = "login") {
  return apiFetch<{ phone: string; expiresInSeconds: number }>("/auth/otp/request", { method: "POST", auth: false, body: JSON.stringify({ phone, purpose }) });
}

export async function verifyCode(phone: string, code: string) {
  return signedIn(await apiFetch<SessionResponse>("/auth/otp/verify", { method: "POST", auth: false, body: JSON.stringify({ phone, code }) }));
}

export async function passwordSignIn(email: string, password: string) {
  return signedIn(await apiFetch<SessionResponse>("/auth/password", { method: "POST", auth: false, body: JSON.stringify({ email, password }) }));
}

export async function signOut() {
  try {
    await apiFetch("/auth/logout", { method: "POST", auth: false });
  } finally {
    useAuth.setState({ token: null, me: null, status: "signedOut" });
  }
}

/** Local demo accounts (only when the API runs with drivehub.auth.demo-accounts=true). */
export async function demoAccounts(): Promise<DemoAccount[]> {
  try {
    return await apiFetch<DemoAccount[]>("/auth/demo-accounts", { auth: false });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return [];
    throw e;
  }
}

function signedIn(s: SessionResponse): Me {
  useAuth.setState({ token: s.accessToken, me: s.user, status: "signedIn" });
  return s.user;
}

/** A guardian (parent) without a student profile of their own: the student app is read-only for them. */
export const isGuardianOnly = (me: Me | null) =>
  !!me?.grants.some((g) => g.role === "GUARDIAN") && !me.grants.some((g) => g.role === "STUDENT");
