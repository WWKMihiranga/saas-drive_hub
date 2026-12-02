import { cn, initials } from "@/lib/format";
import { Star } from "lucide-react";

/** Wordmark: signal ring + "DriveHub" with "LK" on a yellow block (R4 highlight). */
export function Logo({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <circle cx="16" cy="16" r="11.5" fill="none" stroke="#ffb800" strokeWidth="5" strokeDasharray="56 16" strokeLinecap="round" transform="rotate(-40 16 16)" />
        <circle cx="16" cy="16" r="11.5" fill="none" stroke="#ff8a00" strokeWidth="5" strokeDasharray="14 58" strokeDashoffset="-42" strokeLinecap="round" transform="rotate(-40 16 16)" />
        <circle cx="16" cy="16" r="3.2" fill={inverted ? "#ffffff" : "currentColor"} />
      </svg>
      <span className="font-heading text-[1.05rem] font-extrabold tracking-tight">
        DriveHub<span className="ml-1 rounded-[4px] bg-primary px-1 py-px text-[0.7rem] font-extrabold text-[#161a2b] align-[2px]">LK</span>
      </span>
    </span>
  );
}

export function SchoolMark({ monogram, hue, size = "md", className }: { monogram: string; hue: number; size?: "sm" | "md" | "lg"; className?: string }) {
  const dim = size === "sm" ? "size-9 text-xs" : size === "lg" ? "size-16 text-lg" : "size-12 text-sm";
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-2xl font-heading font-extrabold", dim, className)}
      style={{ background: `oklch(0.86 0.09 ${hue})`, color: "#161a2b" }}
      aria-hidden
    >
      {monogram}
    </span>
  );
}

export function PersonAvatar({ name, size = "md", className }: { name: string; size?: "xs" | "sm" | "md" | "lg"; className?: string }) {
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  const dim = size === "xs" ? "size-6 text-[0.6rem]" : size === "sm" ? "size-8 text-xs" : size === "lg" ? "size-14 text-base" : "size-10 text-sm";
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold", dim, className)}
      style={{ background: `oklch(0.86 0.08 ${hue})`, color: "#161a2b" }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-label={`${value.toFixed(1)} out of 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} className={cn("size-3.5", i < Math.round(value) ? "fill-primary text-primary" : "text-base-300")} aria-hidden />
      ))}
    </span>
  );
}
