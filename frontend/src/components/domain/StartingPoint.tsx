"use client";
import { CalendarClock, Car, FileCheck2, Flag, Stethoscope } from "lucide-react";
import { Field, describedBy } from "@/components/ui/Field";
import { START_STAGES, startNeeds, startOutlook, type FieldErrors } from "@/lib/rules";
import { isoDay } from "@/lib/dates";
import { cn, fmtDate } from "@/lib/format";
import type { StartPoint, StartStage } from "@/lib/types";

type Audience = "learner" | "desk";

/** What the student starts with, for summaries ("Starting at"). */
export const START_LABEL: Record<StartStage, string> = {
  medical: "The medical",
  written: "Written test",
  training: "Practical lessons",
  trial: "The DMT trial",
};

/** Same icons as the calendar's medical, written test, lesson and trial events. */
const OPTIONS: Record<StartStage, { icon: typeof Car; title: Record<Audience, string>; line: Record<Audience, string> }> = {
  medical: {
    icon: Stethoscope,
    title: { learner: "From the beginning", desk: "From the beginning" },
    line: { learner: "Medical, written test, lessons, then the trial", desk: "Medical, written test, lessons, then the trial" },
  },
  written: {
    icon: FileCheck2,
    title: { learner: "Medical done", desk: "Medical done" },
    line: { learner: "Next is the DMT written test", desk: "Next is the DMT written test" },
  },
  training: {
    icon: Car,
    title: { learner: "I have my learner's permit", desk: "Has a learner's permit" },
    line: { learner: "Written test passed, ready for lessons", desk: "Written test passed, ready for lessons" },
  },
  trial: {
    icon: Flag,
    title: { learner: "Just the trial", desk: "Just the trial" },
    line: { learner: "Trained already, I need the school for the trial", desk: "Trained already, needs the school for the trial" },
  },
};

/** The four steps the journey strip on each option shows. */
const STRIP = ["Medical", "Written", "Lessons", "Trial"];

/**
 * Stage-wise registration: "Where are you in the licence process?" (online enrolment and the walk-in
 * desk). Phones: stacked rows; from `sm`: 2 × 2. The dates a later start needs open underneath.
 */
export function StartingPoint({
  value,
  onChange,
  errors = {},
  dob,
  audience = "learner",
  idPrefix = "start",
  legend,
  heavy,
}: {
  value: StartPoint;
  onChange: (patch: Partial<StartPoint>) => void;
  errors?: FieldErrors<StartPoint>;
  /** yyyy-mm-dd when known: the earliest trial date also waits for the 18th birthday. */
  dob?: string;
  audience?: Audience;
  idPrefix?: string;
  legend: string;
  /** A lorry or bus course: the trial waits for the heavy licence age. */
  heavy?: boolean;
}) {
  const needs = startNeeds(value.startStage);
  const outlook = startOutlook(value, dob, heavy);
  const today = isoDay(new Date());
  const you = audience === "learner";
  const dateInput = (key: "medicalDate" | "permitDate") => {
    const id = `${idPrefix}-${key}`;
    return {
      id,
      type: "date",
      max: today,
      className: "input field-border h-12",
      value: value[key],
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ [key]: e.target.value }),
      "aria-invalid": !!errors[key] || undefined,
      "aria-describedby": describedBy(id, errors[key]),
    };
  };

  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-describedby={errors.startStage ? `${idPrefix}-stage-err` : undefined}>
        {START_STAGES.map((stage, at) => {
          const o = OPTIONS[stage];
          const on = value.startStage === stage;
          return (
            <label
              key={stage}
              className={cn(
                "flex cursor-pointer items-start gap-3.5 rounded-2xl border p-4 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-base-content",
                on ? "border-[#161a2b] bg-base-200 dark:border-primary" : "border-base-300 hover:bg-base-200/60",
              )}
            >
              <input type="radio" name={`${idPrefix}-stage`} value={stage} checked={on} onChange={() => onChange({ startStage: stage })} className="sr-only" />
              <span
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors",
                  on ? "bg-[#161a2b] text-primary dark:bg-primary dark:text-[#0e111b]" : "bg-base-200 text-base-content",
                )}
              >
                <o.icon className={cn("size-5", on && "icon-pop")} aria-hidden />
              </span>
              <span className="min-w-0 flex-1 pt-0.5">
                <span className="block text-sm font-semibold leading-snug">{o.title[audience]}</span>
                <span className="mt-1 block text-xs leading-relaxed text-muted">{o.line[audience]}</span>
                {/* Where this option joins the journey: done before (muted), starts here (yellow), still to come (grey) */}
                <span className="mt-3 flex gap-1" aria-hidden>
                  {STRIP.map((s, i) => (
                    <span key={s} title={s} className={cn("h-1 flex-1 rounded-full", i < at ? "bg-muted" : i === at ? "bg-primary" : "bg-base-300")} />
                  ))}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {errors.startStage && (
        <p id={`${idPrefix}-stage-err`} className="mt-3 text-sm text-error">
          {errors.startStage}
        </p>
      )}

      {/* Dates the chosen start needs. inert while closed so hidden inputs can't take focus. */}
      <div className={cn("expand", needs.medical && "is-open")} inert={!needs.medical}>
        <div>
          <div className="grid grid-cols-1 gap-x-4 gap-y-5 pt-6 sm:grid-cols-2">
            {needs.permit && (
              <Field required label="Date on the learner's permit" id={`${idPrefix}-permitDate`} error={errors.permitDate} hint={you ? "The issue date printed on your permit." : "The issue date printed on the permit."}>
                <input {...dateInput("permitDate")} />
              </Field>
            )}
            <Field
              required={!needs.permit}
              label={needs.permit ? "Date of the medical (optional)" : "Date of the medical"}
              id={`${idPrefix}-medicalDate`}
              error={errors.medicalDate}
              hint={needs.permit ? "Leave it blank if you don't have it to hand." : you ? "As on your NTMI medical certificate." : "As on the NTMI medical certificate."}
            >
              <input {...dateInput("medicalDate")} />
            </Field>
          </div>
          {outlook && !errors.medicalDate && !errors.permitDate && (
            <p className="mt-5 flex items-start gap-2.5 rounded-xl bg-base-200 px-4 py-3.5 text-sm text-base-content">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
              <span>
                {outlook.medicalValidUntil && <>Medical valid until <span className="font-semibold tnum">{fmtDate(outlook.medicalValidUntil)}</span>. Register for the written test before then.</>}
                {outlook.permitValidUntil && (
                  <>
                    Permit valid until <span className="whitespace-nowrap font-semibold tnum">{fmtDate(outlook.permitValidUntil)}</span>
                    {outlook.earliestTrial && outlook.earliestTrial > new Date() ? (
                      <>
                        {", "}trial possible from <span className="whitespace-nowrap font-semibold tnum">{fmtDate(outlook.earliestTrial)}</span>
                      </>
                    ) : (
                      <>, and the trial can be booked now</>
                    )}
                    .
                  </>
                )}
              </span>
            </p>
          )}
        </div>
      </div>
    </fieldset>
  );
}
