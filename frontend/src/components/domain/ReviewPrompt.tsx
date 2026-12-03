"use client";
import { useState } from "react";
import { Star, X } from "lucide-react";
import { Field } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { attemptForm } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";
import { reviewSchool } from "@/lib/data/me";
import { useIsGuardian } from "./GuardianGate";
import { cn } from "@/lib/format";
import type { CalEvent, Enrolment, Review, School } from "@/lib/types";

/** Ask once the learner has had a few lessons (or finished), not after the first one. */
const MIN_LESSONS = 3;
/** "Not now" keeps the prompt away for this long, per course. */
const SNOOZE_DAYS = 30;
const snoozeKey = (enrolmentId: string) => `drivehub-review-snooze-${enrolmentId}`;

/** Per-browser convenience only: storage may be unavailable (private mode), in which case we just ask again later. */
function snoozedUntil(enrolmentId: string): number {
  try {
    return Number(localStorage.getItem(snoozeKey(enrolmentId)) ?? 0);
  } catch {
    return 0;
  }
}

function snooze(enrolmentId: string) {
  try {
    localStorage.setItem(snoozeKey(enrolmentId), String(Date.now() + SNOOZE_DAYS * 86_400_000));
  } catch {
    // ignore: the prompt is hidden for this visit anyway
  }
}

/**
 * Student home "How is <school>?": a single quiet row with stars. Tapping a star opens the text box.
 * Shown after {@link MIN_LESSONS} completed lessons (or a finished course), once per course, and
 * "Not now" hides it for {@link SNOOZE_DAYS} days.
 */
export function ReviewPrompt({ enrolments, events, reviews, schools }: { enrolments: Enrolment[]; events: CalEvent[]; reviews: Review[]; schools: School[] }) {
  const guardian = useIsGuardian();
  const [hidden, setHidden] = useState(false);
  const [now] = useState(() => Date.now());
  const reviewed = new Set(reviews.map((r) => r.enrolmentId).filter(Boolean));
  const due = enrolments.find(
    (e) =>
      e.status !== "cancelled" &&
      !reviewed.has(e.id) &&
      snoozedUntil(e.id) < now &&
      (e.status === "completed" || events.filter((ev) => ev.enrolmentId === e.id && ev.type === "lesson" && ev.status === "completed").length >= MIN_LESSONS),
  );
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  if (!USE_API || guardian || !due || hidden) return null;
  const school = schools.find((s) => s.id === due.schoolId);

  const notNow = () => {
    snooze(due.id);
    setHidden(true);
  };

  const submit = async () => {
    if (text.trim().length < 10) return setError("Write a sentence or two (at least 10 characters).");
    setBusy(true);
    const ok = await attemptForm(() => reviewSchool(due.id, rating, text.trim()), (_f, m) => setError(m), "Couldn't post your review");
    setBusy(false);
    if (!ok) return;
    setHidden(true);
    toast("Thanks for your review", "It's on the school's page now.");
  };

  return (
    <section className="card-surface mb-5 p-4 sm:px-5" aria-label="Review your school">
      {/* Phones: the question with the close button, then the stars on their own row. Tablets up: one row. */}
      <div className="flex items-start gap-2 sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <p className="min-w-0 text-sm leading-snug sm:flex-1">
            <span className="block font-semibold sm:inline">How is {school?.name ?? "your school"}?</span>{" "}
            <span className="text-muted">Rate it to help other learners choose.</span>
          </p>
          <div className="-ml-2 flex items-center sm:ml-0" role="radiogroup" aria-label="Stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} star${n === 1 ? "" : "s"}`}
                onClick={() => setRating(n)}
                className="flex size-11 items-center justify-center rounded-lg transition-colors hover:bg-base-200 sm:size-9"
              >
                <Star className={cn("size-6 sm:size-5", n <= rating ? "fill-primary text-primary" : "text-base-300")} aria-hidden />
              </button>
            ))}
          </div>
        </div>
        <button className="btn btn-text btn-sm -mr-1 -mt-1 shrink-0 rounded-lg text-muted sm:m-0" onClick={notNow} aria-label="Not now">
          <X className="size-4" aria-hidden /> <span className="hidden sm:inline">Not now</span>
        </button>
      </div>
      {rating > 0 && (
        <div className="mt-3 border-t border-base-300 pt-3">
          <Field required label="What was it like?" id="rv-text" error={error} hint="Shown with your first name and initial.">
            <textarea id="rv-text" autoFocus className="textarea field-border min-h-20 w-full" maxLength={1000} value={text} onChange={(e) => (setText(e.target.value), setError(undefined))} />
          </Field>
          <div className="mt-3 flex justify-end gap-2">
            <button className="btn btn-text h-10 rounded-xl" onClick={() => (setRating(0), setText(""), setError(undefined))}>
              Cancel
            </button>
            <button className="btn btn-primary h-10 rounded-xl px-5" onClick={submit} disabled={busy}>
              {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
              Post review
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
