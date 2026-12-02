"use client";
import { cn } from "@/lib/format";

/** Small accessible bar chart (no chart library needed for the demo). */
export function MiniBars({ data, format, highlightLast = true, height = 160 }: { data: { label: string; value: number }[]; format: (n: number) => string; highlightLast?: boolean; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure>
      <div className="flex items-end gap-2 sm:gap-3" style={{ height }} role="img" aria-label={data.map((d) => `${d.label}: ${format(d.value)}`).join(", ")}>
        {data.map((d, i) => {
          const last = highlightLast && i === data.length - 1;
          return (
            <div key={d.label} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span className={cn("text-[0.68rem] font-semibold tnum transition-opacity", last ? "opacity-100" : "opacity-0 group-hover:opacity-100")}>{format(d.value)}</span>
              <div
                className={cn("w-full max-w-12 rounded-t-lg transition-[height] duration-700", last ? "bg-primary" : "bg-base-300 group-hover:bg-[#161a2b]/30 dark:group-hover:bg-white/30")}
                style={{ height: `${Math.max(4, (d.value / max) * (height - 40))}px` }}
              />
              <span className="text-[0.68rem] text-muted">{d.label}</span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
