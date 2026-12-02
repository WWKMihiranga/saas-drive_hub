"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, BadgeCheck, Clock, Languages, MapPin, Phone, Star, Users } from "lucide-react";
import { Photo } from "@/components/ui/Photo";
import { PersonAvatar, SchoolMark, Stars } from "@/components/ui/Brand";
import { PackageCard } from "@/components/domain/PackageCard";
import { SchoolMap } from "@/components/domain/SchoolMap";
import { ClassIcon, fromPrice } from "@/components/domain/bits";
import { Reveal } from "@/components/motion/Reveal";
import { CountUp } from "@/components/motion/CountUp";
import { LOCALE_LABEL, useT, type I18nKey } from "@/lib/i18n";
import type { PhotoKey } from "@/lib/media";
import type { Review, SchoolProfileData, VehicleClass } from "@/lib/types";
import { cn, fmtDate, rs } from "@/lib/format";

const TABS = ["About", "Packages", "Branches", "Instructors", "Reviews"] as const;
const REVIEWS_SHOWN = 4;

export function SchoolProfile({ data, reviews }: { data: SchoolProfileData; reviews: Review[] }) {
  const t = useT();
  const router = useRouter();
  const { school, branches, instructors, packages } = data;
  const [tab, setTab] = useState<(typeof TABS)[number]>("About");
  const [revCls, setRevCls] = useState<VehicleClass | "">("");
  const [allReviews, setAllReviews] = useState(false);
  const revClasses = [...new Set(reviews.map((r) => r.cls))];
  const revFiltered = reviews.filter((r) => !revCls || r.cls === revCls);
  const revVisible = allReviews ? revFiltered : revFiltered.slice(0, REVIEWS_SHOWN);
  const minPrice = fromPrice(school);

  const go = (id: string) => {
    setTab(id as (typeof TABS)[number]);
    document.getElementById(id.toLowerCase())?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="pb-28 lg:pb-20">
      {/* Header: only what decides "is this my school?" — name, where, verified, what they teach,
          price and the next step. Story and contact details live in the About section below. */}
      <section className="relative">
        <div className="mx-auto max-w-[75rem] px-4 pt-4 sm:px-6 lg:px-8">
          <Link href="/schools/" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-base-content">
            <ArrowLeft className="size-4" aria-hidden /> All schools
          </Link>
        </div>
        <div className="mx-auto mt-5 grid max-w-[75rem] grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12 lg:px-8">
          <div className="min-w-0">
            <div className="flex items-center gap-4">
              <SchoolMark monogram={school.monogram} hue={school.hue} size="lg" />
              <div className="min-w-0">
                <h1 className="t-h1">{school.name}</h1>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-4 shrink-0" aria-hidden /> {school.town}
                    {school.district !== school.town && `, ${school.district}`}
                  </span>
                  {school.verified ? (
                    <span className="inline-flex items-center gap-1 font-medium text-success">
                      <BadgeCheck className="size-4 shrink-0" aria-hidden /> {t("common.verified")}
                    </span>
                  ) : (
                    <span className="font-medium text-warning">Awaiting verification</span>
                  )}
                </p>
              </div>
            </div>
            <p className="mt-5 max-w-xl text-lg text-muted">{school.tagline}</p>
            <ul className="mt-5 flex flex-wrap gap-2" aria-label="Vehicles taught">
              {school.classes.map((c) => (
                <li key={c} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-base-300 bg-base-100 px-3 text-sm font-medium">
                  <ClassIcon cls={c} className="size-4" /> {t(`class.${c}` as I18nKey)}
                </li>
              ))}
            </ul>
            {/* Desktop actions (phones and tablets use the sticky bar at the bottom) */}
            <div className="mt-8 hidden items-center gap-3 lg:flex">
              <Link href={`/schools/${school.slug}/enrol/`} className="btn btn-primary h-12 rounded-xl px-6">
                {t("common.enrol")}
              </Link>
              <button type="button" onClick={() => go("Packages")} className="btn h-12 rounded-xl border-base-300 bg-base-100 px-5">
                See packages
              </button>
              <p className="ml-3 text-sm text-muted">
                from <span className="font-heading text-lg font-extrabold text-base-content tnum">{rs(minPrice)}</span>
              </p>
            </div>
          </div>
          <div className="min-w-0">
            <Gallery photos={school.photos as PhotoKey[]} />
          </div>
        </div>
      </section>

      {/* Stats strip (R1) */}
      <section className="mt-10 border-y border-base-300">
        <div className="mx-auto grid max-w-[75rem] grid-cols-2 px-4 sm:px-6 md:grid-cols-4 lg:px-8">
          {[
            [<CountUp key="b" value={school.passRate} suffix="%" />, "pass first try"],
            [<span key="c" className="inline-flex items-center gap-2"><CountUp value={school.rating} format={(n) => n.toFixed(1)} /><Star className="size-7 fill-primary text-primary" aria-hidden /></span>, `${school.reviewCount} ${t("common.reviews")}`],
            [<CountUp key="d" value={school.yearsActive} />, "years teaching"],
            [<CountUp key="e" value={branches.length} />, branches.length === 1 ? "branch" : "branches"],
          ].map(([v, l], i) => (
            <div key={i} className={cn("py-6", i % 2 === 1 && "border-l border-base-300 pl-5 md:pl-8", i >= 2 && "border-t border-base-300 md:border-t-0", i === 2 && "md:border-l md:pl-8")}>
              <p className="t-stat !text-4xl">{v}</p>
              <p className="mt-1 text-sm text-muted">{l as string}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Sticky section tabs */}
      <div className="sticky top-16 z-20 border-b border-base-300 bg-page/90 backdrop-blur-md">
        <div className="no-scrollbar mx-auto flex max-w-[75rem] gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8" role="tablist">
          {TABS.map((x) => (
            <button key={x} role="tab" aria-selected={tab === x} onClick={() => go(x)} className={cn("t-eyebrow shrink-0 border-b-2 px-3 py-4", tab === x ? "border-primary" : "border-transparent text-muted hover:text-base-content")}>
              {x}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto max-w-[75rem] space-y-16 px-4 pt-10 sm:px-6 lg:px-8">
        <section id="about" className="grid scroll-mt-32 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            <h2 className="t-h2">About</h2>
            <p className="mt-4 max-w-2xl text-[1.05rem] leading-relaxed">{school.about}</p>
          </div>
          <dl className="self-start divide-y divide-base-300 border-y border-base-300 text-sm lg:mt-2">
            <Fact icon={Languages} label="Lessons in" value={school.languages.map((l) => LOCALE_LABEL[l]).join(" · ")} />
            <Fact icon={Users} label="Instructors" value={`${instructors.length}${school.femaleInstructors ? ", incl. female" : ""}`} />
            {school.verified && <Fact icon={BadgeCheck} label="DMT registration" value={<span className="tnum">{school.dmtReg}</span>} />}
            <Fact
              icon={Phone}
              label="Call"
              value={
                <a href={`tel:${school.phone.replace(/\s/g, "")}`} className="whitespace-nowrap underline-offset-2 hover:underline">
                  {school.phone}
                </a>
              }
            />
          </dl>
        </section>

        <section id="packages" className="scroll-mt-32">
          <h2 className="t-h2">Packages</h2>
          <p className="mt-2 text-muted">Prices include theory classes and the vehicle for your trial. Pay a deposit to start; the rest in instalments.</p>
          <div className="no-scrollbar -mx-4 mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
            {packages.map((p, i) => (
              <Reveal key={p.id} delay={i * 70} className="w-[85%] shrink-0 snap-start sm:w-auto">
                <PackageCard pkg={p} hue={school.hue} onEnrol={() => router.push(`/schools/${school.slug}/enrol/?pkg=${p.id}`)} />
              </Reveal>
            ))}
          </div>
        </section>

        <section id="branches" className="scroll-mt-32">
          <h2 className="t-h2">Branches</h2>
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-3">
              {branches.map((b, i) => (
                <div key={b.id} className="card-surface flex gap-4 p-5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-heading text-sm font-extrabold text-[#161a2b]">{i + 1}</span>
                  <div>
                    <p className="font-semibold">{b.name}</p>
                    <p className="text-sm text-muted">{b.address}</p>
                    <p className="mt-2 flex items-center gap-1.5 text-sm">
                      <Clock className="size-4 text-muted" aria-hidden /> {b.hours}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <SchoolMap pins={branches.map((b, i) => ({ id: b.id, n: i + 1, lat: b.lat, lon: b.lon, label: b.name }))} className="aspect-[4/3] w-full" />
          </div>
        </section>

        <section id="instructors" className="scroll-mt-32">
          <h2 className="t-h2">Instructors</h2>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {instructors.map((ins) => (
              <div key={ins.id} className="card-surface p-5">
                <PersonAvatar name={ins.name} size="lg" />
                <p className="mt-3 font-semibold">{ins.name}</p>
                <p className="text-sm text-muted">
                  {ins.years} years · {ins.languages.map((l) => LOCALE_LABEL[l]).join(", ")}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <Stars value={ins.rating} />
                  <span className="text-sm font-semibold">{ins.rating.toFixed(1)}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {ins.classes.map((c) => (
                    <span key={c} className="rounded-full bg-base-200 px-2 py-0.5 text-xs font-medium">
                      {t(`class.${c}` as I18nKey)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="reviews" className="scroll-mt-32">
          <h2 className="t-h2">Reviews</h2>
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
            {/* Summary: real average and total; filter by what the reviewer learned to drive */}
            <aside className="card-surface h-fit p-5 sm:p-6 lg:sticky lg:top-36">
              <div className="flex items-end gap-3 lg:block">
                <p className="t-stat">{school.rating.toFixed(1)}</p>
                <div className="pb-1 lg:mt-3 lg:pb-0">
                  <Stars value={school.rating} className="[&_svg]:size-4" />
                  <p className="mt-1 text-sm text-muted">
                    {school.reviewCount} {t("common.reviews")}
                  </p>
                </div>
              </div>
              <p className="mt-4 flex gap-2 border-t border-base-300 pt-4 text-sm text-muted">
                <BadgeCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> Only students who completed an enrolment can leave a review.
              </p>
              {revClasses.length > 1 && (
                <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter reviews by vehicle">
                  {(["", ...revClasses] as const).map((c) => (
                    <button
                      key={c || "all"}
                      type="button"
                      aria-pressed={revCls === c}
                      onClick={() => (setRevCls(c), setAllReviews(false))}
                      className={cn(
                        "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors",
                        revCls === c ? "border-transparent bg-[#161a2b] text-white dark:bg-primary dark:text-[#0e111b]" : "border-base-300 bg-base-100 hover:border-field",
                      )}
                    >
                      {c ? <ClassIcon cls={c} className="size-4" /> : null}
                      {c ? t(`class.${c}` as I18nKey) : "All"}
                    </button>
                  ))}
                </div>
              )}
            </aside>

            <div className="min-w-0">
              {revVisible.length ? (
                <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
                  {revVisible.map((r) => (
                    <article key={r.id} className="card-surface flex h-full flex-col p-5">
                      <div className="flex items-center justify-between gap-3">
                        <Stars value={r.rating} />
                        <time className="text-xs text-muted" dateTime={r.date}>
                          {fmtDate(r.date)}
                        </time>
                      </div>
                      <p className="mt-3 flex-1 leading-relaxed">“{r.text}”</p>
                      <div className="mt-4 flex items-center gap-3 border-t border-base-300 pt-4">
                        <PersonAvatar name={r.author} size="sm" />
                        <div className="min-w-0 flex-1 leading-tight">
                          <p className="truncate text-sm font-semibold">{r.author}</p>
                          <p className="truncate text-xs text-muted">{r.town}</p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-base-200 px-2.5 py-1 text-xs font-medium">
                          <ClassIcon cls={r.cls} className="size-3.5" /> {t(`class.${r.cls}` as I18nKey)}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="card-surface p-6 text-muted">No reviews yet.</p>
              )}
              {revFiltered.length > REVIEWS_SHOWN && !allReviews && (
                <button type="button" onClick={() => setAllReviews(true)} className="btn mt-4 h-11 w-full rounded-xl border-base-300 bg-base-100 sm:w-auto">
                  Show all {revFiltered.length} reviews
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Sticky enrol CTA on phones */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-base-300 bg-base-100/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
          <div>
            <p className="text-xs text-muted">Courses from</p>
            <p className="font-heading text-lg font-extrabold tnum">{rs(minPrice)}</p>
          </div>
          <Link href={`/schools/${school.slug}/enrol/`} className="btn btn-primary h-12 rounded-xl px-6">
            {t("common.enrol")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function Fact({ icon: Icon, label, value }: { icon: typeof Phone; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3.5">
      <Icon className="size-4 shrink-0 text-muted" aria-hidden />
      <dt className="w-32 shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 font-medium">{value}</dd>
    </div>
  );
}

/** Photo mosaic: 3 → large + two stacked; 2 → large + one tall; 1 → single wide photo. */
function Gallery({ photos }: { photos: PhotoKey[] }) {
  const [main, ...rest] = photos.slice(0, 3);
  if (!main) return null;
  if (!rest.length) return <Photo name={main} className="aspect-[16/10] w-full" priority sizes="(min-width: 1024px) 560px, 100vw" />;
  return (
    <div className="grid aspect-[16/10] grid-cols-3 grid-rows-2 gap-2 sm:gap-3">
      <Photo name={main} className="col-span-2 row-span-2 h-full" priority sizes="(min-width: 1024px) 380px, 66vw" />
      {rest.map((p) => (
        <Photo key={p} name={p} className={cn("h-full", rest.length === 1 && "row-span-2")} sizes="(min-width: 1024px) 190px, 33vw" />
      ))}
    </div>
  );
}
