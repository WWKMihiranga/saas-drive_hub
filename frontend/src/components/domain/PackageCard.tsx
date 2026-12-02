"use client";
import { useState } from "react";
import { BookOpen, CalendarRange, Car, Check, IdCard, Wallet } from "lucide-react";
import type { Package } from "@/lib/types";
import { cn, rs } from "@/lib/format";
import { HEAVY, categoriesOf, isHeavy, packageTitle } from "@/lib/licence";
import { LICENCE_RULES } from "@/lib/rules";
import { ClassIcon } from "./bits";
import { CategoryChips, CategoryIcon } from "./CategoryIcon";

const TABS = [
  { key: "details", icon: Car, label: "Details" },
  { key: "schedule", icon: CalendarRange, label: "Schedule" },
  { key: "price", icon: Wallet, label: "Price" },
] as const;

/**
 * R3-style spec card: colour blob, round icon tabs, label/value list. With `onSelect` the whole card
 * is a choice (a radio in a group named `name`): tap anywhere on it; the chosen one says "Selected".
 */
export function PackageCard({
  pkg,
  hue,
  onEnrol,
  onSelect,
  name = "package",
  selected,
  cta = "Enrol",
}: {
  pkg: Package;
  hue: number;
  onEnrol?: () => void;
  onSelect?: () => void;
  name?: string;
  selected?: boolean;
  cta?: string;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("details");
  const deposit = Math.round((pkg.price * 0.3) / 500) * 500;
  const rows: [string, string][] =
    tab === "details"
      ? [
          ["Licence", categoriesOf(pkg).join(", ")],
          ["Gearbox", pkg.transmission === "auto" ? "Automatic" : "Manual"],
          ["Trial vehicle", pkg.trialVehicle ? "Included" : "Not included"],
        ]
      : tab === "schedule"
        ? [
            ["Practical lessons", `${pkg.lessons} × 60 min`],
            ["Theory classes", `${pkg.theoryHours} hours`],
            ["Typical length", `${pkg.durationWeeks} weeks`],
          ]
        : [
            ["Full price", rs(pkg.price)],
            ["Deposit to start", rs(deposit)],
            ["Instalments", pkg.instalments ? "Up to 3, no extra fee" : "Pay in full"],
          ];
  return (
    <article
      className={cn(
        "card-surface lift relative flex w-full flex-col overflow-hidden",
        selected && "shadow-card ring-2 ring-primary",
        onSelect && "cursor-pointer has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-base-content",
      )}
      // The info tabs stay usable inside a selectable card; anywhere else on it chooses it.
      onClick={onSelect ? (e) => !(e.target as HTMLElement).closest("[role=tab]") && onSelect() : undefined}
    >
      {onSelect && (
        <input
          type="radio"
          name={name}
          className="sr-only"
          checked={!!selected}
          onChange={onSelect}
          aria-label={`${packageTitle(pkg)} ${pkg.transmission === "auto" ? "automatic" : "manual"}, ${rs(pkg.price)}`}
        />
      )}
      {/* Flow layout (not absolute corners) so long class names like "Three-wheeler" never run under the icon. */}
      <div className="@container relative flex h-44 flex-col justify-between gap-2 overflow-hidden p-5">
        {/* The school's colour: a light tint behind navy text, a deep tint behind light text in dark mode */}
        <div className="absolute -left-10 -top-24 size-72 rounded-full dark:hidden" style={{ background: `oklch(0.9 0.08 ${hue})` }} aria-hidden />
        <div className="absolute -left-10 -top-24 hidden size-72 rounded-full dark:block" style={{ background: `oklch(0.36 0.07 ${hue})` }} aria-hidden />
        <div className="relative flex items-start justify-between gap-3">
          {pkg.popular ? <span className="rounded-[4px] bg-[#161a2b] px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider text-primary">Most chosen</span> : <span aria-hidden />}
          {/* Heavy courses show what they are (lorry, bus) rather than a generic heavy vehicle */}
          {isHeavy(pkg) ? (
            <CategoryIcon code={categoriesOf(pkg).find((c) => HEAVY.includes(c)) ?? "C1"} className="size-14 shrink-0 text-[#161a2b]/80 @[17rem]:size-16 dark:text-white/80" />
          ) : (
            <ClassIcon cls={pkg.cls} className="size-14 shrink-0 text-[#161a2b]/80 @[17rem]:size-16 dark:text-white/80" />
          )}
        </div>
        <div className="relative min-w-0">
          <p className="font-heading text-xl font-light uppercase leading-tight break-words @[17rem]:text-2xl">
            {packageTitle(pkg)} <span className="font-extrabold">{pkg.transmission === "auto" ? "Auto" : "Manual"}</span>
          </p>
          <p className="mt-0.5 truncate text-sm text-[#161a2b]/70 dark:text-white/70">{pkg.name}</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <CategoryChips pkg={pkg} className="mb-4" />
        {isHeavy(pkg) && (
          <p className="-mt-1 mb-4 flex items-start gap-2 rounded-xl bg-base-200 px-3 py-2.5 text-xs leading-relaxed text-base-content">
            <IdCard className="mt-px size-3.5 shrink-0 text-muted" aria-hidden />
            Needs a car or three-wheeler licence held {LICENCE_RULES.heavyPriorLicenceYears}+ years · licence from age {LICENCE_RULES.minAgeHeavy}
          </p>
        )}
        <div className="flex gap-2" role="tablist" aria-label="Package information">
          {TABS.map((tb) => (
            <button
              key={tb.key}
              role="tab"
              aria-selected={tab === tb.key}
              onClick={() => setTab(tb.key)}
              title={tb.label}
              className={cn(
                "flex size-11 items-center justify-center rounded-full border transition-colors",
                tab === tb.key ? "border-transparent text-[#161a2b]" : "border-base-300 text-muted hover:text-base-content",
              )}
              style={tab === tb.key ? { background: `oklch(0.9 0.08 ${hue})` } : undefined}
            >
              <tb.icon className="size-[1.1rem]" aria-hidden />
              <span className="sr-only">{tb.label}</span>
            </button>
          ))}
        </div>
        <p className="t-eyebrow mt-4 text-muted">{TABS.find((x) => x.key === tab)!.label}</p>
        <dl className="mt-2 divide-y divide-base-300 border-l-2 border-base-300 pl-4" role="tabpanel">
          {rows.map(([k, v]) => (
            <div key={k} className="py-2">
              <dt className="text-xs uppercase tracking-wide text-muted">{k}</dt>
              <dd className="text-sm font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-auto flex items-end justify-between gap-3 pt-5">
          <div>
            <p className="text-xs text-muted">Total</p>
            <p className="font-heading text-2xl font-extrabold tnum">{rs(pkg.price)}</p>
          </div>
          {onSelect && selected && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#161a2b] px-3 py-1.5 text-xs font-semibold text-primary dark:bg-primary dark:text-[#161a2b]">
              <Check className="size-3.5" strokeWidth={3} aria-hidden /> Selected
            </span>
          )}
          {onEnrol && !onSelect && (
            <button onClick={onEnrol} className="btn btn-primary h-11 rounded-xl px-5">
              {selected ? <Check className="size-4" aria-hidden /> : <BookOpen className="size-4" aria-hidden />}
              {selected ? "Selected" : cta}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
