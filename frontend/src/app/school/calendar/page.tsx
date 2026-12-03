"use client";
import { packageTitle, vehicleTypes } from "@/lib/licence";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ArrowRight, CalendarPlus, Car, GraduationCap, Plus, Shapes, UserRound, X } from "lucide-react";
import { AppointmentDialog } from "@/components/domain/AppointmentDialog";
import { useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { CalendarView } from "@/components/domain/CalendarView";
import { EventDetails } from "@/components/domain/EventDetails";
import { EVENT_ICON, PageHeader } from "@/components/domain/portal";
import { ClassIcon } from "@/components/domain/bits";
import { Select } from "@/components/ui/Select";
import { PersonAvatar } from "@/components/ui/Brand";
import { useT, type I18nKey } from "@/lib/i18n";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/data/api";
import { checkSlot, type SlotProblem } from "@/lib/rules";
import { addDays, isoDay } from "@/lib/dates";
import { EVENT_LABEL, fmtDay, fmtTime } from "@/lib/format";
import type { CalEvent, EventType } from "@/lib/types";

const PROBLEM: Record<SlotProblem, string> = {
  past: "That time has already passed.",
  instructor_busy: "The instructor already has a booking then.",
  vehicle_busy: "The vehicle is already booked then.",
  student_busy: "The student already has something booked then.",
  no_permit: "The student doesn't have a learner's permit yet.",
  vehicle_docs: "The vehicle's insurance or revenue licence has expired by then.",
  instructor_docs: "The instructor's licence has expired by then.",
  vehicle_class: "That vehicle doesn't match the student's package.",
  balance: "The student's unpaid balance is over the limit.",
  maintenance: "That vehicle is marked as under maintenance.",
  trial_too_early: "The student isn't eligible for a trial yet.",
  instructor_unavailable: "The instructor isn't working at that time.",
  instructor_leave: "The instructor is on leave that day.",
};

/** The calendar's icon for an event type (filter options). */
function TypeIcon({ type }: { type: EventType }) {
  const I = EVENT_ICON[type];
  return <I className="size-4" aria-hidden />;
}

export default function Page() {
  // useSearchParams (?student=) needs a Suspense boundary in a static export.
  return (
    <Suspense>
      <SchoolCalendar />
    </Suspense>
  );
}

function SchoolCalendar() {
  const t = useT();
  const { data, events, instructors, vehicles, enrolments, students } = useSchoolView();
  // Student-wise view: ?student=<id> from the student file, or the filter below.
  const params = useSearchParams();
  const [stu, setStu] = useState(() => params.get("student") ?? "");
  const book = useDemo((s) => s.bookLesson);
  const [ins, setIns] = useState("");
  const [veh, setVeh] = useState("");
  const [type, setType] = useState<EventType | "">("");
  const [sel, setSel] = useState<CalEvent | null>(null);
  const [open, setOpen] = useState(false);
  const training = enrolments.filter((e) => e.status === "active" && e.permitDate);
  const [form, setForm] = useState({ enrolmentId: training[0]?.id ?? "", date: isoDay(addDays(new Date(), 1)), time: "07:30", instructorId: "", vehicleId: "" });
  const [problems, setProblems] = useState<SlotProblem[]>([]);
  // Theory classes, DMT tests and trials, NTMI medicals. `n` remounts the form on every open.
  const [appt, setAppt] = useState({ open: false, n: 0 });

  const shown = useMemo(
    () =>
      events.filter(
        (e) =>
          e.status !== "cancelled" &&
          (!ins || e.instructorId === ins) &&
          (!veh || e.vehicleId === veh) &&
          (!type || e.type === type) &&
          (!stu || e.studentId === stu || !!e.attendees?.includes(stu)),
      ),
    [events, ins, veh, type, stu],
  );
  const byName = useMemo(() => [...students].sort((a, b) => a.name.localeCompare(b.name)), [students]);
  const picked = students.find((s) => s.id === stu);
  const pickedEnrolment = picked && (enrolments.find((e) => e.studentId === picked.id && e.status === "active") ?? enrolments.find((e) => e.studentId === picked.id));
  const nextUp = picked ? shown.filter((e) => e.status === "scheduled" && new Date(e.end) > new Date()).sort((a, b) => a.start.localeCompare(b.start))[0] : undefined;
  const name = (id?: string) => data.students.find((s) => s.id === id)?.name;

  const enr = training.find((e) => e.id === form.enrolmentId);
  const pkg = data.packages.find((p) => p.id === enr?.packageId);
  const insId = form.instructorId || enr?.instructorId || "";
  // Every vehicle type the package covers (car + motorcycle), its main vehicle first.
  const vehOptions = vehicles.filter((x) => x.status !== "retired" && (!pkg || vehicleTypes(pkg).includes(x.cls))).sort((a, b) => Number(b.cls === pkg?.cls) - Number(a.cls === pkg?.cls));
  const vehId = form.vehicleId || vehOptions.find((x) => x.transmission === pkg?.transmission && x.status === "active")?.id || vehOptions[0]?.id || "";

  const submit = async () => {
    if (!enr || !pkg) return;
    const start = new Date(`${form.date}T${form.time}:00`).toISOString();
    const end = new Date(new Date(start).getTime() + 3_600_000).toISOString();
    const instructor = instructors.find((i) => i.id === insId)!;
    const vehicle = vehicles.find((x) => x.id === vehId)!;
    const r = checkSlot({ start, end, enrolment: enr, pkg, instructor, vehicle, events: data.events, balanceLimit: 40_000 });
    if (!r.ok) {
      setProblems(r.problems);
      return;
    }
    try {
      await book({ enrolmentId: enr.id, start, instructorId: instructor.id, vehicleId: vehicle.id });
    } catch (e) {
      // api mode: the server re-checks with everything it knows (other bookings, hours, leave).
      const codes = e instanceof ApiError ? (e.problem?.problems as SlotProblem[] | undefined) : undefined;
      if (codes?.length) setProblems(codes);
      else toast("Couldn't book the lesson", (e as Error).message, "warning");
      return;
    }
    setOpen(false);
    setProblems([]);
    toast("Lesson booked", `${name(enr.studentId)} has been sent an SMS confirmation.`);
  };

  const TYPES: [EventType | "", string][] = [
    ["", "All types"],
    ["lesson", "Lessons"],
    ["theory", "Theory classes"],
    ["written", "Written exams"],
    ["trial", "Trials"],
    ["medical", "Medicals"],
  ];

  // One even grid under the week navigation. Phones: student, instructor, then vehicle | type;
  // tablets: student, then three across; desktop: four across.
  const Filters = (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      <Select
        size="sm"
        className="col-span-2 h-10 sm:col-span-3 lg:col-span-1"
        label="Student"
        icon={<UserRound className="size-4" />}
        searchable
        value={stu}
        onChange={setStu}
        options={[
          { value: "", label: "All students" },
          ...byName.map((s) => {
            const e = enrolments.find((x) => x.studentId === s.id && x.status === "active") ?? enrolments.find((x) => x.studentId === s.id);
            return { value: s.id, label: s.name, hint: e ? t(`stage.${e.stage}` as I18nKey) : undefined, icon: <PersonAvatar name={s.name} size="xs" /> };
          }),
        ]}
      />
      <Select
        size="sm"
        className="col-span-2 h-10 sm:col-span-1"
        label="Instructor"
        icon={<GraduationCap className="size-4" />}
        value={ins}
        onChange={setIns}
        options={[{ value: "", label: "All instructors" }, ...instructors.map((i) => ({ value: i.id, label: i.name, icon: <PersonAvatar name={i.name} size="xs" /> }))]}
      />
      <Select
        size="sm"
        className="h-10"
        label="Vehicle"
        icon={<Car className="size-4" />}
        value={veh}
        onChange={setVeh}
        options={[{ value: "", label: "All vehicles" }, ...vehicles.filter((x) => x.status !== "retired").map((x) => ({ value: x.id, label: x.reg, hint: x.model, icon: <ClassIcon cls={x.cls} className="size-4" /> }))]}
      />
      <Select
        size="sm"
        className="h-10"
        label="Type"
        icon={<Shapes className="size-4" />}
        value={type}
        onChange={setType}
        options={TYPES.map(([v, l]) => ({ value: v, label: l, icon: v ? <TypeIcon type={v} /> : undefined }))}
      />
    </div>
  );

  return (
    <>
      <PageHeader
        eyebrow="No double bookings"
        title="Calendar"
        sub="Instructors, vehicles and students are checked together before a lesson is saved."
        actions={
          <>
            <button className="btn h-11 rounded-xl border-base-300 bg-base-100" onClick={() => setAppt((a) => ({ open: true, n: a.n + 1 }))}>
              <CalendarPlus className="size-4" aria-hidden /> New appointment
            </button>
            <button className="btn btn-primary h-11 rounded-xl" onClick={() => setOpen(true)}>
              <Plus className="size-4" aria-hidden /> New lesson
            </button>
          </>
        }
      />
      {picked && (
        <div className="card-surface mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <PersonAvatar name={picked.name} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {picked.name}
                {pickedEnrolment && <span className="ml-2 rounded-full bg-base-200 dark:bg-base-300 px-2 py-0.5 text-xs font-medium">{t(`stage.${pickedEnrolment.stage}` as I18nKey)}</span>}
              </p>
              <p className="text-xs text-muted sm:truncate">
                {nextUp ? `Next: ${nextUp.type === "lesson" ? nextUp.title : EVENT_LABEL[nextUp.type]} on ${fmtDay(nextUp.start)} at ${fmtTime(nextUp.start)}.` : "Nothing booked from today."} {shown.length} {shown.length === 1 ? "booking" : "bookings"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {pickedEnrolment && (
              <Link href={`/school/student/?id=${pickedEnrolment.id}`} className="btn btn-sm h-9 rounded-lg border-base-300 bg-base-100">
                Student file <ArrowRight className="size-4 text-accent" aria-hidden />
              </Link>
            )}
            <button className="btn btn-text btn-sm btn-square size-9 rounded-lg" onClick={() => setStu("")} aria-label="Show all students">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      )}
      <CalendarView key={stu || "all"} initialDate={nextUp?.start} events={shown} onSelect={setSel} extra={Filters} subtitle={(ev) => (ev.type === "lesson" ? [name(ev.studentId), data.vehicles.find((x) => x.id === ev.vehicleId)?.reg].filter(Boolean).join(", ") : ev.note)} />
      <EventDetails ev={sel} onClose={() => setSel(null)} audience="owner" />
      <AppointmentDialog key={appt.n} open={appt.open} onClose={() => setAppt((a) => ({ ...a, open: false }))} />

      <Dialog
        open={open}
        onClose={() => (setOpen(false), setProblems([]))}
        title="New lesson"
        size="lg"
        description="We check the instructor, vehicle and student before saving."
        footer={
          <div className="flex justify-end gap-2">
            <button className="btn btn-text h-11 rounded-xl" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary h-11 rounded-xl px-6" onClick={submit}>
              Book lesson
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Student" id="nl-student">
            <Select
              id="nl-student"
              label="Student"
              value={form.enrolmentId}
              onChange={(v) => (setForm((f) => ({ ...f, enrolmentId: v, instructorId: "", vehicleId: "" })), setProblems([]))}
              options={training.map((e) => {
                const p = data.packages.find((x) => x.id === e.packageId)!;
                const n = name(e.studentId) ?? "Student";
                return { value: e.id, label: n, hint: `${packageTitle(p)}, ${p.transmission}`, icon: <PersonAvatar name={n} size="xs" /> };
              })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Date</span>
              <input type="date" className="input field-border h-12" value={form.date} onChange={(e) => (setForm((f) => ({ ...f, date: e.target.value })), setProblems([]))} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Start time</span>
              <input type="time" step={900} className="input field-border h-12" value={form.time} onChange={(e) => (setForm((f) => ({ ...f, time: e.target.value })), setProblems([]))} />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Instructor" id="nl-instructor">
              <Select
                id="nl-instructor"
                label="Instructor"
                value={insId}
                onChange={(v) => (setForm((f) => ({ ...f, instructorId: v })), setProblems([]))}
                options={instructors.map((i) => ({ value: i.id, label: i.name, icon: <PersonAvatar name={i.name} size="xs" /> }))}
              />
            </Field>
            <Field label="Vehicle" id="nl-vehicle">
              <Select
                id="nl-vehicle"
                label="Vehicle"
                value={vehId}
                onChange={(v) => (setForm((f) => ({ ...f, vehicleId: v })), setProblems([]))}
                options={vehOptions.map((x) => ({ value: x.id, label: x.reg, hint: `${x.model}${x.status === "maintenance" ? ", in maintenance" : ""}`, icon: <ClassIcon cls={x.cls} className="size-4" /> }))}
              />
            </Field>
          </div>
          {problems.length > 0 && (
            <div role="alert" className="rounded-2xl border border-error/40 bg-error/10 p-4">
              <p className="text-sm font-semibold">Can't book this lesson</p>
              <ul className="mt-1 list-inside list-disc text-sm">
                {problems.map((p) => (
                  <li key={p}>{PROBLEM[p]}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Dialog>
    </>
  );
}
