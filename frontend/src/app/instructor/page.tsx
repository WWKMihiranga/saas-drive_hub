"use client";
import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, CalendarCheck, MapPin, WifiOff } from "lucide-react";
import { useDemo } from "@/lib/store";
import { EmptyState, EventIcon, eventStyle, PageHeader } from "@/components/domain/portal";
import { PersonAvatar } from "@/components/ui/Brand";
import { sameDay } from "@/lib/dates";
import { SKILL_LABEL, cn, fmtTime, greeting } from "@/lib/format";

export default function InstructorToday() {
  const data = useDemo((s) => s.data);
  const insId = useDemo((s) => s.session.instructorId);
  const me = data.instructors.find((i) => i.id === insId)!;
  const now = new Date();
  const today = useMemo(
    () => data.events.filter((e) => e.instructorId === insId && sameDay(e.start, now) && e.status !== "cancelled").sort((a, b) => a.start.localeCompare(b.start)),
    [data.events, insId], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const nextIdx = today.findIndex((e) => new Date(e.end) > now && e.status === "scheduled");
  const done = today.filter((e) => e.status === "completed").length;

  return (
    <>
      <PageHeader eyebrow={now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} title={`${greeting()}, ${me.name.split(" ")[0]}`} sub={`${today.length} on your run sheet, ${done} done`} />
      <p className="mb-4 flex items-center gap-2 rounded-2xl bg-base-100 px-4 py-3 text-sm text-muted shadow-card">
        <WifiOff className="size-4 shrink-0" aria-hidden /> Works without signal in the car. Ratings sync when you're back online.
      </p>
      {today.length === 0 && (
        <EmptyState
          icon={CalendarCheck}
          title="No lessons today"
          action={
            <Link href="/instructor/week/" className="btn h-11 rounded-xl border-base-300 bg-base-100 px-5">
              See your week
            </Link>
          }
        >
          Lessons the school or your students book with you show here on the day, in order, with pickup points.
        </EmptyState>
      )}
      <ol className="relative space-y-3">
        {today.map((ev, i) => {
          const st = data.students.find((s) => s.id === ev.studentId);
          const veh = data.vehicles.find((v) => v.id === ev.vehicleId);
          const isNext = i === nextIdx;
          const isDone = ev.status !== "scheduled";
          return (
            <li key={ev.id} className={cn("card-surface relative overflow-hidden", isNext && "shadow-card ring-2 ring-primary", isDone && "opacity-60")}>
              {isNext && <span className="absolute right-4 top-4 rounded-[4px] bg-primary px-2 py-0.5 text-[0.65rem] font-extrabold uppercase tracking-wider text-[#161a2b]">Next</span>}
              <div className="flex gap-4 p-4 sm:p-5">
                <div className="w-16 shrink-0 text-center">
                  <p className="font-heading text-xl font-extrabold leading-none tnum">{fmtTime(ev.start).replace(/ ?[ap]m/, "")}</p>
                  <p className="text-xs uppercase text-muted">{fmtTime(ev.start).slice(-2)}</p>
                  <span className="ev-tint mx-auto mt-2 flex size-9 items-center justify-center rounded-xl border-l-0" style={eventStyle(ev.type)}>
                    <EventIcon ev={ev} className="ev-icon size-4" />
                  </span>
                </div>
                <div className={cn("min-w-0 flex-1", isNext && "pr-12")}>
                  {st ? (
                    <div className="flex items-center gap-2">
                      <PersonAvatar name={st.name} size="sm" />
                      <p className="truncate font-semibold">{st.name}</p>
                    </div>
                  ) : (
                    <p className="font-semibold">{ev.title}</p>
                  )}
                  {ev.pickup && (
                    <p className="mt-2 flex items-center gap-1.5 text-sm">
                      <MapPin className="size-4 text-accent" aria-hidden /> {ev.pickup}
                    </p>
                  )}
                  {veh && (
                    <p className="mt-1 text-sm text-muted">
                      {veh.model}, <span className="font-mono">{veh.reg}</span>
                    </p>
                  )}
                  {ev.focus && ev.focus.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {ev.focus.map((f) => (
                        <span key={f} className="rounded-full bg-base-200 dark:bg-base-300 px-2.5 py-1 text-xs">
                          {SKILL_LABEL[f]}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {ev.type === "lesson" && (
                <Link href={`/instructor/lesson/?id=${ev.id}`} className={cn("flex items-center justify-between border-t border-base-300 px-5 py-3 text-sm font-semibold", isNext ? "bg-primary text-[#161a2b]" : "hover:bg-base-200")}>
                  {isDone ? "View lesson" : isNext ? "Start lesson" : "Open lesson"}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
