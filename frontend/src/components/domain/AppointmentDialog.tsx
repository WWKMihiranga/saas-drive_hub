"use client";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, describedBy } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { PersonAvatar } from "@/components/ui/Brand";
import { ClassIcon } from "./bits";
import { useT, type I18nKey } from "@/lib/i18n";
import { toast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/data/api";
import { attemptForm } from "@/lib/data/attempt";
import { createAppointment } from "@/lib/data/owner";
import { useSchoolView } from "@/lib/hooks";
import { addDays, isoDay } from "@/lib/dates";
import { EVENT_LABEL, cn } from "@/lib/format";
import { retakeProblem } from "@/lib/rules";
import type { AppointmentInput } from "@/lib/types";

type Kind = AppointmentInput["type"];
const KINDS: [Kind, string][] = [
  ["written", "DMT written test"],
  ["trial", "DMT trial"],
  ["medical", "NTMI medical"],
  ["theory", "Theory class"],
];
const DEFAULT_MINUTES: Record<Kind, number> = { written: 60, trial: 60, medical: 60, theory: 120 };

/** What the server's clash codes mean here (same wording as the lesson booking dialog). */
const BUSY: Record<string, string> = {
  instructor_busy: "The instructor already has something booked then.",
  vehicle_busy: "The vehicle is already booked then.",
  student_busy: "The student already has something booked then.",
};

/**
 * Calendar "New appointment" and the student file's "Book exam": a theory class for several
 * students, or one student's DMT written test, DMT trial or NTMI medical. The student gets an SMS
 * now and a reminder the day before.
 */
export function AppointmentDialog({ open, onClose, enrolmentId, type = "written" }: { open: boolean; onClose: () => void; enrolmentId?: string; type?: Kind }) {
  const { data, enrolments, instructors, vehicles, branches } = useSchoolView();
  const t = useT();
  const active = enrolments.filter((e) => e.status === "active");
  const name = (studentId: string) => data.students.find((s) => s.id === studentId)?.name ?? "Student";
  const [f, setF] = useState({
    type,
    enrolmentId: enrolmentId ?? active[0]?.id ?? "",
    date: isoDay(addDays(new Date(), 7)),
    time: "09:00",
    minutes: DEFAULT_MINUTES[type],
    instructorId: "",
    vehicleId: "",
    branchId: branches[0]?.id ?? "",
    capacity: 20,
    attendees: [] as string[],
    note: "",
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => (setF((x) => ({ ...x, [k]: v })), setErrors((e) => ({ ...e, [k]: undefined, start: undefined })));
  const theory = f.type === "theory";

  const submit = async () => {
    const e: Record<string, string> = {};
    const start = new Date(`${f.date}T${f.time}:00`);
    if (Number.isNaN(start.getTime()) || start.getTime() <= Date.now()) e.start = "Choose a date and time in the future.";
    if (!theory && !f.enrolmentId) e.enrolmentId = "Choose the student.";
    // Re-sits: the waiting period after a fail and the attempt limit (the API checks them too).
    const chosen = enrolments.find((x) => x.id === f.enrolmentId);
    if (!theory && chosen && (f.type === "written" || f.type === "trial")) {
      const problem = retakeProblem(chosen, f.type, f.date);
      if (problem) e[problem.startsWith("All ") ? "enrolmentId" : "start"] = problem;
    }
    if (theory && !f.branchId) e.branchId = "Choose the branch.";
    if (theory && (f.capacity < Math.max(1, f.attendees.length) || f.capacity > 100)) e.capacity = "Seats must be 1 to 100, and at least the students added.";
    if (!Number.isInteger(f.minutes) || f.minutes < 15 || f.minutes > 480) e.minutes = "Choose 15 minutes to 8 hours.";
    setErrors(e);
    if (Object.keys(e).length) return;
    const input: AppointmentInput = theory
      ? { type: "theory", start: start.toISOString(), minutes: f.minutes, branchId: f.branchId, instructorId: f.instructorId || undefined, capacity: f.capacity, enrolmentIds: f.attendees, note: f.note.trim() || undefined }
      : { type: f.type, start: start.toISOString(), minutes: f.minutes, enrolmentId: f.enrolmentId, instructorId: f.instructorId || undefined, vehicleId: f.type === "trial" ? f.vehicleId || undefined : undefined, note: f.note.trim() || undefined };
    setBusy(true);
    let clash = "";
    const ok = await attemptForm(
      async () => {
        try {
          await createAppointment(input);
        } catch (err) {
          const codes = err instanceof ApiError ? (err.problem?.problems as string[] | undefined) : undefined;
          if (codes?.length) {
            clash = codes.map((c) => BUSY[c] ?? c).join(" ");
            return Promise.reject(Object.assign(new Error(clash), { problem: { parameter: "start" } }));
          }
          throw err;
        }
      },
      (field, message) => setErrors((x) => ({ ...x, [field]: message })),
      "Couldn't book it",
    );
    setBusy(false);
    if (!ok) return;
    onClose();
    toast(`${EVENT_LABEL[f.type]} booked`, theory ? `${f.attendees.length} student${f.attendees.length === 1 ? "" : "s"} told by SMS.` : `${name(active.find((x) => x.id === f.enrolmentId)?.studentId ?? "")} has been sent an SMS.`);
  };

  const aria = (k: string) => ({ id: `ap-${k}`, "aria-invalid": !!errors[k] || undefined, "aria-describedby": describedBy(`ap-${k}`, errors[k]) });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="New appointment"
      description="The student gets an SMS now and a reminder the day before."
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={submit} disabled={busy}>
            {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
            Book
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Type">
          {KINDS.map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={f.type === k} onClick={() => (set("type", k), set("minutes", DEFAULT_MINUTES[k]))} className={cn("h-11 rounded-xl border px-2 text-sm", f.type === k ? "border-transparent bg-primary font-semibold text-[#161a2b]" : "border-base-300")}>
              {label}
            </button>
          ))}
        </div>
        {!theory && (
          <Field required label="Student" id="ap-enrolmentId" error={errors.enrolmentId}>
            <Select
              id="ap-enrolmentId"
              label="Student"
              invalid={!!errors.enrolmentId}
              describedBy={describedBy("ap-enrolmentId", errors.enrolmentId)}
              disabled={!!enrolmentId}
              value={f.enrolmentId}
              onChange={(v) => set("enrolmentId", v)}
              options={active.map((e) => ({ value: e.id, label: name(e.studentId), hint: t(`stage.${e.stage}` as I18nKey), icon: <PersonAvatar name={name(e.studentId)} size="xs" /> }))}
            />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field required label="Date" id="ap-start" error={errors.start} className="col-span-2 sm:col-span-1">
            <input {...aria("start")} type="date" className="input field-border h-12" value={f.date} onChange={(e) => set("date", e.target.value)} />
          </Field>
          <Field label="Start time" id="ap-time">
            <input id="ap-time" type="time" step={900} className="input field-border h-12" value={f.time} onChange={(e) => set("time", e.target.value)} />
          </Field>
          <Field required label="Minutes" id="ap-minutes" error={errors.minutes}>
            <input {...aria("minutes")} type="number" inputMode="numeric" min={15} max={480} step={15} className="input field-border h-12 tnum" value={Number.isNaN(f.minutes) ? "" : f.minutes} onChange={(e) => set("minutes", e.target.valueAsNumber)} />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Full width when nothing sits beside it (medical, written test); trials and theory pair it with the vehicle or branch. */}
          <Field label={theory ? "Teacher (optional)" : "Instructor going with them (optional)"} id="ap-instructorId" className={cn(!theory && f.type !== "trial" && "sm:col-span-2")}>
            <Select
              id="ap-instructorId"
              label={theory ? "Teacher" : "Instructor going with them"}
              value={f.instructorId}
              onChange={(v) => set("instructorId", v)}
              options={[{ value: "", label: "Nobody" }, ...instructors.map((i) => ({ value: i.id, label: i.name, icon: <PersonAvatar name={i.name} size="xs" /> }))]}
            />
          </Field>
          {f.type === "trial" && (
            <Field label="Trial vehicle (optional)" id="ap-vehicleId">
              <Select
                id="ap-vehicleId"
                label="Trial vehicle"
                value={f.vehicleId}
                onChange={(v) => set("vehicleId", v)}
                options={[{ value: "", label: "The student's own" }, ...vehicles.filter((v) => v.status === "active").map((v) => ({ value: v.id, label: v.reg, hint: v.model, icon: <ClassIcon cls={v.cls} className="size-4" /> }))]}
              />
            </Field>
          )}
          {theory && (
            <Field required label="Branch" id="ap-branchId" error={errors.branchId}>
              <Select id="ap-branchId" label="Branch" invalid={!!errors.branchId} describedBy={describedBy("ap-branchId", errors.branchId)} value={f.branchId} onChange={(v) => set("branchId", v)} options={branches.map((b) => ({ value: b.id, label: b.name, hint: b.town }))} />
            </Field>
          )}
        </div>
        {theory && (
          <>
            <Field required label="Seats" id="ap-capacity" error={errors.capacity}>
              <input {...aria("capacity")} type="number" inputMode="numeric" min={1} max={100} className="input field-border h-12 w-32 tnum" value={Number.isNaN(f.capacity) ? "" : f.capacity} onChange={(e) => set("capacity", e.target.valueAsNumber)} />
            </Field>
            <fieldset>
              <legend className="mb-1.5 flex w-full justify-between text-sm font-medium">
                Students <span className="font-normal text-muted tnum">{f.attendees.length} added</span>
              </legend>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-base-300 p-2">
                {active.map((e) => (
                  <label key={e.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-base-200">
                    <input type="checkbox" className="checkbox checkbox-primary checkbox-sm" checked={f.attendees.includes(e.id)} onChange={(ev) => set("attendees", ev.target.checked ? [...f.attendees, e.id] : f.attendees.filter((x) => x !== e.id))} />
                    <span className="min-w-0 flex-1 truncate">{name(e.studentId)}</span>
                    <span className="text-xs text-muted">{e.stage}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}
        <Field label={theory ? "Note (optional)" : "Where (optional)"} id="ap-note" hint={theory ? "For example the topic or the room." : "For example DMT Werahera, gate 2. Sent in the SMS."}>
          <input id="ap-note" className="input field-border h-12" maxLength={200} value={f.note} onChange={(e) => set("note", e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
