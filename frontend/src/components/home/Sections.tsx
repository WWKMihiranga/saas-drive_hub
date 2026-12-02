"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, BellRing, CalendarCheck2, CreditCard, Quote, Search, Trophy } from "lucide-react";
import { useT, type I18nKey } from "@/lib/i18n";
import { buildSeed } from "@/lib/seed";
import { Reveal } from "@/components/motion/Reveal";
import { CountUp } from "@/components/motion/CountUp";
import { Photo } from "@/components/ui/Photo";
import { ArrowLink, ClassIcon, SchoolCard, SectionHeading } from "@/components/domain/bits";
import { SchoolMap, type MapPin } from "@/components/domain/SchoolMap";
import { PersonAvatar, Stars } from "@/components/ui/Brand";
import { StageTracker } from "@/components/domain/StageTracker";
import type { PhotoKey } from "@/lib/media";
import type { FeaturedReview, PublicStats, SchoolSummary, VehicleClass } from "@/lib/types";
import { cn, rs } from "@/lib/format";

/* ------------------------------- Stats -------------------------------- */
export function StatsStrip({ stats }: { stats: PublicStats }) {
  const t = useT();
  const carFrom = stats.carFrom ?? 0;
  const items = [
    { v: <CountUp value={stats.activeSchools} />, l: t("stats.schools") },
    { v: <CountUp value={stats.avgPassRate} suffix="%" />, l: t("stats.pass") },
    { v: <CountUp value={carFrom / 1000} prefix={"Rs\u00a0"} suffix="k" format={(n) => n.toFixed(1)} />, l: t("stats.from") },
    { v: <CountUp value={3} />, l: t("stats.langs") },
  ];
  return (
    <section aria-label="Platform at a glance" className="border-y border-base-300">
      <div className="mx-auto grid max-w-[75rem] grid-cols-2 px-4 sm:px-6 md:grid-cols-4 lg:px-8">
        {items.map((it, i) => (
          <div key={i} className={cn("py-8 md:py-10", i % 2 === 1 && "border-l border-base-300 pl-5 md:pl-8", i >= 2 && "border-t border-base-300 md:border-t-0", i === 2 && "md:border-l md:pl-8")}>
            <p className="t-stat">{it.v}</p>
            <p className="mt-2 max-w-[12rem] text-sm text-muted">{it.l}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------- Category cards ---------------------------- */
const CATS: { cls: VehicleClass; photo: PhotoKey; position?: string }[] = [
  { cls: "B", photo: "whiteSedan", position: "55% 60%" },
  { cls: "A", photo: "motorcycle" },
  { cls: "B1", photo: "tukStreet" },
  { cls: "C", photo: "bus" },
];

/**
 * Four photo cards, one per licence class, so every option is visible at a glance.
 * Phones: swipeable row (like the reviews). Tablets: 2 × 2. Desktop: 4 across.
 */
export function CategoryShowcase({ stats }: { stats: PublicStats }) {
  const t = useT();
  return (
    <section className="cv-auto py-20 lg:py-28">
      <div className="mx-auto max-w-[75rem] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <SectionHeading eyebrow="Car · Motorcycle · Three-wheeler · Heavy" title={t("cat.title")} />
          <ArrowLink href="/schools/">{t("common.seeAll")}</ArrowLink>
        </div>
        <div className="no-scrollbar -mx-4 mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:mt-12 lg:grid-cols-4">
          {CATS.map((c, i) => {
            const cs = stats.classes[c.cls];
            const min = (tr: "manual" | "auto") => (tr === "manual" ? cs?.manualFrom : cs?.autoFrom) ?? null;
            const weeks = cs?.avgWeeks ?? 0;
            const lessons = cs?.avgLessons ?? 0;
            const label = t(`class.${c.cls}` as I18nKey);
            return (
              <Reveal key={c.cls} delay={i * 70} className="w-[78%] shrink-0 snap-start sm:w-auto">
                <Link href={`/schools/?cls=${c.cls}`} className="card-surface lift group flex h-full flex-col overflow-hidden" aria-label={`${label}: ${t("cat.cta")}`}>
                  <div className="relative">
                    <Photo
                      name={c.photo}
                      rounded={false}
                      position={c.position}
                      className="aspect-[4/3] [&_img]:transition-transform [&_img]:duration-700 [&_img]:ease-out group-hover:[&_img]:scale-105"
                      sizes="(min-width: 1024px) 280px, (min-width: 640px) 50vw, 78vw"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0e111b]/80 via-[#0e111b]/15 to-transparent" aria-hidden />
                    <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-base-100/90 px-2.5 py-1 text-xs font-bold text-base-content backdrop-blur-sm">
                      <ClassIcon cls={c.cls} className="size-3.5" /> Class {c.cls}
                    </span>
                    <div className="absolute inset-x-4 bottom-3 text-white">
                      <h3 className="font-heading text-2xl font-extrabold uppercase leading-tight">{label}</h3>
                      <p className="text-sm text-white/80">
                        ~{weeks} {t("cat.weeks")} · ~{lessons} {t("cat.lessons")}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-4 sm:p-5">
                    <p className="text-xs text-muted">Courses {t("cat.from")}</p>
                    <dl className="mt-1.5 grid grid-cols-2 divide-x divide-base-300">
                      <Fare label="Manual" price={min("manual")} />
                      <Fare label="Automatic" price={min("auto")} className="pl-4" />
                    </dl>
                    <span className="arrow-link mt-auto pt-4 text-base-content">
                      {t("cat.cta")}
                      <ArrowRight className="size-4 text-accent transition-transform group-hover:translate-x-1" aria-hidden />
                    </span>
                  </div>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Fare({ label, price, className }: { label: string; price: number | null; className?: string }) {
  return (
    <div className={cn("min-w-0 pr-4", className)}>
      <dt className="text-[0.7rem] font-semibold uppercase tracking-wide text-muted">{label}</dt>
      {price ? (
        <dd className="mt-0.5 whitespace-nowrap font-heading font-extrabold leading-tight tnum">{rs(price)}</dd>
      ) : (
        <dd className="mt-0.5 whitespace-nowrap text-sm leading-tight text-muted">Not offered</dd>
      )}
    </div>
  );
}

/* ------------------------- How it works (R2 band) --------------------- */
export function HowItWorks() {
  const t = useT();
  const steps = [
    { icon: Search, title: t("how.s1"), d: t("how.s1d") },
    { icon: CreditCard, title: t("how.s2"), d: t("how.s2d") },
    { icon: CalendarCheck2, title: t("how.s3"), d: t("how.s3d") },
    { icon: Trophy, title: t("how.s4"), d: t("how.s4d") },
  ];
  return (
    <section className="diagonal-top relative bg-band pb-20 pt-28 text-band-fg lg:pb-28 lg:pt-40">
      <div className="mx-auto grid max-w-[75rem] gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16 lg:px-8">
        <Reveal>
          <p className="t-eyebrow text-primary">4 steps</p>
          <h2 className="t-h2 mt-2 text-white">{t("how.title")}</h2>
          <Photo name="wheelHands" duotone className="mt-8 aspect-[4/5] w-full max-w-md" sizes="(min-width: 1024px) 440px, 90vw" />
        </Reveal>
        <ol className="relative space-y-2 self-center">
          <span className="absolute bottom-6 left-[1.6rem] top-6 w-px bg-white/15" aria-hidden />
          {steps.map((s, i) => (
            <Reveal as="li" key={i} delay={i * 90} className="relative flex gap-5 rounded-2xl p-4 transition-colors hover:bg-white/5">
              <span className="relative z-10 flex size-[3.25rem] shrink-0 items-center justify-center rounded-2xl bg-primary text-[#161a2b]">
                <s.icon className="size-6" aria-hidden />
              </span>
              <div>
                <p className="font-heading text-sm font-bold text-primary">0{i + 1}</p>
                <h3 className="mt-0.5 font-heading text-xl font-bold text-white">{s.title}</h3>
                <p className="mt-1.5 max-w-md text-white/70">{s.d}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* --------------------------- Schools near you ------------------------- */
export function SchoolsNear({ schools }: { schools: SchoolSummary[] }) {
  const t = useT();
  const [sel, setSel] = useState(schools[0]?.id);
  const pins: MapPin[] = useMemo(
    () => schools.flatMap((s, i) => (s.pin ? [{ id: s.id, n: i + 1, lat: s.pin.lat, lon: s.pin.lon, label: s.name }] : [])),
    [schools],
  );
  return (
    <section className="cv-auto py-20 lg:py-28">
      <div className="mx-auto max-w-[75rem] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <SectionHeading eyebrow="Map" title={t("near.title")} sub={t("near.sub")} />
          <ArrowLink href="/schools/">{t("common.seeAll")}</ArrowLink>
        </div>
        <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <Reveal className="order-2 space-y-3 lg:order-1">
            {schools.slice(0, 4).map((s, i) => (
              <SchoolCard key={s.id} school={s} n={i + 1} active={sel === s.id} onHover={() => setSel(s.id)} />
            ))}
          </Reveal>
          <Reveal className="order-1 lg:order-2">
            <SchoolMap pins={pins} selected={sel} onSelect={setSel} className="aspect-[4/5] w-full sm:aspect-[5/4] lg:sticky lg:top-24 lg:aspect-[4/5]" />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* --------------------------- Journey preview -------------------------- */
export function JourneyPreview() {
  const t = useT();
  const demo = useMemo(() => buildSeed(new Date("2026-11-16T09:00:00")), []);
  const e = demo.enrolments[0];
  return (
    <section className="cv-auto bg-base-200 py-20 lg:py-28">
      <div className="mx-auto grid max-w-[75rem] items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
        <Reveal>
          <SectionHeading eyebrow="For learners" title={t("journey.title")} sub={t("journey.sub")} />
          <ul className="mt-8 space-y-4">
            {[
              [BellRing, "Reminders 30, 14 and 3 days before your medical or permit expires"],
              [CalendarCheck2, "Book, move or cancel lessons yourself, up to 12 hours before"],
              [Trophy, "A trial-readiness score built from your instructor's notes after every lesson"],
            ].map(([Icon, text], i) => {
              const I = Icon as typeof BellRing;
              return (
                <li key={i} className="flex gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-content">
                    <I className="size-[1.1rem]" aria-hidden />
                  </span>
                  <span className="pt-1.5">{text as string}</span>
                </li>
              );
            })}
          </ul>
          <Link href="/login/" className="btn btn-secondary mt-8 h-12 rounded-xl px-6">
            Try the student app <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Reveal>
        <Reveal delay={120} className="flex justify-center">
          {/* phone frame built in HTML, not an image */}
          <div className="w-[19rem] rounded-[2.6rem] border-[10px] border-[#161a2b] bg-base-100 p-4 shadow-float sm:w-[21rem]">
            <div className="mx-auto mb-4 h-1.5 w-20 rounded-full bg-base-300" aria-hidden />
            <p className="text-xs text-muted">{t("student.hello")},</p>
            <p className="font-heading text-xl font-extrabold">Dilini</p>
            <div className="mt-4 rounded-2xl bg-[#161a2b] p-4 text-white">
              <p className="t-eyebrow text-primary">{t("student.next")}</p>
              <p className="mt-1 font-semibold">Car lesson · Tomorrow 7.30 am</p>
              <p className="text-sm text-white/70">Chandani P. · Toyota Vitz (auto)</p>
            </div>
            <div className="mt-4">
              <StageTracker stage={e.stage} compact />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-base-200 p-3">
                <p className="text-xs text-muted">{t("student.progress")}</p>
                <p className="font-heading text-2xl font-extrabold">72%</p>
              </div>
              <div className="rounded-2xl bg-base-200 p-3">
                <p className="text-xs text-muted">Trial from</p>
                <p className="font-heading text-lg font-extrabold">in 14 days</p>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* -------------------------------- Reviews ----------------------------- */
export function Reviews({ items }: { items: FeaturedReview[] }) {
  const t = useT();
  return (
    <section className="cv-auto py-20 lg:py-28">
      <div className="mx-auto max-w-[75rem] px-4 sm:px-6 lg:px-8">
        <SectionHeading eyebrow="Reviews from enrolled students only" title={t("reviews.title")} />
        <div className="no-scrollbar -mx-4 mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-3">
          {items.map((r, i) => {
            return (
              <Reveal as="article" key={r.id} delay={(i % 3) * 80} className="card-surface w-[85%] shrink-0 snap-start p-6 md:w-auto">
                <Quote className="size-6 text-primary" aria-hidden />
                <p className="mt-3 text-[0.95rem] leading-relaxed">{r.text}</p>
                <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <PersonAvatar name={r.author} size="sm" />
                  <div className="min-w-[6rem] flex-1 leading-tight">
                    <p className="text-sm font-semibold">
                      {r.author} <span className="font-normal text-muted">· {r.town}</span>
                    </p>
                    <p className="truncate text-xs text-muted">{r.schoolName}</p>
                  </div>
                  <Stars value={r.rating} />
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ Schools CTA --------------------------- */
export function SchoolsCta() {
  const t = useT();
  return (
    <section className="px-4 pb-20 sm:px-6 lg:px-8 lg:pb-28">
      <Reveal className="relative mx-auto max-w-[75rem] overflow-hidden rounded-[2rem] bg-primary text-[#161a2b]">
        <div className="grid items-center gap-8 p-8 sm:p-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div>
            <p className="t-eyebrow">{t("nav.forSchools")}</p>
            <h2 className="t-h2 mt-2">{t("schoolsCta.title")}</h2>
            <p className="mt-3 max-w-xl text-[#161a2b]/80 sm:text-lg">{t("schoolsCta.sub")}</p>
            <Link href="/for-schools/" className="btn mt-7 h-12 rounded-xl border-0 bg-[#161a2b] px-6 text-white hover:bg-[#262b40]">
              {t("schoolsCta.btn")} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <Photo name="testInstructor" className="hidden aspect-[4/3] w-full lg:block" sizes="420px" />
        </div>
        <span className="pointer-events-none absolute -bottom-16 -right-10 font-heading text-[14rem] font-extrabold leading-none text-[#161a2b]/[0.07]" aria-hidden>
          LK
        </span>
      </Reveal>
    </section>
  );
}
