"use client";
import { useState } from "react";
import { Car, GraduationCap, IdCard, Languages, MapPin, Pencil, Phone, Plus, UserMinus } from "lucide-react";
import { useSchoolView } from "@/lib/hooks";
import type { Instructor } from "@/lib/types";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InstructorDialog } from "./InstructorDialog";
import { Card, EmptyState, PageHeader } from "@/components/domain/portal";
import { PersonAvatar, Stars } from "@/components/ui/Brand";
import { LOCALE_LABEL } from "@/lib/i18n";
import { daysBetween, isoDay, sameDay } from "@/lib/dates";
import { attempt } from "@/lib/data/attempt";
import { decideLeave, removeInstructor } from "@/lib/data/owner";
import { toast } from "@/components/ui/Toast";
import { CLASS_LABEL, cn, fmtDate } from "@/lib/format";

export default function InstructorsPage() {
  const { data, instructors, events, enrolments } = useSchoolView();
  const now = new Date();
  // api mode: leave requests waiting for a decision (the instructor app sends them).
  const pending = (data.leave ?? []).filter((l) => l.status === "requested");
  // `n` remounts the form on every open, so it starts from the instructor's current values.
  const [dialog, setDialog] = useState<{ open: boolean; instructor?: Instructor; n: number }>({ open: false, n: 0 });
  const openDialog = (instructor?: Instructor) => setDialog((d) => ({ open: true, instructor, n: d.n + 1 }));
  const [removing, setRemoving] = useState<Instructor | null>(null);
  const lessonsOn = (instructorId: string, day: string) =>
    events.filter((e) => e.instructorId === instructorId && e.type === "lesson" && e.status === "scheduled" && isoDay(e.start) === day).length;
  return (
    <>
      <PageHeader
        eyebrow={`${instructors.length} instructors`}
        title="Instructors"
        sub="Licences are checked before every booking; expired licences block new lessons."
        actions={
          <button className="btn btn-primary h-11 rounded-xl" onClick={() => openDialog()}>
            <Plus className="size-4" aria-hidden /> Add instructor
          </button>
        }
      />
      {pending.length > 0 && (
        <Card title="Leave requests" className="mb-5">
          <ul className="divide-y divide-base-300">
            {pending.map((l) => {
              const ins = instructors.find((i) => i.id === l.instructorId);
              const booked = lessonsOn(l.instructorId, l.date);
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                  <PersonAvatar name={ins?.name ?? "Instructor"} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{ins?.name}</p>
                    <p className="text-sm text-muted">
                      {fmtDate(l.date, { weekday: "short", day: "numeric", month: "short" })}
                      {l.reason && `, ${l.reason}`}
                      {booked > 0 && <span className="text-warning">, {booked} lesson{booked === 1 ? "" : "s"} booked</span>}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      className="btn btn-text btn-sm h-9 rounded-lg"
                      onClick={async () => (await attempt(() => decideLeave(l.id, false), "Couldn't save")) && toast("Leave declined", `${ins?.name.split(" ")[0]} has been told.`, "info")}
                    >
                      Decline
                    </button>
                    <button
                      className="btn btn-primary btn-sm h-9 rounded-lg"
                      onClick={async () =>
                        (await attempt(() => decideLeave(l.id, true), "Couldn't save")) &&
                        toast("Leave approved", booked > 0 ? `Move the ${booked} lesson${booked === 1 ? "" : "s"} already booked that day.` : "No new lessons can be booked with them that day.")
                      }
                    >
                      Approve
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {instructors.length === 0 && (
        <EmptyState
          icon={GraduationCap}
          title="No instructors yet"
          action={
            <button className="btn btn-primary h-11 rounded-xl" onClick={() => openDialog()}>
              <Plus className="size-4" aria-hidden /> Add instructor
            </button>
          }
        >
          Add the people who teach. Learners are matched to them, and lessons are booked around their hours and leave.
        </EmptyState>
      )}
      {/* Three across on laptops so the cards have room; four only on wide screens. */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {instructors.map((i) => {
          const today = events.filter((e) => e.instructorId === i.id && sameDay(e.start, now) && e.status !== "cancelled").length;
          const students = enrolments.filter((e) => e.instructorId === i.id && e.status === "active").length;
          const days = daysBetween(now, i.licenceExpiry);
          const branch = data.branches.find((b) => b.id === i.branchId)?.name;
          return (
            // Column layout with the actions pinned to the bottom, so every card's buttons line up.
            <Card key={i.id} className="flex h-full flex-col">
              <div className="flex items-center gap-3">
                <PersonAvatar name={i.name} size="lg" />
                <div className="min-w-0">
                  <p className="truncate font-semibold" title={i.name}>
                    {i.name}
                  </p>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <Stars value={i.rating} />
                    <span className="text-xs text-muted tnum">{i.rating > 0 ? i.rating.toFixed(1) : "New"}</span>
                  </div>
                </div>
              </div>

              <dl className="mt-5 grid grid-cols-2 divide-x divide-base-300 rounded-xl border border-base-300">
                {[
                  ["Today", today, today === 1 ? "lesson" : "lessons"],
                  ["Students", students, "active"],
                ].map(([k, v, unit]) => (
                  <div key={k} className="px-3.5 py-2.5">
                    <dt className="text-xs text-muted">{k}</dt>
                    <dd className="mt-0.5 flex items-baseline gap-1.5">
                      <span className="font-heading text-xl font-extrabold leading-none tnum">{v}</span>
                      <span className="text-xs text-muted">{unit}</span>
                    </dd>
                  </div>
                ))}
              </dl>

              <dl className="mt-5 space-y-3 text-sm">
                <div className="flex items-start gap-3">
                  <dt className="mt-0.5 shrink-0 text-muted">
                    <Car className="size-4" aria-hidden />
                    <span className="sr-only">Teaches</span>
                  </dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {i.classes.map((c) => (
                      <span key={c} className="rounded-full bg-base-200 dark:bg-base-300 px-2.5 py-0.5 text-xs font-medium">
                        {CLASS_LABEL[c]}
                      </span>
                    ))}
                  </dd>
                </div>
                <div className="flex items-start gap-3">
                  <dt className="mt-0.5 shrink-0 text-muted">
                    <Languages className="size-4" aria-hidden />
                    <span className="sr-only">Languages</span>
                  </dt>
                  <dd>{i.languages.map((l) => LOCALE_LABEL[l]).join(", ")}</dd>
                </div>
                <div className="flex items-start gap-3">
                  <dt className="mt-0.5 shrink-0 text-muted">
                    <MapPin className="size-4" aria-hidden />
                    <span className="sr-only">Branch</span>
                  </dt>
                  <dd className="min-w-0">{branch}</dd>
                </div>
                {i.phone && (
                  <div className="flex items-start gap-3">
                    <dt className="mt-0.5 shrink-0 text-muted">
                      <Phone className="size-4" aria-hidden />
                      <span className="sr-only">Mobile</span>
                    </dt>
                    <dd className="whitespace-nowrap tnum">{i.phone}</dd>
                  </div>
                )}
                <div className="flex items-start gap-3">
                  <dt className="mt-0.5 shrink-0 text-muted">
                    <IdCard className="size-4" aria-hidden />
                    <span className="sr-only">DMT licence</span>
                  </dt>
                  <dd className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <span className="font-mono text-xs tracking-wide">{i.licenceNo}</span>
                      {days < 90 && (
                        <span className={cn("rounded-full px-3 py-1 text-xs font-semibold leading-none", days < 0 ? "bg-error text-error-content" : "bg-warning text-warning-content")}>
                          {days < 0 ? "Expired" : "Expires soon"}
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-xs text-muted">Valid to {fmtDate(i.licenceExpiry)}</span>
                  </dd>
                </div>
              </dl>

              <div className="min-h-5 flex-1" aria-hidden />
              <div className="flex gap-2 border-t border-base-300 pt-4">
                <button className="btn btn-sm h-10 flex-1 rounded-xl border-base-300 bg-base-100" onClick={() => openDialog(i)} aria-label={`Edit ${i.name}`}>
                  <Pencil className="size-4" aria-hidden /> Edit
                </button>
                <button className="btn btn-text btn-sm h-10 rounded-xl text-error" onClick={() => setRemoving(i)} aria-label={`Remove ${i.name}`}>
                  <UserMinus className="size-4" aria-hidden /> Remove
                </button>
              </div>
            </Card>
          );
        })}
      </div>
      <InstructorDialog key={dialog.n} open={dialog.open} instructor={dialog.instructor} onClose={() => setDialog((d) => ({ ...d, open: false }))} />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.name ?? ""} from the roster?`}
        description="They leave your public profile and can no longer sign in. Move their students and upcoming lessons to another instructor first."
        confirmLabel="Remove"
        onConfirm={async () => {
          const who = removing!;
          if (await attempt(() => removeInstructor(who.id), "Couldn't remove")) toast("Instructor removed", `${who.name} is off the roster.`, "info");
        }}
      />
    </>
  );
}
