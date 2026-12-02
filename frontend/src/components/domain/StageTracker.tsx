"use client";
import { Check } from "lucide-react";
import { STAGES, stageIndex } from "@/lib/rules";
import { useT, type I18nKey } from "@/lib/i18n";
import type { Stage } from "@/lib/types";
import { cn, fmtDate } from "@/lib/format";

/** Licence journey stepper (SRS LJ-01). Horizontal; compact variant for small cards. */
export function StageTracker({ stage, dates, compact }: { stage: Stage; dates?: Partial<Record<Stage, string | Date | undefined>>; compact?: boolean }) {
  const t = useT();
  const cur = stageIndex(stage);
  return (
    <ol className="flex w-full items-start" aria-label="Licence journey">
      {STAGES.map((s, i) => {
        const done = i < cur || stage === "licensed";
        const now = i === cur && stage !== "licensed";
        return (
          <li key={s} className="relative flex flex-1 flex-col items-center text-center" aria-current={now ? "step" : undefined}>
            {i > 0 && <span className={cn("absolute right-1/2 top-[0.85rem] h-[3px] w-full -translate-y-1/2", i <= cur ? "bg-primary" : "bg-base-300")} aria-hidden />}
            <span
              className={cn(
                "relative z-10 flex items-center justify-center rounded-full font-heading text-xs font-extrabold",
                compact ? "size-6" : "size-7",
                done && "bg-primary text-[#161a2b]",
                now && "bg-[#161a2b] text-primary ring-4 ring-primary/30 dark:bg-primary dark:text-[#0e111b]",
                !done && !now && "border-2 border-base-300 bg-base-100 text-muted",
              )}
            >
              {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : i + 1}
            </span>
            <span className={cn("mt-2 px-0.5 leading-tight", compact ? "text-[0.6rem]" : "text-[0.7rem] sm:text-xs", now ? "font-semibold" : "text-muted")}>
              {t(`stage.${s}` as I18nKey)}
            </span>
            {!compact && dates?.[s] && <span className="mt-0.5 hidden text-[0.68rem] text-muted sm:block">{fmtDate(dates[s]!, { day: "numeric", month: "short" })}</span>}
            <span className="sr-only">{done ? "done" : now ? "current step" : "not started"}</span>
          </li>
        );
      })}
    </ol>
  );
}
