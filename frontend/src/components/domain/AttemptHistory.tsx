import { FileCheck2, Flag, RotateCcw } from "lucide-react";
import { SKILL_LABEL, cn, fmtDate } from "@/lib/format";
import type { Enrolment } from "@/lib/types";

/** Written tests and trials sat (oldest first), with faults and notes, and new DMT applications. */
export function AttemptHistory({ enrolment, className }: { enrolment: Pick<Enrolment, "attempts" | "reapplied">; className?: string }) {
  const items = [
    ...(enrolment.attempts ?? []).map((a, i) => ({ kind: "attempt" as const, on: a.on, i, a })),
    ...(enrolment.reapplied ?? []).map((r, i) => ({ kind: "reapply" as const, on: r.on, i, r })),
  ].sort((x, y) => x.on.localeCompare(y.on) || (x.kind === "reapply" ? 1 : -1));
  if (!items.length) return null;
  const nth: Record<string, number> = {};
  return (
    <ol className={cn("space-y-2", className)}>
      {items.map((it) => {
        if (it.kind === "reapply")
          return (
            <li key={`r${it.i}`} className="flex items-center gap-3 rounded-xl border border-dashed border-base-300 px-3 py-2.5 text-sm">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-base-200 dark:bg-base-300">
                <RotateCcw className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">New DMT application</span>
                <span className="text-muted"> · {it.r.test === "written" ? "written test" : "trial"} · {fmtDate(`${it.on}T00:00:00`)}</span>
              </span>
            </li>
          );
        const a = it.a;
        nth[a.test] = (nth[a.test] ?? 0) + 1;
        const Icon = a.test === "written" ? FileCheck2 : Flag;
        return (
          <li key={`a${it.i}`} className="rounded-xl bg-base-200 px-3 py-2.5 text-sm">
            <div className="flex items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-base-100">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">
                  {a.test === "written" ? "Written test" : "Trial"} <span className="whitespace-nowrap">· attempt {nth[a.test]}</span>
                </span>
                <span className="block text-xs text-muted tnum">{fmtDate(`${a.on}T00:00:00`)}</span>
              </span>
              <span className={cn("badge shrink-0 rounded-full border-transparent", a.passed ? "bg-success text-success-content" : "bg-error text-error-content")}>{a.passed ? "Passed" : "Not passed"}</span>
            </div>
            {!a.passed && (a.faults.length > 0 || a.note) && (
              <div className="mt-2 pl-11">
                {a.faults.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5" aria-label="Faulted">
                    {a.faults.map((f) => (
                      <li key={f} className="rounded-full border border-base-300 bg-base-100 px-2.5 py-0.5 text-xs">
                        {SKILL_LABEL[f]}
                      </li>
                    ))}
                  </ul>
                )}
                {a.note && <p className="mt-1.5 text-xs text-muted">&ldquo;{a.note}&rdquo;</p>}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
