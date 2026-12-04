"use client";
import { packageTitle } from "@/lib/licence";
import Link from "next/link";
import { useMemo } from "react";
import { AlarmClock, ArrowRight, CalendarClock, CalendarPlus, MapPin, Wallet } from "lucide-react";
import { useStudentView } from "@/lib/hooks";
import { ReviewPrompt } from "@/components/domain/ReviewPrompt";
import { useT } from "@/lib/i18n";
import { StageTracker } from "@/components/domain/StageTracker";
import { Card, EmptyState, EventRow, PageHeader, ProgressRing, ReadinessBadge } from "@/components/domain/portal";
import { SchoolMark } from "@/components/ui/Brand";
import { Reveal } from "@/components/motion/Reveal";
import { skillScore, balance } from "@/lib/rules";
import { cn, fmtDate, fmtDay, fmtRange, rs } from "@/lib/format";

export default function StudentHome() {
  const t = useT();
  const { data, student, enrolments, courses, events, deadlines, primary, dates } = useStudentView();
  // The medical and permit belong to the learner, not the course: one row each, however many courses.
  const keyDates = Object.values(
    deadlines
      .filter((d) => d.daysLeft >= 0)
      .reduce<Record<string, (typeof deadlines)[number] & { schools: Set<string> }>>((acc, d) => {
        const k = `${d.kind}-${fmtDate(d.date)}`;
        (acc[k] ??= { ...d, schools: new Set() }).schools.add(d.schoolId);
        return acc;
      }, {}),
  ).slice(0, 3);
  const now = new Date();
  const upcoming = useMemo(() => events.filter((e) => new Date(e.end) > now && e.status === "scheduled").slice(0, 4), [events]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = upcoming[0];
  const totalBalance = courses.reduce((a, e) => a + balance(e), 0);
  const first = student.name.split(" ")[0];
  const nameOf = (id?: string) => data.instructors.find((i) => i.id === id)?.name;
  const veh = (id?: string) => data.vehicles.find((v) => v.id === id);

  if (!primary) return null;
  const pkg = data.packages.find((p) => p.id === primary.packageId)!;
  const lessonsDone = data.events.filter((e) => e.enrolmentId === primary.id && e.type === "lesson" && e.status === "completed").length;
  const score = skillScore(primary.skills);

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={`${t("student.hello")}, ${first}`} title="Your licence journey" sub={`${packageTitle(pkg)} (${pkg.transmission}) at ${data.schools.find((s) => s.id === primary.schoolId)?.name}`} />

      <ReviewPrompt enrolments={enrolments} events={data.events} reviews={data.reviews} schools={data.schools} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Next up */}
        <Reveal className="lg:col-span-2">
          <div className="relative isolate overflow-hidden rounded-[1.25rem] bg-band p-6 text-white dark:ring-1 dark:ring-white/10">
            <span className="pointer-events-none absolute -right-16 -top-20 -z-10 size-56 rounded-full border-[18px] border-primary/25 sm:border-primary/60" aria-hidden />
            <p className="t-eyebrow text-primary">{t("student.next")}</p>
            {next ? (
              <>
                <p className="mt-2 font-heading text-2xl font-extrabold">{next.title}</p>
                <p className="mt-1 text-white/80">
                  {fmtDay(next.start)}, {fmtRange(next.start, next.end)}
                </p>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/70">
                  {next.instructorId && <span>With {nameOf(next.instructorId)}</span>}
                  {next.vehicleId && (
                    <span>
                      {veh(next.vehicleId)?.model} ({veh(next.vehicleId)?.transmission})
                    </span>
                  )}
                  {next.pickup && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5" aria-hidden /> Pickup: {next.pickup}
                    </span>
                  )}
                </div>
                <div className="relative mt-6 flex flex-wrap gap-2">
                  <Link href="/student/calendar/" className="btn btn-primary btn-sm h-10 rounded-xl px-4">
                    Open calendar
                  </Link>
                  <Link href="/student/book/" className="btn btn-sm h-10 rounded-xl border-white/20 bg-white/10 px-4 text-white hover:bg-white/20">
                    <CalendarPlus className="size-4" aria-hidden /> Book another
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="mt-2 font-heading text-2xl font-extrabold">Nothing booked yet</p>
                <p className="mt-1 max-w-lg text-white/80">
                  {primary.permitDate ? "Pick a free slot with your instructor to book your first lesson." : "Your school books your medical and written test. Practical lessons open once you have your learner's permit."}
                </p>
                <div className="relative mt-6 flex flex-wrap gap-2">
                  {primary.permitDate ? (
                    <Link href="/student/book/" className="btn btn-primary btn-sm h-10 rounded-xl px-4">
                      <CalendarPlus className="size-4" aria-hidden /> Book a lesson
                    </Link>
                  ) : (
                    <Link href="/student/journey/" className="btn btn-primary btn-sm h-10 rounded-xl px-4">
                      See your next steps
                    </Link>
                  )}
                </div>
              </>
            )}
          </div>
        </Reveal>

        {/* Progress */}
        <Reveal delay={60}>
          <Card className="flex h-full flex-col items-center justify-center text-center">
            <ProgressRing value={score} label={t("student.progress")} />
            <div className="mt-3">
              <ReadinessBadge skills={primary.skills} licensed={primary.stage === "licensed"} />
            </div>
            <p className="mt-2 text-sm text-muted">
              {lessonsDone} of {primary.lessonsTotal} lessons done
            </p>
            <Link href="/student/progress/" className="mt-3 text-sm font-semibold underline decoration-primary decoration-2 underline-offset-4">
              See skills
            </Link>
          </Card>
        </Reveal>
      </div>

      <Reveal>
        <Card title="Where you are">
          <StageTracker stage={primary.stage} startStage={primary.startStage} dates={{ medical: primary.medicalDate, written: primary.writtenDate, permit: primary.permitDate, trial: primary.trialDate }} />
        </Card>
      </Reveal>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Reveal className="lg:col-span-2">
          <Card title="Coming up" action={<Link href="/student/calendar/" className="text-sm font-semibold text-accent-text">{t("common.seeAll")}</Link>}>
            <div className="space-y-2">
              {upcoming.map((ev) => (
                <EventRow key={ev.id} ev={ev} showDay sub={ev.instructorId ? nameOf(ev.instructorId) : ev.note} />
              ))}
              {upcoming.length === 0 && (
                <EmptyState inCard icon={CalendarClock} title="Nothing coming up yet">
                  Your medical, written test, lessons and theory classes show here as soon as they&apos;re booked.
                </EmptyState>
              )}
            </div>
          </Card>
        </Reveal>
        <div className="space-y-5">
          <Reveal delay={60}>
            <Card title={t("student.keyDates")}>
              <ul className="space-y-3">
                {keyDates.map((d) => (
                    <li key={d.id} className="flex items-center gap-3">
                      <span className={cn("flex size-10 shrink-0 flex-col items-center justify-center rounded-xl text-center leading-none", d.daysLeft <= 14 ? "bg-warning text-warning-content" : "bg-base-200 dark:bg-base-300")}>
                        <span className="font-heading text-sm font-extrabold">{d.daysLeft === 0 ? "Now" : d.daysLeft}</span>
                        {d.daysLeft > 0 && <span className="text-[0.55rem] uppercase">{d.daysLeft === 1 ? "day" : "days"}</span>}
                      </span>
                      <div className="min-w-0 text-sm">
                        <p className="font-semibold">{d.kind === "earliestTrial" ? "Earliest trial date" : d.kind === "permit" ? "Learner's permit expires" : "Medical expires"}</p>
                        <p className="text-muted">
                          {fmtDate(d.date)},{" "}
                          {d.schools.size > 1 ? "All your courses" : data.schools.find((s) => s.id === d.schoolId)?.name.split(" ").slice(0, 2).join(" ")}
                        </p>
                      </div>
                    </li>
                  ))}
              </ul>
              {dates?.earliestTrial && (
                <p className="mt-4 flex items-start gap-2 rounded-xl bg-base-200 p-3 text-xs text-muted">
                  <AlarmClock className="mt-0.5 size-4 shrink-0" aria-hidden /> We'll remind you 30, 14 and 3 days before each date.
                </p>
              )}
            </Card>
          </Reveal>
          <Reveal delay={120}>
            <Card>
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-content">
                  <Wallet className="size-5" aria-hidden />
                </span>
                <div className="flex-1">
                  <p className="text-sm text-muted">{t("common.balance")}</p>
                  <p className="font-heading text-xl font-extrabold tnum">{rs(totalBalance)}</p>
                </div>
                <Link href="/student/payments/" className="btn btn-primary btn-sm h-10 rounded-xl">
                  {t("common.pay")}
                </Link>
              </div>
            </Card>
          </Reveal>
        </div>
      </div>

      {courses.length > 1 && (
        <Reveal>
          <Card title="Your courses">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {courses.map((e) => {
                const s = data.schools.find((x) => x.id === e.schoolId)!;
                const p = data.packages.find((x) => x.id === e.packageId)!;
                // Each course opens its own licence journey; one whose deposit isn't paid opens Payments.
                const unpaid = e.status === "pending";
                return (
                  <Link
                    key={e.id}
                    href={unpaid ? "/student/payments/" : `/student/journey/#course-${e.id}`}
                    className="flex items-center gap-3 rounded-2xl border border-base-300 p-3 hover:bg-base-200"
                  >
                    <SchoolMark monogram={s.monogram} hue={s.hue} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {packageTitle(p)} <span className="font-normal text-muted">at {s.name}</span>
                      </p>
                      <p className="text-xs text-muted">
                        {unpaid ? <span className="font-semibold text-accent-text">Deposit not paid</span> : e.status === "completed" ? "Completed" : t(`stage.${e.stage}` as never)}
                      </p>
                    </div>
                    <ArrowRight className="size-4 text-accent" aria-hidden />
                  </Link>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-muted">Each school only sees its own enrolment with you.</p>
          </Card>
        </Reveal>
      )}
    </div>
  );
}
