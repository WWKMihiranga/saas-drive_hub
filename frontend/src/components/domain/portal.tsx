"use client";
import Link from "next/link";
import { useId } from "react";
import { AlarmClock, BookOpen, Car, FileCheck2, Flag, Monitor, Stethoscope } from "lucide-react";
import type { CalEvent, EventType, Skills, SkillKey } from "@/lib/types";
import { EVENT_COLOR, EVENT_LABEL, SKILL_LABEL, cn, fmtDay, fmtRange } from "@/lib/format";
import { SKILL_KEYS, isTrialReady } from "@/lib/rules";
import { useDemo } from "@/lib/store";
import { ClassIcon } from "./bits";
import { Sparkline } from "@/components/charts/Charts";

export function PageHeader({ eyebrow, title, sub, actions }: { eyebrow?: string; title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="t-eyebrow text-accent-text">{eyebrow}</p>}
        <h1 className="t-h1 mt-1">{title}</h1>
        {sub && <p className="mt-1.5 text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex w-full shrink-0 flex-wrap gap-2 sm:w-auto [&>*]:flex-auto [&>*]:whitespace-nowrap sm:[&>*]:flex-none">{actions}</div>}
    </div>
  );
}

/**
 * A content card. `sub` is a line under the title (aligned with it); `roomy` gives the dashboard and
 * report cards more padding and a larger gap under the header.
 */
export function Card({ children, className, title, sub, action, roomy }: { children: React.ReactNode; className?: string; title?: string; sub?: React.ReactNode; action?: React.ReactNode; roomy?: boolean }) {
  return (
    <section className={cn("card-surface min-w-0", roomy ? "p-5 sm:p-7" : "p-5 sm:p-6", className)}>
      {(title || action) && (
        <div className={cn("flex justify-between gap-3", sub ? "items-start" : "items-center", roomy ? "mb-5 sm:mb-6" : "mb-4")}>
          <div className="min-w-0">
            {title && <h2 className="font-heading text-base font-bold">{title}</h2>}
            {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
          </div>
          {/* With a subtitle, the action stays level with the title's line, not the block's middle. */}
          {action && <div className={cn("shrink-0", !!sub && "flex h-6 items-center")}>{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** The closing figure of a card (a total), pinned to the card's foot so cards in a row end level. Give the card `flex flex-col`. */
/**
 * What a list or page shows before there is anything in it (a new learner, a new school): what will
 * appear here and, where there is one, the next step. Same look as "No packages yet". `inCard` drops
 * the card surface for use inside an existing Card.
 */
export function EmptyState({ icon: Icon, title, children, action, inCard, className }: { icon: typeof Car; title: string; children?: React.ReactNode; action?: React.ReactNode; inCard?: boolean; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-2 text-center", inCard ? "px-2 py-8" : "card-surface px-6 py-12", className)}>
      <span className="flex size-12 items-center justify-center rounded-2xl bg-base-200 dark:bg-base-300">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="font-semibold">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function CardTotal({ label, value, tone }: { label: string; value: string; tone?: "error" }) {
  return (
    <div className="mt-auto pt-6">
      <div className="flex items-baseline justify-between gap-3 border-t border-base-300 pt-4 text-sm">
        <span className="text-muted">{label}</span>
        <span className={cn("shrink-0 font-semibold tnum", tone === "error" && "text-error")}>{value}</span>
      </div>
    </div>
  );
}

/** A heading for a group of cards on the dashboard and reports. */
export function SectionHeading({ title, sub, action, className }: { title: string; sub?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-4 flex items-end justify-between gap-4 sm:mb-5", className)}>
      <div className="min-w-0">
        <h2 className="t-h3">{title}</h2>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {action && <div className="shrink-0 pb-0.5">{action}</div>}
    </div>
  );
}

/**
 * A headline figure. `delta` is a % change, green when it moves the good way (`goodWhen: "down"` for
 * costs); `spark` adds a small trend line under it (decorative: the text carries the figure).
 */
export function KpiTile({ label, value, delta, hint, icon: Icon, tone = "default", spark, sparkColor = "var(--viz-in)", goodWhen = "up" }: { label: string; value: React.ReactNode; delta?: number; hint?: string; icon?: typeof Car; tone?: "default" | "warning" | "success"; spark?: number[]; sparkColor?: string; goodWhen?: "up" | "down" }) {
  const good = delta !== undefined && (goodWhen === "down" ? delta <= 0 : delta >= 0);
  return (
    <div className="card-surface @container flex flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-muted">{label}</p>
        {Icon && (
          <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", tone === "warning" ? "bg-warning text-warning-content" : tone === "success" ? "bg-success text-success-content" : "bg-primary text-primary-content")}>
            <Icon className="size-[1.1rem]" aria-hidden />
          </span>
        )}
      </div>
      <p
        className={cn(
          "mt-2 whitespace-nowrap font-heading font-extrabold leading-none tnum",
          // Long amounts ("Rs 686,500") scale with the tile (container query) so they fit two-up on a 320px phone.
          typeof value === "string" && value.length > 10 ? "text-[clamp(0.95rem,12cqi,1.75rem)]" : typeof value === "string" && value.length > 7 ? "text-[clamp(1.05rem,15.5cqi,1.75rem)]" : "text-[1.35rem] sm:text-[1.75rem]",
        )}
      >
        {value}
      </p>
      {(delta !== undefined || hint) && (
        <p className="mt-2 flex flex-wrap items-center gap-1 text-xs text-muted">
          {delta !== undefined && (
            <span className={cn("font-semibold tnum", good ? "text-success" : "text-error")}>
              {delta >= 0 ? "+" : "\u2212"}
              {Math.abs(delta)}%
            </span>
          )}
          {hint}
        </p>
      )}
      {spark && spark.length > 1 && (
        <div className="mt-auto pt-3">
          <Sparkline values={spark} color={sparkColor} />
        </div>
      )}
    </div>
  );
}

export const EVENT_ICON: Record<EventType, typeof Car> = {
  lesson: Car,
  theory: BookOpen,
  written: FileCheck2,
  trial: Flag,
  medical: Stethoscope,
  simulator: Monitor,
  deadline: AlarmClock,
};

/** Event icon; practical lessons show the booked vehicle's class (motorcycle, three-wheeler, bus…) rather than always a car. */
export function EventIcon({ ev, className }: { ev: CalEvent; className?: string }) {
  const cls = useDemo((s) => (ev.type === "lesson" && ev.vehicleId ? s.data.vehicles.find((v) => v.id === ev.vehicleId)?.cls : undefined));
  if (cls) return <ClassIcon cls={cls} className={className} />;
  const Icon = EVENT_ICON[ev.type];
  return <Icon className={className} aria-hidden />;
}

export function eventStyle(type: EventType): React.CSSProperties {
  const c = EVENT_COLOR[type];
  return { "--ev": c.light, "--ev-dark": c.dark } as React.CSSProperties;
}

/** Event row: neutral fill + 3px coloured left border + coloured icon chip + label (colour never the only cue). */
export function EventRow({ ev, sub, right, onClick, showDay }: { ev: CalEvent; sub?: string; right?: React.ReactNode; onClick?: () => void; showDay?: boolean }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      style={eventStyle(ev.type)}
      className={cn(
        "ev-row flex w-full items-center gap-3 rounded-xl border-l-[3px] p-3 text-left",
        onClick && "transition-transform active:scale-[0.99]",
        ev.status === "completed" && "opacity-70",
        ev.status === "no_show" && "opacity-60",
      )}
    >
      <span className="ev-chip flex size-8 shrink-0 items-center justify-center rounded-lg">
        <EventIcon ev={ev} className="ev-icon size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {ev.title}
          {ev.status === "completed" && <span className="ml-2 text-xs font-medium text-success">Done</span>}
          {ev.status === "no_show" && <span className="ml-2 text-xs font-medium text-error">No-show</span>}
        </p>
        <p className="truncate text-xs text-muted">
          {showDay && `${fmtDay(ev.start)}, `}
          {fmtRange(ev.start, ev.end)}
          {sub && `, ${sub}`}
        </p>
      </div>
      <span className="sr-only">{EVENT_LABEL[ev.type]}</span>
      {right}
    </Tag>
  );
}

export function ProgressRing({ value, size = 120, label }: { value: number; size?: number; label?: string }) {
  const gid = useId().replace(/:/g, "");
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--color-base-300)" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke={`url(#${gid})`} strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} style={{ transition: "stroke-dashoffset 900ms cubic-bezier(.22,1,.36,1)" }} />
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffc400" />
            <stop offset="1" stopColor="#ff8a00" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute text-center" role="img" aria-label={`${label ?? "Progress"} ${value}%`}>
        <p className="font-heading text-2xl font-extrabold leading-none tnum">{value}%</p>
        {label && <p className="mt-1 text-[0.65rem] uppercase tracking-wide text-muted">{label}</p>}
      </div>
    </div>
  );
}

export function SkillBars({ skills }: { skills: Skills }) {
  return (
    <ul className="space-y-3">
      {SKILL_KEYS.map((k) => (
        <li key={k}>
          <div className="flex justify-between text-sm">
            <span>{SKILL_LABEL[k]}</span>
            <span className="font-semibold tnum">{skills[k]}/5</span>
          </div>
          <div className="mt-1.5 flex gap-1" aria-hidden>
            {[1, 2, 3, 4, 5].map((i) => (
              <span key={i} className={cn("h-2 flex-1 rounded-full transition-colors duration-500", i <= skills[k] ? (skills[k] >= 4 ? "bg-success" : "bg-primary") : "bg-base-300")} />
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Instructor rating control: big touch targets for use in the car (SRS TP-02). */
export function SkillRating({ skill, value, onChange }: { skill: SkillKey; value: number; onChange: (v: number) => void }) {
  return (
    <fieldset className="rounded-2xl border border-base-300 p-4">
      <legend className="px-1 text-sm font-semibold">{SKILL_LABEL[skill]}</legend>
      <div className="mt-1 grid grid-cols-5 gap-2" role="radiogroup" aria-label={SKILL_LABEL[skill]}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={value === i}
            onClick={() => onChange(i)}
            className={cn(
              "h-12 rounded-xl border font-heading text-lg font-extrabold transition-all",
              value >= i ? "border-transparent bg-primary text-[#161a2b]" : "border-base-300 text-muted",
              value === i && "scale-105 shadow-card",
            )}
          >
            {i}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[0.68rem] text-muted">
        <span>Needs work</span>
        <span>Test standard</span>
      </div>
    </fieldset>
  );
}

/** Trial readiness from the skill scores; once licensed there's nothing left to count. */
export function ReadinessBadge({ skills, licensed = false }: { skills: Skills; licensed?: boolean }) {
  const ready = licensed || isTrialReady(skills);
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-[4px] px-2 py-0.5 text-xs font-extrabold uppercase tracking-wider", ready ? "bg-success text-white dark:text-[#0e111b]" : "bg-primary text-[#161a2b]")}>
      {licensed ? "Licensed" : ready ? "Trial-ready" : `${SKILL_KEYS.filter((k) => skills[k] < 4).length} skills to go`}
    </span>
  );
}

export function EmptyNote({ children, href, cta }: { children: React.ReactNode; href?: string; cta?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-base-300 p-6 text-center text-sm text-muted">
      {children}
      {href && cta && (
        <Link href={href} className="btn btn-primary btn-sm mt-3 rounded-lg">
          {cta}
        </Link>
      )}
    </div>
  );
}

export function StatusBadge({ status }: { status: "paid" | "due" | "overdue" | "refunded" | string }) {
  const map: Record<string, string> = {
    // Solid colour with its contrasting text, never text tinted like its background.
    paid: "border-transparent bg-success text-success-content",
    due: "border-transparent bg-warning text-warning-content",
    overdue: "border-transparent bg-error text-error-content",
    refunded: "border-transparent bg-base-200 text-base-content",
    active: "border-transparent bg-success text-success-content",
    pending: "border-transparent bg-warning text-warning-content",
    suspended: "border-transparent bg-error text-error-content",
    rejected: "border-transparent bg-error text-error-content",
    maintenance: "border-transparent bg-warning text-warning-content",
  };
  return <span className={cn("badge rounded-full capitalize", map[status] ?? "border-transparent bg-base-200 text-base-content")}>{status}</span>;
}
