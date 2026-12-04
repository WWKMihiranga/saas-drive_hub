"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, LayoutList, CalendarRange } from "lucide-react";
import type { CalEvent } from "@/lib/types";
import { addDays, isoDay, sameDay, startOfWeek } from "@/lib/dates";
import { EVENT_LABEL, cn, fmtTime } from "@/lib/format";
import { EVENT_ICON, EmptyState, EventIcon, EventRow, eventStyle } from "./portal";

/** The usual day: 6 am to 8 pm. */
const START_H = 6;
const END_H = 20;
const HOUR_PX = 56;

/** Hours the week grid shows: the usual day, widened so no event sits above or below the grid. */
function hoursFor(events: CalEvent[]): { from: number; to: number } {
  let from = START_H, to = END_H;
  for (const ev of events) {
    const s = new Date(ev.start), e = new Date(ev.end);
    from = Math.min(from, s.getHours());
    // An event running past midnight is drawn to the end of its day.
    to = Math.max(to, sameDay(s, e) ? Math.ceil(e.getHours() + e.getMinutes() / 60) : 24);
  }
  return { from, to };
}

/**
 * Own week + agenda calendar (lighter than a calendar library and matched to
 * the design). Phones get the agenda by default, larger screens the week grid.
 */
export function CalendarView({
  events,
  onSelect,
  subtitle,
  extra,
  initialDate,
}: {
  events: CalEvent[];
  onSelect?: (ev: CalEvent) => void;
  subtitle?: (ev: CalEvent) => string | undefined;
  extra?: React.ReactNode;
  /** Week (and phone day) to open on, e.g. a filtered student's next booking. Give a new `key` to jump again. */
  initialDate?: string;
}) {
  const [week, setWeek] = useState(() => startOfWeek(initialDate ? new Date(initialDate) : new Date()));
  const [mode, setMode] = useState<"week" | "list">("week");
  const [day, setDay] = useState(() => isoDay(initialDate ? new Date(initialDate) : new Date()));
  const [isSmall, setIsSmall] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const on = () => setIsSmall(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const view = isSmall ? "list" : mode;

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const inWeek = useMemo(() => events.filter((e) => new Date(e.start) >= week && new Date(e.start) < addDays(week, 7)), [events, week]);
  const hours = useMemo(() => hoursFor(inWeek), [inWeek]);
  const label = `${days[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${days[6].toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
  const year = days[6].getFullYear();

  return (
    <div className="card-surface overflow-hidden">
      {/* Toolbar: week navigation (left) and view switch (right); filters as an even grid underneath */}
      <div className="border-b border-base-300 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <div className="flex items-center gap-1">
            <button className="btn btn-text btn-circle btn-sm size-9" onClick={() => setWeek((w) => addDays(w, -7))} aria-label="Previous week">
              <ChevronLeft className="size-5" />
            </button>
            <button className="btn btn-text btn-circle btn-sm size-9" onClick={() => setWeek((w) => addDays(w, 7))} aria-label="Next week">
              <ChevronRight className="size-5" />
            </button>
          </div>
          <p className="font-heading font-bold" aria-live="polite">
            {label}
            {/* phones: no year, so "Today" stays on the same row */}
            <span className="hidden sm:inline"> {year}</span>
          </p>
          <button
            className="btn btn-sm h-9 rounded-full border-base-300 bg-base-100"
            onClick={() => {
              setWeek(startOfWeek(new Date()));
              setDay(isoDay(new Date()));
            }}
          >
            Today
          </button>
          <div className="ml-auto hidden rounded-full bg-base-200 p-1 md:flex" role="radiogroup" aria-label="Calendar view">
            {(
              [
                ["week", CalendarRange, "Week"],
                ["list", LayoutList, "List"],
              ] as const
            ).map(([m, I, l]) => (
              <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={cn("flex h-8 items-center gap-1.5 rounded-full px-3 text-sm", mode === m && "bg-base-100 font-semibold shadow-card")}>
                <I className="size-4" aria-hidden /> {l}
              </button>
            ))}
          </div>
        </div>
        {extra && <div className="mt-3">{extra}</div>}
      </div>

      {view === "week" ? (
        <div className="relative overflow-x-auto">
          {/* An empty week still shows the grid, with a note on top so it doesn't read as broken. */}
          {inWeek.length === 0 && (
            <div className="pointer-events-none absolute inset-x-0 top-28 z-20 flex justify-center px-4">
              <EmptyState icon={CalendarRange} title="Nothing booked this week" className="w-full max-w-sm py-7 shadow-card">
                Use the arrows to look at other weeks. Bookings show here as soon as they&apos;re made.
              </EmptyState>
            </div>
          )}
          <div className="grid min-w-[760px] grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
            <div />
            {days.map((d) => (
              <div key={d.toISOString()} className={cn("border-b border-l border-base-300 px-2 py-2 text-center", sameDay(d, new Date()) && "bg-primary/10")}>
                <p className="text-xs uppercase tracking-wide text-muted">{d.toLocaleDateString("en-GB", { weekday: "short" })}</p>
                <p className={cn("mx-auto mt-0.5 flex size-8 items-center justify-center rounded-full font-heading text-base font-bold", sameDay(d, new Date()) && "bg-primary text-[#161a2b]")}>{d.getDate()}</p>
              </div>
            ))}
            {/* hours column */}
            <div className="relative" style={{ height: (hours.to - hours.from) * HOUR_PX }}>
              {Array.from({ length: hours.to - hours.from }, (_, i) => (
                <span key={i} className="absolute right-2 -translate-y-1/2 text-[0.68rem] text-muted tnum" style={{ top: i * HOUR_PX }}>
                  {i === 0 ? "" : new Date(2026, 0, 1, hours.from + i).toLocaleTimeString("en-US", { hour: "numeric" }).toLowerCase()}
                </span>
              ))}
            </div>
            {days.map((d) => (
              <DayColumn key={d.toISOString()} day={d} events={inWeek.filter((e) => sameDay(e.start, d))} hours={hours} onSelect={onSelect} />
            ))}
          </div>
        </div>
      ) : (
        <div>
          {/* Day strip (phones) */}
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-base-300 p-3">
            {days.map((d) => {
              const k = isoDay(d);
              const count = inWeek.filter((e) => sameDay(e.start, d)).length;
              return (
                <button key={k} onClick={() => setDay(k)} aria-pressed={day === k} className={cn("flex min-w-[3.25rem] flex-1 flex-col items-center rounded-2xl py-2", day === k ? "bg-[#161a2b] text-white dark:bg-primary dark:text-[#0e111b]" : "hover:bg-base-200")}>
                  <span className="text-[0.68rem] uppercase opacity-70">{d.toLocaleDateString("en-GB", { weekday: "short" })}</span>
                  <span className="font-heading text-lg font-bold">{d.getDate()}</span>
                  <span className={cn("mt-0.5 size-1.5 rounded-full", count ? (day === k ? "bg-primary dark:bg-[#0e111b]" : "bg-accent") : "bg-transparent")} aria-hidden />
                </button>
              );
            })}
          </div>
          <div className="space-y-2 p-3 sm:p-4">
            {(isSmall ? inWeek.filter((e) => isoDay(e.start) === day) : inWeek).length === 0 && <p className="py-10 text-center text-sm text-muted">Nothing booked {isSmall ? "this day" : "this week"}.</p>}
            {(isSmall ? inWeek.filter((e) => isoDay(e.start) === day) : inWeek).map((ev) => (
              <EventRow key={ev.id} ev={ev} sub={subtitle?.(ev)} onClick={onSelect ? () => onSelect(ev) : undefined} showDay={!isSmall} />
            ))}
          </div>
        </div>
      )}
      <Legend />
    </div>
  );
}

function DayColumn({ day, events, hours, onSelect }: { day: Date; events: CalEvent[]; hours: { from: number; to: number }; onSelect?: (ev: CalEvent) => void }) {
  // lane layout per cluster of overlapping events, so lone events keep full width
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start));
  const laneOf = new Map<string, number>();
  const widthOf = new Map<string, number>();
  let cluster: CalEvent[] = [];
  let clusterEnd = 0;
  const flush = () => {
    const lanes: number[] = [];
    for (const ev of cluster) {
      const s0 = new Date(ev.start).getTime();
      let i = lanes.findIndex((end) => end <= s0);
      if (i === -1) i = lanes.push(0) - 1;
      lanes[i] = new Date(ev.end).getTime();
      laneOf.set(ev.id, i);
    }
    for (const ev of cluster) widthOf.set(ev.id, lanes.length);
    cluster = [];
  };
  for (const ev of sorted) {
    const st = new Date(ev.start).getTime();
    if (cluster.length && st >= clusterEnd) flush();
    cluster.push(ev);
    clusterEnd = Math.max(clusterEnd, new Date(ev.end).getTime());
  }
  flush();
  const now = new Date();
  const nowTop = (now.getHours() + now.getMinutes() / 60 - hours.from) * HOUR_PX;
  const height = (hours.to - hours.from) * HOUR_PX;
  return (
    <div className={cn("relative border-l border-base-300", sameDay(day, now) && "bg-primary/[0.04]")} style={{ height }}>
      {Array.from({ length: hours.to - hours.from }, (_, i) => (
        <span key={i} className="absolute inset-x-0 border-t border-base-300/70" style={{ top: i * HOUR_PX }} aria-hidden />
      ))}
      {sameDay(day, now) && nowTop > 0 && nowTop < height && (
        <span className="absolute inset-x-0 z-10 h-0.5 bg-accent" style={{ top: nowTop }} aria-hidden>
          <span className="absolute -left-1 -top-1 size-2.5 rounded-full bg-accent" />
        </span>
      )}
      {sorted.map((ev) => {
        const s = new Date(ev.start), e = new Date(ev.end);
        const top = (s.getHours() + s.getMinutes() / 60 - hours.from) * HOUR_PX;
        // Never past the bottom of the grid (an event running past midnight stops at the end of the day).
        const h = Math.max(26, Math.min(((e.getTime() - s.getTime()) / 3_600_000) * HOUR_PX - 3, height - top - 2));
        const lane = laneOf.get(ev.id)!;
        const n = widthOf.get(ev.id) ?? 1;
        return (
          <button
            key={ev.id}
            onClick={() => onSelect?.(ev)}
            style={{ ...eventStyle(ev.type), top, height: h, left: `calc(${(lane / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)` }}
            className={cn("ev-tint absolute overflow-hidden rounded-lg border-l-[3px] px-1.5 py-1 text-left transition-[filter] hover:brightness-95", ev.status === "completed" && "opacity-60", ev.status === "no_show" && "opacity-50 line-through")}
            title={`${EVENT_LABEL[ev.type]}: ${ev.title}`}
          >
            <span className="flex items-center gap-1 text-[0.7rem] font-semibold leading-tight">
              <EventIcon ev={ev} className="ev-icon size-3 shrink-0" />
              <span className="truncate">{fmtTime(ev.start).replace(" am", "").replace(" pm", "")}</span>
            </span>
            {h > 40 && <span className="block truncate text-[0.68rem] leading-tight text-muted">{ev.title}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Legend() {
  const types = ["lesson", "theory", "written", "trial", "medical", "simulator"] as const;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-base-300 px-4 py-3">
      {types.map((t) => {
        const I = EVENT_ICON[t];
        return (
          <span key={t} className="ev-legend inline-flex items-center gap-1.5 text-xs text-muted" style={eventStyle(t)}>
            <I className="ev-icon size-3.5" aria-hidden /> {EVENT_LABEL[t]}
          </span>
        );
      })}
    </div>
  );
}
