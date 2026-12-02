"use client";
/**
 * The bell's list and unread count. api mode: the notices drivehub-api created (reminder jobs,
 * bookings), newest first. Demo mode: worked out from the demo data (see notices.ts).
 */
import { useMemo, useSyncExternalStore } from "react";
import { useDemo } from "./store";
import { USE_API } from "./data/config";
import { apiFetch } from "./data/api";
import { demoNotices, type NoticeArea } from "./notices";

const SEEN_KEY = (area: NoticeArea) => `dh-notices-seen-${area}`;

/** Demo mode's "read" list lives in localStorage; components re-read it when it changes. */
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
const readSeen = (area: NoticeArea) => {
  try {
    return localStorage.getItem(SEEN_KEY(area)) ?? "";
  } catch {
    return "";
  }
};
function seenIds(raw: string): string[] {
  try {
    const v = JSON.parse(raw || "{}") as { day?: string; ids?: string[] };
    // Demo reminders are worked out per day: yesterday's "read" doesn't hide today's.
    return v.day === new Date().toDateString() && v.ids ? v.ids : [];
  } catch {
    return [];
  }
}

/**
 * The bell's list and unread count. `markRead` marks everything read (api: on the server; demo:
 * remembered in this browser until tomorrow's new reminders).
 */
export function useNotices(area: NoticeArea) {
  const data = useDemo((s) => s.data);
  const session = useDemo((s) => s.session);
  const seenRaw = useSyncExternalStore(subscribe, () => readSeen(area), () => "");
  const seen = useMemo(() => seenIds(seenRaw), [seenRaw]);

  const items = useMemo(() => {
    if (USE_API) return [...data.notices].sort((a, b) => b.date.localeCompare(a.date));
    return demoNotices(data, area, session).map((n) => ({ ...n, read: seen.includes(n.id) }));
  }, [data, area, session, seen]);

  const markRead = async () => {
    if (!items.some((n) => !n.read)) return;
    if (!USE_API) {
      try {
        localStorage.setItem(SEEN_KEY(area), JSON.stringify({ day: new Date().toDateString(), ids: items.map((n) => n.id) }));
      } catch {}
      listeners.forEach((fn) => fn());
      return;
    }
    const path = area === "student" ? "/me/notices/read" : `/schools/${session.schoolId}/notices/read`;
    try {
      await apiFetch(path, { method: "POST" });
      useDemo.setState((s) => ({ data: { ...s.data, notices: s.data.notices.map((n) => ({ ...n, read: true })) } }));
    } catch {
      // Not critical: they stay unread and are marked next time.
    }
  };

  return { items, unread: items.filter((n) => !n.read).length, markRead };
}
