"use client";
import { packageTitle } from "@/lib/licence";
import { GuardianGate } from "@/components/domain/GuardianGate";
import { useMemo, useState } from "react";
import Link from "next/link";
import { IdCard, Info, Sunrise, Sun, Sunset } from "lucide-react";
import { useStudentView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { checkSlot, type SlotProblem } from "@/lib/rules";
import { addDays, atTime, isoDay, startOfDay } from "@/lib/dates";
import { Card, EmptyState, PageHeader } from "@/components/domain/portal";
import { Dialog } from "@/components/ui/Dialog";
import { Lottie } from "@/components/lottie/Lottie";
import { successAnimation } from "@/components/lottie/animations";
import { PersonAvatar, SchoolMark } from "@/components/ui/Brand";
import { cn, fmtDay, fmtTime } from "@/lib/format";
import type { CalEvent } from "@/lib/types";
import { USE_API } from "@/lib/data/config";
import { useServerSlots } from "@/lib/data/useServerSlots";
import { toast } from "@/components/ui/Toast";

const TIMES = [6.5, 7.5, 8.5, 9.5, 10.5, 11.5, 13, 14, 15, 16, 17, 18];
const WHY: Partial<Record<SlotProblem, string>> = {
  instructor_busy: "Instructor busy",
  vehicle_busy: "Car in use",
  student_busy: "You're busy",
  past: "Too soon",
  no_permit: "Needs permit",
  balance: "Balance due",
  instructor_unavailable: "Instructor off",
  instructor_leave: "Instructor on leave",
};

export default function BookPage() {
  return (
    <GuardianGate what="book lessons">
      <BookPageInner />
    </GuardianGate>
  );
}

function BookPageInner() {
  const { data, enrolments, student } = useStudentView();
  const book = useDemo((s) => s.bookLesson);
  const active = enrolments.filter((e) => e.status === "active");
  const [enrId, setEnrId] = useState(active[0]?.id);
  const e = active.find((x) => x.id === enrId) ?? active[0];
  const pkg = data.packages.find((p) => p.id === e?.packageId);
  const [day, setDay] = useState(() => isoDay(addDays(new Date(), 1)));
  const [pending, setPending] = useState<{ start: string; end: string } | null>(null);
  const [booked, setBooked] = useState<CalEvent | null>(null);
  const success = useMemo(() => successAnimation(), []);

  const instructor = data.instructors.find((i) => i.id === e?.instructorId);
  const vs = pkg && e ? data.vehicles.filter((v) => v.schoolId === e.schoolId && v.cls === pkg.cls && v.status === "active") : [];
  const vehicle = vs.find((v) => v.transmission === pkg?.transmission) ?? vs[0];

  const [today] = useState(() => startOfDay(new Date()));
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i + 1)).filter((d) => d.getDay() !== 0);

  // api mode: the server checks every booking at the school; mock mode: checked here.
  const [version, setVersion] = useState(0);
  const serverSlots = useServerSlots(USE_API ? e?.id : undefined, day, version);
  const [saving, setSaving] = useState(false);
  const localSlots =
    USE_API || !e || !pkg || !instructor || !vehicle
      ? []
      : TIMES.map((h) => {
          const start = atTime(new Date(day), Math.floor(h), (h % 1) * 60).toISOString();
          const end = new Date(new Date(start).getTime() + 3_600_000).toISOString();
          const r = checkSlot({ start, end, enrolment: e, pkg, instructor, vehicle, events: data.events, balanceLimit: 30_000 });
          return { h, start, end, ...r };
        });
  const slots = USE_API ? serverSlots : localSlots;

  if (!e || !pkg) {
    return (
      <>
        <PageHeader title="Book a lesson" />
        <EmptyState
          icon={IdCard}
          title="Lessons open after your learner's permit"
          action={
            <Link href="/student/journey/" className="btn btn-primary h-11 rounded-xl px-5">
              See your next steps
            </Link>
          }
        >
          Your school will add your written test date. Once you pass and get your permit, you can book practical lessons here.
        </EmptyState>
      </>
    );
  }
  const school = data.schools.find((s) => s.id === e.schoolId)!;
  const groups = [
    { label: "Morning", icon: Sunrise, items: slots.filter((s) => s.h < 12) },
    { label: "Afternoon", icon: Sun, items: slots.filter((s) => s.h >= 12 && s.h < 16) },
    { label: "Evening", icon: Sunset, items: slots.filter((s) => s.h >= 16) },
  ];
  const noPermit = !e.permitDate;

  return (
    <>
      <PageHeader eyebrow="Free slots only" title="Book a lesson" sub="Times that clash with your instructor, the car or your other bookings are not offered." />

      {active.length > 1 && (
        <div className="no-scrollbar -mx-4 -mt-1 mb-4 flex gap-2 overflow-x-auto px-4 py-1 sm:-mx-1 sm:px-1" role="radiogroup" aria-label="School">
          {active.map((x) => {
            const s = data.schools.find((y) => y.id === x.schoolId)!;
            const p = data.packages.find((y) => y.id === x.packageId)!;
            return (
              <button key={x.id} role="radio" aria-checked={x.id === e.id} onClick={() => setEnrId(x.id)} className={cn("flex shrink-0 items-center gap-3 rounded-2xl border p-3 pr-5 text-left", x.id === e.id ? "border-transparent bg-base-100 shadow-card ring-2 ring-primary" : "border-base-300")}>
                <SchoolMark monogram={s.monogram} hue={s.hue} size="sm" />
                <span>
                  <span className="block text-sm font-semibold">{s.name}</span>
                  <span className="block text-xs text-muted">{packageTitle(p)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="min-w-0">
          {noPermit ? (
            <EmptyState
              inCard
              icon={IdCard}
              title="Lessons open after your learner's permit"
              action={
                <Link href="/student/journey/" className="btn btn-primary h-11 rounded-xl px-5">
                  See your next steps
                </Link>
              }
            >
              You&apos;ll pick free slots with your instructor here once you have your permit. Your licence journey shows what comes first.
            </EmptyState>
          ) : (
            <>
              <p className="mb-3 text-sm font-semibold">Pick a day</p>
              <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:-mx-6 sm:px-6">
                {days.map((d) => {
                  const k = isoDay(d);
                  return (
                    <button key={k} onClick={() => setDay(k)} aria-pressed={day === k} className={cn("flex w-16 shrink-0 flex-col items-center rounded-2xl border py-2.5 transition-colors", day === k ? "border-transparent bg-[#161a2b] text-white dark:bg-primary dark:text-[#0e111b]" : "border-base-300 hover:border-field")}>
                      <span className="text-[0.68rem] uppercase opacity-70">{d.toLocaleDateString("en-GB", { weekday: "short" })}</span>
                      <span className="font-heading text-xl font-extrabold">{d.getDate()}</span>
                      <span className="text-[0.68rem] opacity-70">{d.toLocaleDateString("en-GB", { month: "short" })}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-6 space-y-6">
                {groups.map((g) => (
                  <div key={g.label}>
                    <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
                      <g.icon className="size-4 text-muted" aria-hidden /> {g.label}
                    </p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {g.items.map((s) => {
                        const why = s.problems.map((p) => WHY[p]).find(Boolean);
                        return (
                          <button
                            key={s.start}
                            disabled={!s.ok}
                            onClick={() => setPending({ start: s.start, end: s.end })}
                            className={cn(
                              "flex h-14 flex-col items-center justify-center rounded-xl border text-sm transition-all",
                              s.ok ? "border-base-300 font-semibold hover:-translate-y-0.5 hover:border-[#161a2b] hover:shadow-card dark:hover:border-primary" : "cursor-not-allowed border-dashed border-base-300 text-muted",
                            )}
                            aria-label={s.ok ? `Book ${fmtTime(s.start)}` : `${fmtTime(s.start)} unavailable: ${why ?? "not available"}`}
                          >
                            <span className={cn("tnum", !s.ok && "line-through")}>{fmtTime(s.start)}</span>
                            {!s.ok && <span className="text-[0.65rem]">{why ?? "Unavailable"}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>

        <div className="space-y-4">
          <Card title="Your lesson">
            <div className="flex items-center gap-3">
              {instructor && <PersonAvatar name={instructor.name} />}
              <div className="text-sm">
                <p className="font-semibold">{instructor?.name}</p>
                <p className="text-muted">Your regular instructor</p>
              </div>
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Car</dt>
                <dd className="text-right font-medium">{vehicle ? `${vehicle.model} (${vehicle.transmission})` : "Not assigned yet"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Length</dt>
                <dd className="font-medium">60 minutes</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">School</dt>
                <dd className="text-right font-medium">{school.name}</dd>
              </div>
            </dl>
          </Card>
          <p className="flex gap-2 rounded-2xl bg-base-100 p-4 text-xs text-muted shadow-card">
            <Info className="size-4 shrink-0" aria-hidden /> Change or cancel free up to 12 hours before. Later cancellations and no-shows use up a lesson from your package.
          </p>
        </div>
      </div>

      <Dialog
        open={!!pending}
        onClose={() => setPending(null)}
        title="Confirm your lesson"
        footer={
          <div className="flex justify-end gap-2">
            <button className="btn btn-text h-11 rounded-xl" onClick={() => setPending(null)}>
              Back
            </button>
            <button
              data-autofocus
              className="btn btn-primary h-11 rounded-xl px-6"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  const ev = await book({ enrolmentId: e.id, start: pending!.start, instructorId: instructor!.id, vehicleId: vehicle?.id, pickup: `${student.town} junction` });
                  setPending(null);
                  setBooked(ev);
                } catch (err) {
                  setPending(null);
                  toast("Couldn't book that lesson", (err as Error).message, "warning");
                } finally {
                  setSaving(false);
                  setVersion((v) => v + 1);
                }
              }}
            >
              Confirm booking
            </button>
          </div>
        }
      >
        {pending && (
          <div className="rounded-2xl bg-base-200 p-4">
            <p className="font-heading text-xl font-extrabold">{fmtDay(pending.start)}</p>
            <p className="text-lg tnum">
              {fmtTime(pending.start)} – {fmtTime(pending.end)}
            </p>
            <p className="mt-2 text-sm text-muted">
              {instructor?.name}, {vehicle?.model}, pickup at {student.town} junction
            </p>
          </div>
        )}
      </Dialog>

      <Dialog open={!!booked} onClose={() => setBooked(null)} title="Booked" size="sm">
        {booked && (
          <div className="pb-2 text-center">
            <Lottie data={success} className="mx-auto w-36" label="Lesson booked" />
            <p className="font-heading text-lg font-bold">
              {fmtDay(booked.start)}, {fmtTime(booked.start)}
            </p>
            <p className="mt-1 text-sm text-muted">We'll remind you the day before and 2 hours before. {instructor?.name.split(" ")[0]} has been notified.</p>
            <div className="mt-5 flex justify-center gap-2">
              <button className="btn btn-text rounded-xl" onClick={() => setBooked(null)}>
                Book another
              </button>
              <Link href="/student/calendar/" className="btn btn-primary rounded-xl">
                View calendar
              </Link>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
