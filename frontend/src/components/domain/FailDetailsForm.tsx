"use client";
import { CalendarClock, Check, TriangleAlert } from "lucide-react";
import { LICENCE_RULES, SKILL_KEYS, retakeState } from "@/lib/rules";
import { addDays, isoDay } from "@/lib/dates";
import { SKILL_LABEL, cn, fmtDate, rs } from "@/lib/format";
import type { Enrolment, FailDetails } from "@/lib/types";

/**
 * Recording a failed written test or trial: what it means for the student (re-sit date, attempts
 * left, the DMT fee) and, for a trial, what the examiner faulted, for the refresher lessons.
 */
export function FailDetailsForm({ enrolment, test, on, value, onChange }: { enrolment: Enrolment; test: "written" | "trial"; on: string; value: FailDetails; onChange: (v: FailDetails) => void }) {
  // The state after this fail is recorded.
  const before = retakeState(enrolment, test);
  const fails = before.fails + 1;
  const left = Math.max(0, before.allowed - fails);
  const last = left === 0;
  const wait = test === "written" ? LICENCE_RULES.writtenRetakeWaitDays : LICENCE_RULES.trialRetakeWaitDays;
  const from = isoDay(addDays(new Date(`${on}T00:00:00`), wait));
  const toggle = (k: (typeof SKILL_KEYS)[number]) => onChange({ ...value, faults: value.faults.includes(k) ? value.faults.filter((x) => x !== k) : [...value.faults, k] });

  return (
    <div className="space-y-5">
      {last ? (
        <p className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-base-content">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <span>
            <span className="font-semibold">Last attempt on this application</span> (attempt {fails} of {before.allowed}). For another {test === "written" ? "written test" : "trial"}, the student needs a new DMT application.
          </span>
        </p>
      ) : (
        <dl className="grid grid-cols-3 gap-2 text-sm">
          {[
            ["Re-sit from", fmtDate(`${from}T00:00:00`)],
            ["Attempts left", `${left} of ${before.allowed}`],
            ["DMT re-sit fee", rs(before.fee)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-base-200 px-3 py-2.5">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="font-semibold tnum">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {test === "trial" && (
        <fieldset>
          <legend className="text-sm font-medium">What went wrong?</legend>
          <p className="mt-0.5 text-xs text-muted">From the examiner&apos;s sheet. Instructors focus the refresher lessons on these.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {SKILL_KEYS.map((k) => {
              const on = value.faults.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(k)}
                  className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors", on ? "border-[#161a2b] bg-[#161a2b] font-semibold text-white dark:border-primary dark:bg-primary dark:text-[#0e111b]" : "border-base-300 hover:bg-base-200")}
                >
                  {on && <Check className="size-3.5" aria-hidden />}
                  {SKILL_LABEL[k]}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">{test === "trial" ? "Examiner's note (optional)" : "Note (optional)"}</span>
        <textarea
          className="textarea field-border min-h-20 w-full rounded-xl text-sm"
          maxLength={300}
          placeholder={test === "trial" ? "e.g. Rolled back on the hill start" : "e.g. Revise road signs before the re-sit"}
          value={value.note}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
        />
      </label>

      {!last && (
        <p className="flex items-start gap-2 text-xs text-muted">
          <CalendarClock className="mt-px size-3.5 shrink-0" aria-hidden />
          The student gets an SMS with the re-sit date. The re-sit can be booked from that day.
        </p>
      )}
    </div>
  );
}
