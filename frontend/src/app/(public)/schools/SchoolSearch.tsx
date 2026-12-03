"use client";
import { Select } from "@/components/ui/Select";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { List, Map as MapIcon, SlidersHorizontal, X, MapPin as MapPinIcon, ArrowDownUp } from "lucide-react";
import { SchoolCard, ClassIcon, fromPrice } from "@/components/domain/bits";
import { SchoolMap, type MapPin } from "@/components/domain/SchoolMap";
import { Lottie } from "@/components/lottie/Lottie";
import { pinAnimation } from "@/components/lottie/animations";
import { useT, type I18nKey, LOCALE_LABEL } from "@/lib/i18n";
import type { Locale, SchoolSummary, VehicleClass } from "@/lib/types";
import { TOWNS } from "@/components/home/Hero";
import { cn } from "@/lib/format";
import { Pagination, usePaged } from "@/components/ui/Pagination";

type Sort = "rating" | "price" | "pass";
const PIN = pinAnimation();

export function SchoolSearch({ schools }: { schools: SchoolSummary[] }) {
  const t = useT();
  const params = useSearchParams();
  const router = useRouter();
  const [cls, setCls] = useState<VehicleClass | "">((params.get("cls") as VehicleClass) || "");
  const [town, setTown] = useState(params.get("town") ?? "");
  const [lang, setLang] = useState<Locale | "">("");
  const [female, setFemale] = useState(false);
  const [sort, setSort] = useState<Sort>("rating");
  const [view, setView] = useState<"list" | "map">("list");
  const [sel, setSel] = useState<string>();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const results = useMemo(() => {
    const list = schools
      .filter((s) => !cls || s.classes.includes(cls))
      .filter((s) => !lang || s.languages.includes(lang))
      .filter((s) => !female || s.femaleInstructors)
      .filter((s) => !town || s.serviceTowns.includes(town));
    return list.sort((a, b) =>
      sort === "rating" ? b.rating - a.rating : sort === "pass" ? b.passRate - a.passRate : fromPrice(a, cls || undefined) - fromPrice(b, cls || undefined),
    );
  }, [schools, cls, lang, female, town, sort]);
  const paged = usePaged(results, 10, `${cls}|${lang}|${female}|${town}|${sort}`);

  // Numbered like the cards; a school without a branch simply has no pin.
  const pins: MapPin[] = results.flatMap((s, i) => (s.pin ? [{ id: s.id, n: i + 1, lat: s.pin.lat, lon: s.pin.lon, label: s.name }] : []));

  const updateUrl = (next: { cls?: string; town?: string }) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) q.set(k, v);
      else q.delete(k);
    }
    router.replace(`/schools/?${q.toString()}`, { scroll: false });
  };
  const activeCount = [lang, female, town].filter(Boolean).length;

  const Filters = (
    <div className="space-y-5">
      <div>
        <span className="mb-1.5 block text-sm font-medium">Town or area</span>
        <Select
          label="Town or area"
          className="h-11 rounded-xl"
          icon={<MapPinIcon className="size-4" />}
          value={town}
          onChange={(v) => (setTown(v), updateUrl({ town: v }))}
          options={[{ value: "", label: "All areas" }, ...TOWNS.map((x) => ({ value: x, label: x }))]}
        />
      </div>
      <div>
        <span className="mb-1.5 block text-sm font-medium">Lessons in</span>
        <div className="flex flex-wrap gap-2">
          {(["", "si", "ta", "en"] as const).map((l) => (
            <button key={l || "any"} onClick={() => setLang(l)} className={cn("h-9 rounded-full border px-3.5 text-sm", lang === l ? "border-[#161a2b] bg-[#161a2b] text-white dark:border-primary dark:bg-primary dark:text-[#0e111b]" : "border-base-300")} aria-pressed={lang === l}>
              {l ? <span lang={l}>{LOCALE_LABEL[l]}</span> : "Any"}
            </button>
          ))}
        </div>
      </div>
      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span className="text-sm font-medium">Female instructors available</span>
        <input type="checkbox" className="switch switch-primary" checked={female} onChange={(e) => setFemale(e.target.checked)} />
      </label>
      <div>
        <span className="mb-1.5 block text-sm font-medium">Sort by</span>
        <Select<Sort>
          label="Sort by"
          className="h-11 rounded-xl"
          icon={<ArrowDownUp className="size-4" />}
          value={sort}
          onChange={setSort}
          options={[
            { value: "rating", label: "Highest rated" },
            { value: "pass", label: "Best pass rate" },
            { value: "price", label: "Lowest price" },
          ]}
        />
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-[75rem] px-4 pb-20 pt-6 sm:px-6 lg:px-8">
      <p className="t-eyebrow text-accent-text">Marketplace</p>
      <h1 className="t-h1 mt-1 uppercase">{t("nav.find")}</h1>

      {/* Category picker (R2): horizontal chips on phones, tiles on larger screens */}
      <div className="no-scrollbar -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-5 sm:gap-3 sm:overflow-visible sm:px-0" role="radiogroup" aria-label="Vehicle">
        {(["", "B", "A", "B1", "C"] as const).map((c) => (
          <button
            key={c || "all"}
            role="radio"
            aria-checked={cls === c}
            onClick={() => (setCls(c), updateUrl({ cls: c }))}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition-all sm:flex-col sm:rounded-2xl sm:py-4",
              cls === c ? "border-transparent bg-primary text-[#161a2b] shadow-card" : "border-base-300 bg-base-100 hover:border-field",
            )}
          >
            {c ? <ClassIcon cls={c} className="size-5 sm:size-7" /> : <List className="size-5 sm:size-7" aria-hidden />}
            {c ? t(`class.${c}` as I18nKey) : "All vehicles"}
          </button>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[17rem_minmax(0,1fr)_minmax(0,1.05fr)]">
        <aside className="card-surface hidden h-fit p-5 xl:block">
          <p className="mb-4 flex items-center gap-2 font-semibold">
            <SlidersHorizontal className="size-4" aria-hidden /> Filters
          </p>
          {Filters}
        </aside>

        <div className={cn("min-w-0", view === "map" && "hidden xl:block")}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm text-muted" aria-live="polite">
              <span className="font-semibold text-base-content">{results.length}</span> schools{cls && ` for ${t(`class.${cls}` as I18nKey).toLowerCase()}`}
              {town && ` near ${town}`}
            </p>
            <button className="btn btn-sm h-10 rounded-full border-base-300 bg-base-100 xl:hidden" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal className="size-4" aria-hidden /> Filters{activeCount ? ` (${activeCount})` : ""}
            </button>
          </div>
          <div id={paged.anchor} className="scroll-mt-24" />
          {results.length ? (
            <div className="space-y-3">
              {paged.items.map((s, i) => (
                <SchoolCard key={s.id} school={s} n={(paged.page - 1) * paged.size + i + 1} cls={cls || undefined} active={sel === s.id} onHover={() => setSel(s.id)} />
              ))}
              {/* Clear of the floating Map button on phones and tablets */}
              <Pagination paged={paged} noun="schools" className="mb-20 xl:mb-0" />
            </div>
          ) : (
            <div className="card-surface flex flex-col items-center p-8 text-center">
              <Lottie data={PIN} loop className="w-36" />
              <p className="font-semibold">No schools match those filters</p>
              <p className="mt-1 max-w-xs text-sm text-muted">Try another area or remove the language filter. New schools join every week.</p>
              <button className="btn btn-secondary mt-4 rounded-xl" onClick={() => (setLang(""), setFemale(false), setTown(""), setCls(""), updateUrl({ cls: "", town: "" }))}>
                Clear filters
              </button>
            </div>
          )}
        </div>

        <div className={cn("min-w-0", view === "list" && "hidden xl:block")}>
          <SchoolMap pins={pins} selected={sel} onSelect={(id) => setSel(id)} className="aspect-[4/5] w-full sm:aspect-[5/4] xl:sticky xl:top-24 xl:aspect-[4/5]" />
          {sel && view === "map" && (
            <div className="mt-3 xl:hidden">
              <SchoolCard school={schools.find((s) => s.id === sel)!} n={results.findIndex((r) => r.id === sel) + 1} />
            </div>
          )}
        </div>
      </div>

      {/* Map / list toggle on phones and tablets */}
      <div className="fixed inset-x-0 bottom-6 z-30 flex justify-center xl:hidden">
        <button className="btn h-12 rounded-full border-0 bg-band px-5 text-white shadow-float dark:border dark:border-white/15" onClick={() => setView((v) => (v === "list" ? "map" : "list"))}>
          {view === "list" ? <MapIcon className="size-4" aria-hidden /> : <List className="size-4" aria-hidden />}
          {view === "list" ? "Map" : "List"}
        </button>
      </div>

      {/* Filters sheet (phones/tablets) */}
      {filtersOpen && (
        <div className="fixed inset-0 z-50 xl:hidden" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="absolute inset-0 bg-[#0e111b]/50" onClick={() => setFiltersOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-base-100 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-5 shadow-float">
            <div className="mb-4 flex items-center justify-between">
              <p className="t-h3">Filters</p>
              <button className="btn btn-text btn-circle" onClick={() => setFiltersOpen(false)} aria-label="Close filters">
                <X className="size-5" />
              </button>
            </div>
            {Filters}
            <button className="btn btn-primary mt-6 h-12 w-full rounded-xl" onClick={() => setFiltersOpen(false)}>
              Show {results.length} schools
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
