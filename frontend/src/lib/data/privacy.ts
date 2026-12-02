"use client";
/** api mode: the student's profile page privacy controls. */
import { useDemo } from "@/lib/store";
import { apiDownload, apiFetch } from "./api";

const reload = () => useDemo.getState().refreshPortal();

export async function setSharing(schoolId: string, share: boolean) {
  await apiFetch(`/me/consents/${schoolId}`, { method: "PUT", body: JSON.stringify({ share }) });
  await reload();
}

export async function setSmsReminders(sms: boolean) {
  await apiFetch("/me/notification-prefs", { method: "PUT", body: JSON.stringify({ sms }) });
  await reload();
}

/** Saves the JSON export through the browser's normal download. */
export async function downloadMyData() {
  const { blob, filename } = await apiDownload("/me/data-export");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function requestDeletion(): Promise<{ dueAt: string }> {
  const r = await apiFetch<{ dueAt: string }>("/me/data-requests", { method: "POST", body: JSON.stringify({ type: "delete" }) });
  await reload();
  return r;
}
