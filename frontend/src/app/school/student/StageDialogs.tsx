"use client";
import { useState } from "react";
import { ArrowLeft, CalendarPlus, Check, ThumbsDown, ThumbsUp } from "lucide-react";
import { FailDetailsForm } from "@/components/domain/FailDetailsForm";
import { Dialog } from "@/components/ui/Dialog";
import { Field, describedBy } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { EventRow } from "@/components/domain/portal";
import { attemptForm } from "@/lib/data/attempt";
import { useDemo } from "@/lib/store";
import { LICENCE_RULES, retakeProblem, retakeState } from "@/lib/rules";
import { addDays, addMonths, isoDay } from "@/lib/dates";
import { fmtDate } from "@/lib/format";
import type { CalEvent, Enrolment, FailDetails } from "@/lib/types";

const local = (d: string) => new Date(`${d}T00:00:00`);

/**
 * Student file "Record medical": on its booked calendar entry (from that day), or with the date it was
 * done. The student moves on to the written test.
 */
export function RecordMedicalDialog({ open, onClose, enrolment, exam, onBook }: { open: boolean; onClose: () => void; enrolment: Enrolment; exam?: CalEvent; onBook: () => void }) {
  const record = useDemo((s) => s.recordMedical);
  const today = isoDay(new Date());
  const earliest = isoDay(addMonths(new Date(), -LICENCE_RULES.medicalValidMonths));
  const [on, setOn] = useState(exam ? isoDay(exam.start) : today);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!exam) {
      if (!on) return setError("Enter the date of the medical.");
      if (on > today) return setError("The medical date can't be in the future.");
      if (on < earliest) return setError(`A medical is valid for ${LICENCE_RULES.medicalValidMonths} months, so that one has expired. Book a new medical.`);
    }
    setBusy(true);
    const ok = await attemptForm(() => record(enrolment.id, on, exam?.id), (_f, m) => setError(m), "Couldn't record the medical");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast("Medical recorded", `Done on ${fmtDate(local(on))}. Next: the DMT written test.`);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="Record the medical"
      description={exam ? "The student moves on to the written test." : "The date on the NTMI medical certificate."}
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={save} disabled={busy}>
            {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <Check className="size-4" aria-hidden />}
            Medical done
          </button>
        </div>
      }
    >
      {exam ? (
        <EventRow ev={exam} showDay />
      ) : (
        <div className="space-y-4">
          <Field required label="Date of the medical" id="rec-medical-on" error={error} hint={`Within the last ${LICENCE_RULES.medicalValidMonths} months.`}>
            <input
              id="rec-medical-on"
              type="date"
              data-autofocus
              className="input field-border h-12"
              min={earliest}
              max={today}
              value={on}
              aria-invalid={!!error || undefined}
              aria-describedby={describedBy("rec-medical-on", error)}
              onChange={(e) => (setOn(e.target.value), setError(undefined))}
            />
          </Field>
          <BookInstead what="medical" onBook={onBook} />
        </div>
      )}
      {exam && error && <p className="mt-3 text-sm text-error">{error}</p>}
    </Dialog>
  );
}

/**
 * Student file "Record written test result" / "Record trial result": on the booked calendar entry
 * (its date), or with the date it was taken. A pass moves the student on, dated that day.
 */
export function RecordResultDialog({
  open,
  onClose,
  enrolment,
  test,
  exam,
  minDate,
  onBook,
}: {
  open: boolean;
  onClose: () => void;
  enrolment: Enrolment;
  test: "written" | "trial";
  exam?: CalEvent;
  /** yyyy-mm-dd: the medical (written test) or the earliest trial date. */
  minDate?: string;
  onBook: () => void;
}) {
  const onExam = useDemo((s) => s.recordExamResult);
  const onDate = useDemo((s) => s.recordTestResult);
  const today = isoDay(new Date());
  const [on, setOn] = useState(exam ? isoDay(exam.start) : today);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<"pass" | "fail" | null>(null);
  // "Failed" first opens the fail details (re-sit date, attempts left, what went wrong).
  const [failing, setFailing] = useState(false);
  const [fail, setFail] = useState<FailDetails>({ faults: [], note: "" });
  const name = test === "written" ? "written test" : "trial";

  const check = () => {
    if (exam) return true;
    if (!on) return (setError(`Enter the date of the ${name}.`), false);
    if (on > today) return (setError(`The ${name} date can't be in the future.`), false);
    if (minDate && on < minDate) return (setError(test === "written" ? `The written test can't be before the medical (${fmtDate(local(minDate))}).` : `The trial can't be before ${fmtDate(local(minDate))}, the earliest trial date.`), false);
    // Without a calendar entry, the re-sit rules are checked here (the API checks them too).
    const problem = retakeProblem(enrolment, test, on);
    if (problem) return (setError(problem), false);
    return true;
  };

  const save = async (passed: boolean) => {
    if (!check()) return;
    setBusy(passed ? "pass" : "fail");
    const ok = await attemptForm(() => (exam ? onExam(exam.id, passed, passed ? undefined : fail) : onDate(enrolment.id, test, passed, on, passed ? undefined : fail)), (_f, m) => setError(m), "Couldn't record the result");
    setBusy(null);
    if (!ok) return;
    onClose();
    const day = fmtDate(local(on));
    if (!passed) {
      const r = retakeState(enrolment, test);
      const wait = test === "written" ? LICENCE_RULES.writtenRetakeWaitDays : LICENCE_RULES.trialRetakeWaitDays;
      toast(test === "written" ? "Written test fail recorded" : "Trial fail recorded", r.fails + 1 >= r.allowed ? "That was the last attempt on this application." : `The student can re-sit from ${fmtDate(addDays(local(on), wait))}. They've been sent an SMS.`, "info");
    }
    else if (test === "written") toast("Written test passed", `Learner's permit from ${day}.`);
    else toast("Licence recorded", `Passed the trial on ${day}.`);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={test === "written" ? "Written test result" : "Trial result"}
      description={failing ? `Not passed on ${fmtDate(local(on))}. What happens next:` : test === "written" ? "A pass issues the learner's permit on the test day." : "A pass records the licence on the trial day."}
      footer={
        failing ? (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <button className="btn h-11 rounded-xl border-base-300 bg-base-100" disabled={!!busy} onClick={() => setFailing(false)}>
              <ArrowLeft className="size-4" aria-hidden /> Back
            </button>
            <button className="btn btn-secondary h-11 rounded-xl px-6" disabled={!!busy} onClick={() => save(false)}>
              {busy === "fail" ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <ThumbsDown className="size-4" aria-hidden />} Record fail
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <button className="btn h-11 rounded-xl border-base-300 bg-base-100" disabled={!!busy} onClick={() => check() && setFailing(true)}>
            {busy === "fail" ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <ThumbsDown className="size-4" aria-hidden />} Failed
          </button>
          <button className="btn btn-secondary h-11 rounded-xl px-6" disabled={!!busy} onClick={() => save(true)}>
            {busy === "pass" ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <ThumbsUp className="size-4" aria-hidden />} Passed
          </button>
        </div>
        )
      }
    >
      {failing ? (
        <FailDetailsForm enrolment={enrolment} test={test} on={on} value={fail} onChange={setFail} />
      ) : exam ? (
        <EventRow ev={exam} showDay />
      ) : (
        <div className="space-y-4">
          <Field required label={`Date of the ${name}`} id="rec-result-on" error={error}>
            <input
              id="rec-result-on"
              type="date"
              data-autofocus
              className="input field-border h-12"
              min={minDate}
              max={today}
              value={on}
              aria-invalid={!!error || undefined}
              aria-describedby={describedBy("rec-result-on", error)}
              onChange={(e) => (setOn(e.target.value), setError(undefined))}
            />
          </Field>
          <BookInstead what={name} onBook={onBook} />
        </div>
      )}
      {exam && error && <p className="mt-3 text-sm text-error">{error}</p>}
    </Dialog>
  );
}

/** Not happened yet? Book it instead, so the result can be recorded on its day. */
function BookInstead({ what, onBook }: { what: string; onBook: () => void }) {
  return (
    <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-base-200 px-4 py-3 text-sm text-base-content">
      <span>Not taken yet? Book the {what} instead.</span>
      <button type="button" className="btn btn-sm h-9 rounded-lg border-base-300 bg-base-100" onClick={onBook}>
        <CalendarPlus className="size-4" aria-hidden /> Book
      </button>
    </p>
  );
}
