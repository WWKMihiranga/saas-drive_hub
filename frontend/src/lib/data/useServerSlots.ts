"use client";
import { useEffect, useState } from "react";
import type { SlotProblem } from "@/lib/rules";
import { apiFetch } from "./api";

export interface ServerSlot {
  h: number;
  start: string;
  end: string;
  ok: boolean;
  problems: SlotProblem[];
}

/**
 * api mode: the day's bookable times, checked by the server against every booking at the school
 * (the student's own snapshot can't see other students' lessons). `enrolmentId` undefined = off.
 */
export function useServerSlots(enrolmentId: string | undefined, day: string, version: number): ServerSlot[] {
  const [slots, setSlots] = useState<{ key: string; list: ServerSlot[] }>({ key: "", list: [] });
  const key = `${enrolmentId}:${day}:${version}`;
  useEffect(() => {
    if (!enrolmentId) return;
    let cancelled = false;
    apiFetch<{ start: string; end: string; ok: boolean; problems: SlotProblem[] }[]>(`/me/enrolments/${enrolmentId}/slots`, { query: { date: day } })
      .then((list) => {
        if (cancelled) return;
        setSlots({
          key,
          list: list.map((s) => {
            const d = new Date(s.start);
            return { ...s, h: d.getHours() + d.getMinutes() / 60 };
          }),
        });
      })
      .catch(() => !cancelled && setSlots({ key, list: [] }));
    return () => {
      cancelled = true;
    };
  }, [enrolmentId, day, key]);
  return slots.key === key ? slots.list : [];
}
