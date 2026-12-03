"use client";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Banknote, Bike, Bus, Car, CreditCard, Landmark, MapPin, QrCode, Smartphone, Star, Venus } from "lucide-react";
import { cn, rs } from "@/lib/format";
import type { PaymentMethod, SchoolSummary, VehicleClass } from "@/lib/types";
import { SchoolMark } from "@/components/ui/Brand";
import { useT, type I18nKey } from "@/lib/i18n";

/** How a payment was made (Payments page, dashboard, reports). */
export const METHOD_ICON: Record<PaymentMethod, typeof Car> = { cash: Banknote, bank: Landmark, card: CreditCard, lankaqr: QrCode, ezcash: Smartphone };

export function ArrowLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn("arrow-link", className)}>
      {children}
      <svg width="34" height="14" viewBox="0 0 34 14" fill="none" aria-hidden>
        <path d="M0 7h31M25 1l7 6-7 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
}

export function SectionHeading({ eyebrow, title, sub, className, align = "left" }: { eyebrow?: string; title: React.ReactNode; sub?: string; className?: string; align?: "left" | "center" }) {
  return (
    <div className={cn(align === "center" && "mx-auto text-center", "max-w-2xl", className)}>
      {eyebrow && <p className="t-eyebrow text-accent-text">{eyebrow}</p>}
      <h2 className="t-h2 mt-2">{title}</h2>
      {sub && <p className="mt-3 text-base text-muted sm:text-lg">{sub}</p>}
    </div>
  );
}

/** Vehicle-class icon (car, motorcycle, three-wheeler, heavy). */
export function ClassIcon({ cls, className }: { cls: VehicleClass; className?: string }) {
  if (cls === "A") return <Bike className={className} aria-hidden />;
  if (cls === "C") return <Bus className={className} aria-hidden />;
  if (cls === "B1")
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
        <path d="M4 16V9a4 4 0 0 1 4-4h6l4 5v6" />
        <path d="M4 12h14" />
        <path d="M11 5v7" />
        <circle cx="7" cy="17" r="2" />
        <circle cx="18" cy="17" r="2" />
      </svg>
    );
  return <Car className={className} aria-hidden />;
}

/** Cheapest package for a class (or overall); 0 when the school has none. */
export function fromPrice(school: SchoolSummary, cls?: VehicleClass) {
  return school.fromPrice[cls ?? "all"] ?? 0;
}

export function SchoolCard({ school, n, active, onHover, cls }: { school: SchoolSummary; n?: number; active?: boolean; onHover?: () => void; cls?: VehicleClass }) {
  const t = useT();
  const price = fromPrice(school, cls);
  return (
    <Link
      href={`/schools/${school.slug}/`}
      onMouseEnter={onHover}
      onFocus={onHover}
      className={cn(
        // @container: the card adapts to its own width (narrow list column, full width, home page), not the screen
        "card-surface lift group @container block p-4 shadow-card outline-none ring-0 transition-shadow sm:p-5",
        active && "ring-2 ring-primary",
      )}
    >
      {/* Identity: who, where, how good */}
      <div className="flex items-start gap-3.5">
        <div className="relative shrink-0">
          <SchoolMark monogram={school.monogram} hue={school.hue} />
          {n !== undefined && (
            <span className="absolute -left-2 -top-2 flex size-6 items-center justify-center rounded-full bg-primary font-heading text-xs font-extrabold text-[#161a2b] ring-2 ring-base-100">
              {n}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-heading text-base font-bold leading-snug">
            {school.name}
            {/* inline, so it stays right after the name even when the name wraps */}
            {school.verified && <BadgeCheck className="ml-1.5 inline-block size-4 -translate-y-px align-middle text-success" aria-label={t("common.verified")} />}
          </h3>
          <p className="mt-1 flex items-center gap-1 text-sm text-muted">
            <MapPin className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">
              {school.town}
              {school.district !== school.town && `, ${school.district}`}
            </span>
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Star className="size-3.5 fill-primary text-primary" aria-hidden /> {school.rating.toFixed(1)}
              <span className="font-normal text-muted">({school.reviewCount})</span>
            </span>
            <span className="whitespace-nowrap">
              <span className="font-semibold">{school.passRate}%</span> <span className="text-muted">pass first try</span>
            </span>
            {/* A fact about the school, so it sits with the others rather than among the vehicle classes */}
            {school.femaleInstructors && (
              <span className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full bg-base-200 px-2 text-xs font-medium dark:bg-base-300">
                <Venus className="size-3.5 text-accent-text" aria-hidden /> Female instructors
              </span>
            )}
          </p>
        </div>
      </div>

      {/* What they teach | price and next step. Price shows at every width (phones included). */}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-base-300 pt-4">
        <ul className="flex min-w-0 flex-wrap items-center gap-1.5" aria-label="Teaches">
          {school.classes.map((c) => (
            <li key={c} title={t(`class.${c}` as I18nKey)} className="inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-full bg-base-200 px-2 text-xs font-medium dark:bg-base-300">
              <ClassIcon cls={c} className="size-4" />
              {/* narrow cards: icon only (label still read out); wider cards: icon + label */}
              <span className="sr-only @[26rem]:not-sr-only">{t(`class.${c}` as I18nKey)}</span>
            </li>
          ))}
        </ul>
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="text-right leading-tight">
            <p className="text-xs text-muted">{t("cat.from")}</p>
            <p className="font-heading text-base font-extrabold tnum @[26rem]:text-lg">{rs(price)}</p>
          </div>
          <ArrowRight className="size-5 text-accent transition-transform group-hover:translate-x-1" aria-hidden />
        </div>
      </div>
    </Link>
  );
}
