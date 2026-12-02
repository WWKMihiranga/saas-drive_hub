"use client";
import { activeStudentsDelta, collectedDelta } from "@/lib/kpis";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, CalendarCheck, CircleDollarSign, FileWarning, Plus, UserPlus, Users, UserX } from "lucide-react";
import { useSchoolView } from "@/lib/hooks";
import { USE_API } from "@/lib/data/config";
import { useAuth } from "@/lib/data/auth";
import { Card, EventRow, KpiTile, PageHeader } from "@/components/domain/portal";
import { MiniBars } from "@/components/domain/MiniBars";
import { EventDetails } from "@/components/domain/EventDetails";
import { LICENCE_RULES, balance, monthlyIntake } from "@/lib/rules";
import { addDays, addMonths, daysBetween, sameDay, startOfWeek } from "@/lib/dates";
import { cn, fmtDate, greeting, rs } from "@/lib/format";
import type { CalEvent } from "@/lib/types";

export default function SchoolDashboard() {
  const v = useSchoolView();
  const meName = useAuth((s) => s.me?.name);
  const { data, school, enrolments, events, payments, vehicles, instructors, deadlines } = v;
  const [sel, setSel] = useState<CalEvent | null>(null);
  const now = new Date();

  const stats = useMemo(() => {
    const active = enrolments.filter((e) => e.status === "active").length;
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const revenueMonth = payments.filter((p) => p.status === "paid" && new Date(p.date) >= monthStart).reduce((a, p) => a + p.amount, 0);
    const outstanding = enrolments.reduce((a, e) => a + balance(e), 0);
    const overdue = payments.filter((p) => p.status === "overdue");
    const wk = startOfWeek(now);
    const lessonsWeek = events.filter((e) => e.type === "lesson" && e.status !== "cancelled" && new Date(e.start) >= wk && new Date(e.start) < addDays(wk, 7)).length;
    const past = events.filter((e) => e.type === "lesson" && (e.status === "completed" || e.status === "no_show"));
    const noShow = past.length ? Math.round((past.filter((e) => e.status === "no_show").length / past.length) * 100) : 0;
    const months = Array.from({ length: 6 }, (_, i) => {
      const m = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), i - 5);
      const next = addMonths(m, 1);
      return { label: m.toLocaleDateString("en-GB", { month: "short" }), value: payments.filter((p) => p.status === "paid" && new Date(p.date) >= m && new Date(p.date) < next).reduce((a, p) => a + p.amount, 0) };
    });
    return { active, revenueMonth, outstanding, overdue, lessonsWeek, noShow, months };
  }, [enrolments, payments, events]); // eslint-disable-line react-hooks/exhaustive-deps

  const intake = monthlyIntake(data, school.id);
  const cap = LICENCE_RULES.noviceMonthlyCap;
  const today = events.filter((e) => sameDay(e.start, now) && e.status !== "cancelled");
  const docAlerts = [
    ...vehicles.flatMap((veh) =>
      (
        [
          ["Insurance", veh.insuranceExpiry],
          ["Revenue licence", veh.revenueExpiry],
        ] as const
      )
        .filter(([, d]) => daysBetween(now, d) <= 45)
        .map(([k, d]) => ({ id: `${veh.id}${k}`, text: `${k} for ${veh.reg} expires ${fmtDate(d)}`, days: daysBetween(now, d) })),
    ),
    ...instructors.filter((i) => daysBetween(now, i.licenceExpiry) <= 90).map((i) => ({ id: i.id, text: `${i.name}'s instructor licence expires ${fmtDate(i.licenceExpiry)}`, days: daysBetween(now, i.licenceExpiry) })),
  ];
  const soon = deadlines.filter((d) => d.daysLeft >= 0 && d.daysLeft <= 14 && d.kind !== "earliestTrial");
  const studentName = (id?: string) => data.students.find((s) => s.id === id)?.name;

  return (
    <>
      <PageHeader
        eyebrow={`${school.name} · ${now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`}
        title={`${greeting()}, ${(USE_API && meName?.split(" ")[0]) || "Pradeep"}`}
        sub="Here's how the school is doing today."
        actions={
          <>
            <Link href="/school/enrol/" className="btn h-11 rounded-xl border-base-300 bg-base-100">
              <UserPlus className="size-4" aria-hidden /> Enrol walk-in
            </Link>
            <Link href="/school/calendar/" className="btn btn-primary h-11 rounded-xl">
              <Plus className="size-4" aria-hidden /> New lesson
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {/* api mode: real changes (active now vs the 1st; collected so far vs the same days last month). Mock keeps the demo's figures. */}
        <KpiTile label="Active students" value={stats.active} icon={Users} delta={USE_API ? activeStudentsDelta(enrolments) : 8} hint="vs last month" />
        <KpiTile label="Collected this month" value={rs(stats.revenueMonth)} icon={CircleDollarSign} delta={USE_API ? collectedDelta(payments) : 12} hint="vs last month" />
        <KpiTile label="Lessons this week" value={stats.lessonsWeek} icon={CalendarCheck} hint={`${today.filter((e) => e.type === "lesson").length} today`} />
        <KpiTile label="No-show rate" value={`${stats.noShow}%`} icon={UserX} tone={stats.noShow > 8 ? "warning" : "success"} hint="last 3 weeks" />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card title="Today" className="xl:col-span-2" action={<Link href="/school/calendar/" className="text-sm font-semibold text-accent-text">Open calendar</Link>}>
          <div className="max-h-[22rem] space-y-2 overflow-y-auto pr-1">
            {today.length ? today.map((ev) => <EventRow key={ev.id} ev={ev} onClick={() => setSel(ev)} sub={ev.type === "lesson" ? `${studentName(ev.studentId)} · ${data.instructors.find((i) => i.id === ev.instructorId)?.name.split(" ")[0]}` : ev.note} />) : <p className="text-sm text-muted">No lessons today.</p>}
          </div>
        </Card>

        <Card title="Novice intake this month">
          <div className="flex items-end gap-2">
            <p className="font-heading text-4xl font-extrabold tnum">{intake}</p>
            <p className="pb-1 text-muted">of {cap} allowed</p>
          </div>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-base-300" role="progressbar" aria-valuenow={intake} aria-valuemax={cap} aria-label="Monthly novice intake">
            <div className={cn("h-full rounded-full transition-[width] duration-700", intake >= 35 ? "bg-warning" : "bg-primary")} style={{ width: `${Math.min(100, (intake / cap) * 100)}%` }} />
          </div>
          <p className="mt-3 text-sm text-muted">The DMT caps each school at {cap} new learners a month. We warn you at 35 and pause online enrolments at {cap}.</p>
        </Card>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card title="Collected per month" className="xl:col-span-2" action={<span className="text-sm text-muted">Outstanding {rs(stats.outstanding)}</span>}>
          <MiniBars data={stats.months} format={(n) => `${Math.round(n / 1000)}k`} />
        </Card>
        <Card title="Needs attention">
          <ul className="space-y-3">
            {stats.overdue.length > 0 && (
              <li>
                <Link href="/school/payments/" className="flex items-start gap-3 rounded-xl bg-error/10 p-3 text-sm hover:bg-error/15">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-error text-error-content">
                    <AlertTriangle className="size-3.5" aria-hidden />
                  </span>
                  <span>
                    <span className="font-semibold">{stats.overdue.length} overdue instalments</span> · {rs(stats.overdue.reduce((a, p) => a + p.amount, 0))}
                  </span>
                </Link>
              </li>
            )}
            {docAlerts.map((a) => (
              <li key={a.id}>
                <Link href="/school/vehicles/" className="flex items-start gap-3 rounded-xl bg-warning/10 p-3 text-sm hover:bg-warning/15">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-warning text-warning-content">
                    <FileWarning className="size-3.5" aria-hidden />
                  </span>
                  <span>{a.text}</span>
                </Link>
              </li>
            ))}
            {soon.slice(0, 3).map((d) => (
              <li key={d.id} className="flex items-start gap-3 rounded-xl bg-base-200 p-3 text-sm">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <span>
                  {studentName(d.studentId)}&apos;s {d.kind === "permit" ? "permit" : "medical"} expires in {d.daysLeft} days
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <EventDetails ev={sel} onClose={() => setSel(null)} audience="owner" />
    </>
  );
}
