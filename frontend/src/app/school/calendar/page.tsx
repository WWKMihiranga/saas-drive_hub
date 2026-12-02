"use client";
import { useMemo, useState } from "react";
import { CalendarPlus, Plus } from "lucide-react";
import { AppointmentDialog } from "@/components/domain/AppointmentDialog";
import { useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { CalendarView } from "@/components/domain/CalendarView";
import { EventDetails } from "@/components/domain/EventDetails";
import { PageHeader } from "@/components/domain/portal";
import { Dialog } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/data/api";
import { checkSlot, type SlotProblem } from "@/lib/rules";
import { addDays, isoDay } from "@/lib/dates";
import { CLASS_LABEL } from "@/lib/format";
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

export default function SchoolCalendar() {
  const { data, events, instructors, vehicles, enrolments } = useSchoolView();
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
    () => events.filter((e) => e.status !== "cancelled" && (!ins || e.instructorId === ins) && (!veh || e.vehicleId === veh) && (!type || e.type === type)),
    [events, ins, veh, type],
  );
  const name = (id?: string) => data.students.find((s) => s.id === id)?.name;

  const enr = training.find((e) => e.id === form.enrolmentId);
  const pkg = data.packages.find((p) => p.id === enr?.packageId);
  const insId = form.instructorId || enr?.instructorId || "";
  const vehOptions = vehicles.filter((x) => x.status !== "retired" && (!pkg || x.cls === pkg.cls));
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

  const Filters = (
    <div className="hidden items-center gap-2 lg:flex">
      <select className="select field-border select-sm h-9 w-40 rounded-full" value={ins} onChange={(e) => setIns(e.target.value)} aria-label="Filter by instructor">
        <option value="">All instructors</option>
        {instructors.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
      </select>
      <select className="select field-border select-sm h-9 w-36 rounded-full" value={veh} onChange={(e) => setVeh(e.target.value)} aria-label="Filter by vehicle">
        <option value="">All vehicles</option>
        {vehicles.map((x) => (
          <option key={x.id} value={x.id}>
            {x.reg}
          </option>
        ))}
      </select>
      <select className="select field-border select-sm h-9 w-36 rounded-full" value={type} onChange={(e) => setType(e.target.value as EventType)} aria-label="Filter by type">
        <option value="">All types</option>
        <option value="lesson">Lessons</option>
        <option value="theory">Theory</option>
        <option value="written">Written exams</option>
        <option value="trial">Trials</option>
        <option value="medical">Medicals</option>
      </select>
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
      <div className="mb-4 grid grid-cols-2 gap-2 lg:hidden">
        <select className="select field-border h-11 rounded-xl" value={ins} onChange={(e) => setIns(e.target.value)} aria-label="Filter by instructor">
          <option value="">All instructors</option>
          {instructors.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
        <select className="select field-border h-11 rounded-xl" value={veh} onChange={(e) => setVeh(e.target.value)} aria-label="Filter by vehicle">
          <option value="">All vehicles</option>
          {vehicles.map((x) => (
            <option key={x.id} value={x.id}>
              {x.reg}
            </option>
          ))}
        </select>
      </div>
      <CalendarView events={shown} onSelect={setSel} extra={Filters} subtitle={(ev) => (ev.type === "lesson" ? `${name(ev.studentId)} · ${data.vehicles.find((x) => x.id === ev.vehicleId)?.reg ?? ""}` : ev.note)} />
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
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Student</span>
            <select className="select field-border h-12" value={form.enrolmentId} onChange={(e) => (setForm((f) => ({ ...f, enrolmentId: e.target.value, instructorId: "", vehicleId: "" })), setProblems([]))}>
              {training.map((e) => {
                const p = data.packages.find((x) => x.id === e.packageId)!;
                return (
                  <option key={e.id} value={e.id}>
                    {name(e.studentId)} — {CLASS_LABEL[p.cls]} ({p.transmission})
                  </option>
                );
              })}
            </select>
          </label>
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
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Instructor</span>
              <select className="select field-border h-12" value={insId} onChange={(e) => (setForm((f) => ({ ...f, instructorId: e.target.value })), setProblems([]))}>
                {instructors.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Vehicle</span>
              <select className="select field-border h-12" value={vehId} onChange={(e) => (setForm((f) => ({ ...f, vehicleId: e.target.value })), setProblems([]))}>
                {vehOptions.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.model} · {x.reg}
                    {x.status === "maintenance" ? " (maintenance)" : ""}
                  </option>
                ))}
              </select>
            </label>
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
