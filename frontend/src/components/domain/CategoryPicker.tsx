"use client";
import { Check, IdCard } from "lucide-react";
import { CATEGORIES, GROUP_LABEL, HEAVY, PRESETS, sortCategories, type CategoryInfo } from "@/lib/licence";
import { LICENCE_RULES } from "@/lib/rules";
import { cn } from "@/lib/format";
import type { LicenceCategory } from "@/lib/types";
import { CategoryIcon } from "./CategoryIcon";
import { Required } from "@/components/ui/Field";

const GROUPS: CategoryInfo["group"][] = ["motorcycle", "light", "heavy", "other"];

/**
 * Package form "Licence categories": the categories on the back of the licence card, as toggle tiles
 * grouped like the card, with one-tap presets for the usual Sri Lankan packages.
 */
export function CategoryPicker({ value, onChange, error, id = "pkg-categories" }: { value: LicenceCategory[]; onChange: (next: LicenceCategory[]) => void; error?: string; id?: string }) {
  const toggle = (c: LicenceCategory) => onChange(sortCategories(value.includes(c) ? value.filter((x) => x !== c) : [...value, c]));
  const same = (list: LicenceCategory[]) => list.length === value.length && list.every((c) => value.includes(c));
  const heavy = value.some((c) => HEAVY.includes(c));

  return (
    <fieldset className="min-w-0" aria-describedby={error ? `${id}-err` : undefined}>
      <legend className="text-sm font-medium">
        Licence categories
        <Required />
      </legend>
      <p className="mt-0.5 text-xs text-muted">As on the back of the licence card. Pick a common package or choose categories.</p>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Common packages">
        {PRESETS.map((p) => {
          const on = same(p.categories);
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(sortCategories(p.categories))}
              className={cn("h-9 rounded-full border px-3.5 text-sm transition-colors", on ? "border-[#161a2b] bg-[#161a2b] font-semibold text-white dark:border-primary dark:bg-primary dark:text-[#0e111b]" : "border-base-300 hover:bg-base-200")}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4 space-y-4">
        {GROUPS.map((g) => (
          <div key={g}>
            <p className="t-eyebrow mb-2 text-muted">{GROUP_LABEL[g]}</p>
            <div className="grid grid-cols-2 gap-2">
              {CATEGORIES.filter((c) => c.group === g).map((c) => {
                const on = value.includes(c.code);
                return (
                  <button
                    key={c.code}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggle(c.code)}
                    title={c.detail}
                    className={cn("flex min-h-14 items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors", on ? "border-[#161a2b] bg-base-200 dark:border-primary" : "border-base-300 hover:bg-base-200/60")}
                  >
                    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors", on ? "bg-[#161a2b] text-primary dark:bg-primary dark:text-[#0e111b]" : "bg-base-200 text-base-content")}>
                      <CategoryIcon code={c.code} className="size-[1.1rem]" />
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block font-heading text-sm font-extrabold">{c.code}</span>
                      <span className="block text-xs leading-snug text-muted">{c.name}</span>
                    </span>
                    <Check className={cn("size-4 shrink-0", on ? "opacity-100" : "opacity-0")} aria-hidden />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {heavy && (
        <p className="mt-4 flex items-start gap-2.5 rounded-xl bg-base-200 px-4 py-3 text-sm text-base-content">
          <IdCard className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
          <span>
            Heavy vehicles: learners need a car or three-wheeler licence held for {LICENCE_RULES.heavyPriorLicenceYears} years, and can join from age {LICENCE_RULES.minAgeHeavy - 1} (the licence at {LICENCE_RULES.minAgeHeavy}). We check this when they enrol.
          </span>
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="mt-2 text-sm text-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}
