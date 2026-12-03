"use client";
import { CalendarCheck } from "lucide-react";
import { Field, Required, describedBy } from "@/components/ui/Field";
import { CATEGORY } from "@/lib/licence";
import { LICENCE_RULES, heavyEligibleFrom, type FieldErrors } from "@/lib/rules";
import { isoDay } from "@/lib/dates";
import { cn, fmtDate } from "@/lib/format";
import type { PriorLicence } from "@/lib/types";
import { CategoryIcon } from "./CategoryIcon";

/**
 * Heavy vehicle enrolment "Your current licence": the light licence held (B or B1) and its issue date,
 * read from the back of the licence card (column 10). Shows when the applicant can join.
 */
export function PriorLicenceFields({
  value,
  onChange,
  errors = {},
  audience = "learner",
  idPrefix = "prior",
}: {
  value: PriorLicence;
  onChange: (patch: Partial<PriorLicence>) => void;
  errors?: FieldErrors<PriorLicence>;
  audience?: "learner" | "desk";
  idPrefix?: string;
}) {
  const you = audience === "learner";
  const today = isoDay(new Date());
  const from = heavyEligibleFrom(value);
  const ready = !!from && isoDay(from) <= today && !errors.date;
  const dateId = `${idPrefix}-date`;

  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-medium">
        {you ? "Your current licence" : "Their current licence"}
        <Required />
      </legend>
      <p className="mt-0.5 text-xs text-muted">
        Heavy vehicle courses need a car or three-wheeler licence held for {LICENCE_RULES.heavyPriorLicenceYears} years.
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Licence class held" aria-describedby={errors.category ? `${idPrefix}-cat-err` : undefined}>
        {(["B", "B1"] as const).map((c) => {
          const on = value.category === c;
          return (
            <label
              key={c}
              className={cn(
                "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-base-content",
                on ? "border-[#161a2b] bg-base-200 dark:border-primary" : "border-base-300 hover:bg-base-200/60",
              )}
            >
              <input type="radio" name={`${idPrefix}-category`} value={c} checked={on} onChange={() => onChange({ category: c })} className="sr-only" />
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors", on ? "bg-[#161a2b] text-primary dark:bg-primary dark:text-[#0e111b]" : "bg-base-200 text-base-content")}>
                <CategoryIcon code={c} className="size-[1.1rem]" />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block font-heading text-sm font-extrabold">{c}</span>
                <span className="block text-xs leading-snug text-muted">{CATEGORY[c].name}</span>
              </span>
            </label>
          );
        })}
      </div>
      {errors.category && (
        <p id={`${idPrefix}-cat-err`} className="mt-2 text-sm text-error">
          {errors.category}
        </p>
      )}

      <div className="mt-4 grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <Field required label="Date of issue for that class" id={dateId} error={errors.date} hint={you ? "Column 10 on the back of your licence card." : "Column 10 on the back of the licence card."}>
          <input
            id={dateId}
            type="date"
            max={today}
            className="input field-border h-12"
            value={value.date}
            onChange={(e) => onChange({ date: e.target.value })}
            aria-invalid={!!errors.date || undefined}
            aria-describedby={describedBy(dateId, errors.date)}
          />
        </Field>
        {/* Where to find it: the row on the card, issue date highlighted */}
        <div className="rounded-xl border border-dashed border-base-300 p-3" aria-hidden>
          <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-wide text-muted">Back of the card</p>
          <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1fr)] overflow-hidden rounded-lg border border-base-300 text-center text-[0.7rem] tnum">
            <span className="border-b border-r border-base-300 py-1 text-muted">9.</span>
            <span className="border-b border-r border-base-300 bg-primary py-1 font-bold text-[#161a2b]">10.</span>
            <span className="border-b border-base-300 py-1 text-muted">11.</span>
            <span className="flex items-center justify-center gap-1 border-r border-base-300 py-1.5 font-semibold">
              {value.category || "B"}
              <CategoryIcon code={value.category || "B"} className="size-3" />
            </span>
            <span className="border-r border-base-300 py-1.5 font-semibold ring-2 ring-inset ring-primary">{value.date ? value.date.split("-").reverse().join(".") : "31.03.2022"}</span>
            <span className="py-1.5 text-muted">expiry</span>
          </div>
        </div>
      </div>

      {ready && from && (
        <p className="mt-4 flex items-start gap-2.5 rounded-xl bg-base-200 px-4 py-3 text-sm text-base-content">
          <CalendarCheck className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
          <span>
            Held long enough since <span className="font-semibold tnum">{fmtDate(from)}</span>. {you ? "You" : "They"} can join this course.
          </span>
        </p>
      )}
    </fieldset>
  );
}
