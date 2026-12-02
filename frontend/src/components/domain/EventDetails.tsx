"use client";
import { useState } from "react";
import { CalendarClock, CheckCircle2, MapPin, ThumbsDown, ThumbsUp, UserX, XCircle } from "lucide-react";
import { attempt } from "@/lib/data/attempt";
import { isoDay } from "@/lib/dates";
import { Dialog } from "@/components/ui/Dialog";
import { useDemo } from "@/lib/store";
import { toast } from "@/components/ui/Toast";
import type { CalEvent, FailDetails } from "@/lib/types";
import { FailDetailsForm } from "./FailDetailsForm";
import { EVENT_LABEL, SKILL_LABEL, cn, fmtDate, fmtDay, fmtRange } from "@/lib/format";
import { EventIcon, eventStyle } from "./portal";

const CUTOFF_H = 12;

/** Event detail sheet shared by student, owner and instructor calendars. */
export function EventDetails({ ev, onClose, audience }: { ev: CalEvent | null; onClose: () => void; audience: "student" | "owner" | "instructor" }) {
  const data = useDemo((s) => s.data);
  const cancel = useDemo((s) => s.cancelEvent);
  const setAttendance = useDemo((s) => s.setAttendance);
  const reschedule = useDemo((s) => s.rescheduleEvent);
  const recordResult = useDemo((s) => s.recordExamResult);
  const [confirm, setConfirm] = useState(false);
  const [moving, setMoving] = useState<{ date: string; time: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // A failed written test or trial: the fail details step (re-sit date, what went wrong).
  const [failing, setFailing] = useState(false);
  const [fail, setFail] = useState<FailDetails>({ faults: [], note: "" });
  const [now] = useState(() => Date.now());
  if (!ev) return <Dialog open={false} onClose={onClose} title="">{null}</Dialog>;
  const school = data.schools.find((s) => s.id === ev.schoolId);
  const student = data.students.find((s) => s.id === ev.studentId);
  const ins = data.instructors.find((i) => i.id === ev.instructorId);
  const veh = data.vehicles.find((v) => v.id === ev.vehicleId);
  const hoursAway = (new Date(ev.start).getTime() - now) / 3_600_000;
  const isPast = new Date(ev.end).getTime() < now;
  const minutes = Math.round((new Date(ev.end).getTime() - new Date(ev.start).getTime()) / 60_000);
  // The office cancels or moves anything upcoming; a student their own lessons outside the cut-off.
  const canCancel = ev.status === "scheduled" && !isPast && (audience === "owner" || (ev.type === "lesson" && audience === "student" && hoursAway > CUTOFF_H));
  const canMove = ev.status === "scheduled" && !isPast && (audience === "owner" || (audience === "student" && ev.type === "lesson" && hoursAway > CUTOFF_H));
  const canMark = audience !== "student" && ev.type === "lesson" && ev.status === "scheduled";
  // DMT written test, trial or NTMI medical: the office records the result from that day (dated that day).
  const exam = ev.type === "written" || ev.type === "trial" || ev.type === "medical";
  const canResult = audience === "owner" && exam && !!ev.enrolmentId && ev.status === "scheduled" && isoDay(ev.start) <= isoDay(new Date(now));
  const what = ev.type === "lesson" ? "lesson" : EVENT_LABEL[ev.type].toLowerCase();

  const status =
    ev.status === "completed"
      ? { label: "Completed", cls: "bg-success text-success-content" }
      : ev.status === "no_show"
        ? { label: "No-show", cls: "bg-error text-error-content" }
        : ev.status === "cancelled"
          ? { label: "Cancelled", cls: "bg-base-200 text-muted" }
          : isPast
            ? { label: "Needs update", cls: "bg-warning text-warning-content" }
            : { label: "Upcoming", cls: "bg-base-100/80 text-base-content" };

  // The date and time live in the banner, so they're not repeated here.
  const rows: [string, React.ReactNode][] = [
    ["School", school?.name],
    ["Student", audience !== "student" ? student?.name : undefined],
    ["Instructor", ins?.name],
    [
      "Vehicle",
      veh ? (
        <>
          {veh.model} · <span className="whitespace-nowrap">{veh.reg}</span>
        </>
      ) : undefined,
    ],
    ["Pickup", ev.pickup],
    ["Note", ev.note],
    ["Focus", ev.focus?.map((f) => SKILL_LABEL[f]).join(", ")],
    ["Attending", ev.attendees ? `${ev.attendees.length} of ${ev.capacity} places` : undefined],
  ];

  const close = () => {
    setConfirm(false);
    setMoving(null);
    setFailing(false);
    setFail({ faults: [], note: "" });
    onClose();
  };
  const failEnrolment = data.enrolments.find((e) => e.id === ev.enrolmentId);

  const move = async () => {
    if (!moving) return;
    const start = new Date(`${moving.date}T${moving.time}:00`);
    if (Number.isNaN(start.getTime()) || start.getTime() <= Date.now()) return toast("Choose a time in the future", undefined, "warning");
    setBusy(true);
    const ok = await attempt(() => reschedule(ev.id, start.toISOString()), `Couldn't move the ${what}`);
    setBusy(false);
    if (!ok) return;
    toast(`${what[0].toUpperCase()}${what.slice(1)} moved`, ev.studentId ? "The student has been sent an SMS with the new time." : undefined);
    close();
  };

  const result = async (passed: boolean) => {
    setBusy(true);
    const ok = await attempt(() => recordResult(ev.id, passed, passed ? undefined : fail), "Couldn't record the result");
    setBusy(false);
    if (!ok) return;
    const day = fmtDate(ev.start);
    if (ev.type === "medical") toast(passed ? "Medical recorded" : "Not fit yet", passed ? `Done on ${day}. Next: the DMT written test.` : "Book another medical when they're ready.", passed ? "success" : "info");
    else if (passed) toast("Pass recorded", ev.type === "trial" ? `Licensed on ${day}.` : `Learner's permit from ${day}.`);
    else toast("Fail recorded", "The student has been sent an SMS with the re-sit date.", "info");
    close();
  };

  const footer = moving ? (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="grid flex-1 grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">New date</span>
          <input type="date" className="input field-border h-11" min={isoDay(new Date())} value={moving.date} onChange={(e) => setMoving({ ...moving, date: e.target.value })} data-autofocus />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">Start time</span>
          <input type="time" step={900} className="input field-border h-11" value={moving.time} onChange={(e) => setMoving({ ...moving, time: e.target.value })} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button className="btn h-11 rounded-xl border-base-300 bg-base-100" onClick={() => setMoving(null)}>
          Back
        </button>
        <button className="btn btn-primary h-11 rounded-xl" onClick={move} disabled={busy}>
          {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
          Move
        </button>
      </div>
    </div>
  ) : canResult && failing ? (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
      <button className="btn h-11 rounded-xl border-base-300 bg-base-100" disabled={busy} onClick={() => setFailing(false)}>
        Back
      </button>
      <button className="btn btn-secondary h-11 rounded-xl px-6" disabled={busy} onClick={() => result(false)}>
        {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <ThumbsDown className="size-4" aria-hidden />} Record fail
      </button>
    </div>
  ) : canResult ? (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <p className="text-sm font-semibold sm:mr-auto">Result</p>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button className="btn h-11 rounded-xl border-base-300 bg-base-100" disabled={busy} onClick={() => (ev.type === "medical" || !failEnrolment ? result(false) : setFailing(true))}>
          <ThumbsDown className="size-4" aria-hidden /> {ev.type === "medical" ? "Not fit" : "Failed"}
        </button>
        <button className="btn btn-secondary h-11 rounded-xl" disabled={busy} onClick={() => result(true)}>
          <ThumbsUp className="size-4" aria-hidden /> {ev.type === "medical" ? "Medical done" : "Passed"}
        </button>
      </div>
    </div>
  ) : confirm ? (
    // Confirm step replaces the actions, with a clear way back.
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <p className="text-sm sm:mr-auto">
        <span className="font-semibold">Cancel this {what}?</span>{" "}
        <span className="text-muted">{audience === "student" ? "The slot is freed. No charge." : ev.type === "lesson" ? "The student is notified by SMS." : "Tell the student yourself."}</span>
      </p>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button className="btn h-11 rounded-xl border-base-300 bg-base-100" onClick={() => setConfirm(false)} data-autofocus>
          Keep it
        </button>
        <button
          className="btn btn-error h-11 rounded-xl"
          onClick={async () => {
            try {
              await cancel(ev.id);
            } catch (e) {
              toast("Couldn't cancel", (e as Error).message, "warning");
              return close();
            }
            toast(ev.type === "lesson" ? "Lesson cancelled" : "Cancelled", audience === "student" ? "The slot is free for other students. No charge." : ev.type === "lesson" ? "The student has been notified by SMS." : undefined, "info");
            close();
          }}
        >
          Yes, cancel
        </button>
      </div>
    </div>
  ) : canMark || canCancel || canMove ? (
    // Phones: main actions first (two-up), cancel below. Wider: cancel on the left, main actions on the right.
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
      {canCancel && (
        <button className={cn("btn btn-text h-11 w-full rounded-xl text-error sm:w-auto", canMark || canMove ? "sm:-ml-3 sm:mr-auto" : "sm:ml-auto")} onClick={() => setConfirm(true)}>
          <XCircle className="size-4" aria-hidden /> Cancel {ev.type === "lesson" ? "lesson" : ""}
        </button>
      )}
      {canMove && !canMark && (
        <button className="btn h-11 w-full rounded-xl border-base-300 bg-base-100 sm:ml-auto sm:w-auto" onClick={() => setMoving({ date: isoDay(ev.start), time: new Date(ev.start).toTimeString().slice(0, 5) })}>
          <CalendarClock className="size-4" aria-hidden /> Move
        </button>
      )}
      {canMark && (
        <div className={cn("grid gap-2 sm:ml-auto sm:flex", canMove ? "grid-cols-3" : "grid-cols-2")}>
          {canMove && (
            <button className="btn h-11 rounded-xl border-base-300 bg-base-100" onClick={() => setMoving({ date: isoDay(ev.start), time: new Date(ev.start).toTimeString().slice(0, 5) })}>
              <CalendarClock className="size-4" aria-hidden /> Move
            </button>
          )}
          <button
            className="btn h-11 rounded-xl border-base-300 bg-base-100"
            onClick={async () => {
              try {
                await setAttendance(ev.id, "no_show");
              } catch (e) {
                toast("Couldn't save", (e as Error).message, "warning");
                return close();
              }
              toast("Marked as no-show", `${student?.name ?? "Student"} — the lesson counts against their package.`, "warning");
              close();
            }}
          >
            <UserX className="size-4" aria-hidden /> No-show
          </button>
          <button
            className="btn btn-secondary h-11 rounded-xl"
            onClick={async () => {
              try {
                await setAttendance(ev.id, "completed");
              } catch (e) {
                toast("Couldn't save", (e as Error).message, "warning");
                return close();
              }
              toast("Lesson completed", "Progress updated for the student.");
              close();
            }}
          >
            <CheckCircle2 className="size-4" aria-hidden /> <span className="sm:hidden">Completed</span>
            <span className="hidden sm:inline">Mark completed</span>
          </button>
        </div>
      )}
    </div>
  ) : undefined;

  return (
    <Dialog open={!!ev} onClose={close} title={ev.title} description={EVENT_LABEL[ev.type]} footer={footer}>
      <div className="ev-tint flex items-center gap-3 rounded-xl border-l-[3px] p-3 sm:p-4" style={eventStyle(ev.type)}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-base-100/70">
          <EventIcon ev={ev} className="ev-icon size-5" />
        </span>
        <div className="min-w-0 flex-1">
          {/* Status pill shares the short date line so the time keeps the full width on small phones */}
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">{fmtDay(ev.start)}</p>
            <span className={cn("shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", status.cls)}>{status.label}</span>
          </div>
          <p className="text-sm text-muted tnum">
            <span className="whitespace-nowrap">{fmtRange(ev.start, ev.end)}</span> <span className="whitespace-nowrap">· {minutes} min</span>
          </p>
        </div>
      </div>
      {failing && failEnrolment && (ev.type === "written" || ev.type === "trial") ? (
        <div className="mt-5">
          <FailDetailsForm enrolment={failEnrolment} test={ev.type} on={isoDay(ev.start)} value={fail} onChange={setFail} />
        </div>
      ) : (
        <dl className="mt-2 divide-y divide-base-300">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="flex gap-4 py-3 text-sm">
                <dt className="w-24 shrink-0 text-muted">{k}</dt>
                <dd className="min-w-0 flex-1 font-medium">
                  {k === "Pickup" && <MapPin className="mr-1 inline size-3.5 -translate-y-px" aria-hidden />}
                  {v}
                </dd>
              </div>
            ))}
        </dl>
      )}
      {audience === "student" && ev.type === "lesson" && ev.status === "scheduled" && hoursAway <= CUTOFF_H && hoursAway > 0 && (
        <p className="mt-3 rounded-xl bg-warning/10 p-3 text-sm text-base-content">Less than {CUTOFF_H} hours to go — call the school to change this lesson.</p>
      )}
    </Dialog>
  );
}
