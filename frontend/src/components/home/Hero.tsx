"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MapPin, Search, ShieldCheck } from "lucide-react";
import { useT, type I18nKey } from "@/lib/i18n";
import { HeroVisual } from "@/components/hero/HeroVisual";
import { ClassIcon } from "@/components/domain/bits";
import type { VehicleClass } from "@/lib/types";
import { cn } from "@/lib/format";

export const TOWNS = ["Nugegoda", "Maharagama", "Kelaniya", "Negombo", "Kandy", "Kurunegala", "Galle"];

export function Hero() {
  const t = useT();
  const router = useRouter();
  const [town, setTown] = useState("");
  const [cls, setCls] = useState<VehicleClass>("B");

  return (
    <section className="relative isolate overflow-hidden">
      {/* soft warm glow behind the visual (decorative) */}
      <div
        className="pointer-events-none absolute -z-10 hidden aspect-square w-[46rem] rounded-full opacity-60 blur-3xl md:block md:-right-48 md:top-0 lg:-right-32"
        style={{ background: "radial-gradient(closest-side, color-mix(in oklab, var(--ring-a) 22%, transparent), transparent)" }}
        aria-hidden
      />
      {/* Arrangement per screen size lives in .hero-grid (globals.css) */}
      <div className="hero-grid mx-auto max-w-[75rem] px-4 pb-14 pt-6 sm:px-6 md:pt-10 lg:px-8 lg:pb-24 lg:pt-14">
        <div className="hero-copy @container relative z-10 min-w-0">
          <p className="t-eyebrow text-accent-text">{t("hero.eyebrow")}</p>
          <h1 className="t-display hero-title mt-4">
            <span className="block">{t("hero.l1")}</span>
            <span className="highlight">
              {t("hero.l2")} {t("hero.l3")}
            </span>
          </h1>
          <p className="mt-6 max-w-[34rem] text-base text-muted sm:text-lg">{t("hero.sub")}</p>
        </div>

        <div className="hero-search relative z-10 mt-8 min-w-0">
          <form
            className="card-surface max-w-[34rem] p-2 sm:p-2.5 md:max-w-none lg:max-w-[34rem]"
            onSubmit={(e) => {
              e.preventDefault();
              const q = new URLSearchParams();
              if (town) q.set("town", town);
              q.set("cls", cls);
              router.push(`/schools/?${q.toString()}`);
            }}
          >
            <fieldset>
              <legend className="sr-only">{t("hero.class")}</legend>
              {/* One tidy segmented row: four equal options, never wrapping into an orphan */}
              <div className="grid grid-cols-4 gap-1 rounded-[0.9rem] bg-base-200 p-1" role="radiogroup">
                {(["B", "A", "B1", "C"] as VehicleClass[]).map((c) => (
                  <label
                    key={c}
                    className={cn(
                      "flex min-h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-[0.65rem] px-1 py-2 text-center text-[0.72rem] font-semibold leading-tight transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-base-content sm:text-xs",
                      cls === c ? "bg-base-100 text-base-content shadow-card" : "text-muted hover:text-base-content",
                    )}
                  >
                    <input type="radio" name="cls" value={c} checked={cls === c} onChange={() => setCls(c)} className="sr-only" />
                    <ClassIcon cls={c} className={cn("size-5", cls === c && "text-accent-text")} />
                    {t(`class.${c}` as I18nKey)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">{t("hero.town")}</span>
                <MapPin className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted" aria-hidden />
                <select value={town} onChange={(e) => setTown(e.target.value)} className="select field-border h-12 w-full rounded-xl ps-10 text-base" aria-label={t("hero.town")}>
                  <option value="">{t("hero.town")}</option>
                  {TOWNS.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <button type="submit" className="btn btn-primary h-12 shrink-0 rounded-xl px-6 text-base">
                <Search className="size-5" aria-hidden /> {t("hero.search")}
              </button>
            </div>
          </form>

          {/* Trust points as a calm checklist rather than one long line */}
          <ul className="mt-5 flex max-w-[34rem] flex-wrap gap-x-5 gap-y-2 text-sm text-muted md:max-w-none lg:max-w-[34rem]">
            {t("hero.trust")
              .split(" · ")
              .map((x) => (
                <li key={x} className="flex items-center gap-1.5">
                  <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden /> {x}
                </li>
              ))}
          </ul>
        </div>

        {/* Phones: below the search, still peeking into the first screen so the splash ring can fly into it */}
        <div className="hero-visual relative mx-auto mt-10 w-full min-w-0 max-w-[21rem] sm:max-w-[26rem] md:mt-0 md:max-w-none">
          <HeroVisual />
        </div>
      </div>
    </section>
  );
}
