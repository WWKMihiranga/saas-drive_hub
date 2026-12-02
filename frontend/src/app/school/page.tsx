"use client";
import { activeStudentsDelta, collectedDelta, pctChange } from "@/lib/kpis";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, CalendarCheck, CircleCheck, Clock, CreditCard, FileWarning, Plus, ReceiptText, TrendingDown, TrendingUp, TriangleAlert, UserPlus, Users, UserX } from "lucide-react";
import { useLedgers, useMoneyAccess, useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { USE_API } from "@/lib/data/config";
import { useAuth } from "@/lib/data/auth";
import { Card, EventRow, PageHeader } from "@/components/domain/portal";
import { AreaChart, ColumnChart, MeterList, SegmentedBar } from "@/components/charts/Charts";
import { CategoryIconTile } from "@/components/domain/ExpenseBits";
import { EventDetails } from "@/components/domain/EventDetails";
import { LICENCE_RULES, balance, monthlyIntake } from "@/lib/rules";
import { CATEGORY_LABEL, expenseTotals, recentMonths } from "@/lib/expenses";
import { cashPosition, collections, moneyByMonth, shortMonth } from "@/lib/reports";
import { addDays, daysBetween, sameDay, startOfWeek } from "@/lib/dates";
import { cn, fmtDate, greeting, rs } from "@/lib/format";
import type { CalEvent } from "@/lib/types";

/** "Rs 396K" for the small glance tiles (full figures are on the Payments page). */
const compactRs = (n: number) => (n >= 100_000 ? `Rs ${Math.round(n / 1000)}K` : rs(n));
const signed = (n: number) => (n < 0 ? `− ${rs(-n)}` : rs(n));
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export default function SchoolDashboard() {
  const v = useSchoolView();
  const meName = useAuth((s) => s.me?.name);
  const money = useMoneyAccess();
  const expenses = useDemo((s) => s.data.expenses);
  const { accounts, ledgers, balances } = useLedgers();
  const { data, school, enrolments, events, payments, vehicles, instructors, deadlines } = v;
  const [sel, setSel] = useState<CalEvent | null>(null);
  const now = new Date();

  const m = useMemo(() => {
    const months = recentMonths(6);
    const byMonth = moneyByMonth(months, payments, expenses ?? []);
    const thisMonth = byMonth.rows.at(-1)!;
    const lastMonth = byMonth.rows.at(-2)!;
    const spentNow = (expenses ?? []).filter((e) => e.date.slice(0, 7) === months[0]);
    const cash = cashPosition(accounts.map((a) => ledgers[a.id]), 90).map((p) => ({ label: dayLabel(p.date), value: p.value }));
    return {
      byMonth,
      thisMonth,
      lastMonth,
      categories: expenseTotals(spentNow).categories,
      cash,
      funds: accounts.filter((a) => a.active).reduce((s, a) => s + balances[a.id], 0),
      cash90: cash.length ? cash.at(-1)!.value - cash[0].value : 0,
      collect: collections(payments),
      outstanding: enrolments.reduce((a, e) => a + balance(e), 0),
    };
  }, [payments, expenses, accounts, ledgers, balances, enrolments]);

  const ops = useMemo(() => {
    const active = enrolments.filter((e) => e.status === "active").length;
    const wk = startOfWeek(now);
    const lessonsWeek = events.filter((e) => e.type === "lesson" && e.status !== "cancelled" && new Date(e.start) >= wk && new Date(e.start) < addDays(wk, 7)).length;
    const past = events.filter((e) => e.type === "lesson" && (e.status === "completed" || e.status === "no_show"));
    const noShow = past.length ? Math.round((past.filter((e) => e.status === "no_show").length / past.length) * 100) : 0;
    return { active, lessonsWeek, noShow };
  }, [enrolments, events]); // eslint-disable-line react-hooks/exhaustive-deps

  const intake = monthlyIntake(data, school.id);
  const cap = LICENCE_RULES.noviceMonthlyCap;
  const today = events.filter((e) => sameDay(e.start, now) && e.status !== "cancelled");
  const overdue = payments.filter((p) => p.status === "overdue");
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
  const t = m.thisMonth;
  const profitDelta = t.net >= 0 && m.lastMonth.net > 0 ? pctChange(t.net, m.lastMonth.net) : undefined;
  const months = m.byMonth.rows;
  const collectedChange = USE_API ? collectedDelta(payments) : 12;
  const heroStats: [string, string, string | undefined][] = money
    ? [
        ["Spent", rs(t.expenses), `${rs(m.lastMonth.expenses)} last month`],
        ["Profit", signed(t.net), profitDelta != null ? `${profitDelta > 0 ? "+" : ""}${profitDelta}% vs last month` : `${signed(m.lastMonth.net)} last month`],
        ["Cash and bank", signed(m.funds), `${accounts.filter((a) => a.active).length} accounts`],
      ]
    : [
        ["Due in 30 days", rs(m.collect.due), `${m.collect.dueCount} instalments`],
        ["Active students", String(ops.active), undefined],
        ["Lessons this week", String(ops.lessonsWeek), `${today.filter((e) => e.type === "lesson").length} today`],
      ];
  const studentsChange = USE_API ? activeStudentsDelta(enrolments) : 8;
  const glance = [
    { icon: Users, label: "Active students", value: String(ops.active), hint: studentsChange != null ? `${studentsChange > 0 ? "+" : ""}${studentsChange}% vs last month` : "enrolled now", warn: false },
    { icon: CalendarCheck, label: "Lessons this week", value: String(ops.lessonsWeek), hint: `${today.filter((e) => e.type === "lesson").length} today`, warn: false },
    { icon: UserX, label: "No-show rate", value: `${ops.noShow}%`, hint: ops.noShow > 8 ? "Above 8%: follow up" : "last 3 weeks", warn: ops.noShow > 8 },
    { icon: Clock, label: "Still to collect", value: compactRs(m.outstanding), hint: `${m.collect.overdueCount} overdue`, warn: m.collect.overdueCount > 0 },
  ];
  const monthNote = (i: number) => (i === months.length - 1 ? "so far" : undefined);

  return (
    <>
      <PageHeader
        eyebrow={`${school.name} · ${now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`}
        title={`${greeting()}, ${(USE_API && meName?.split(" ")[0]) || "Pradeep"}`}
        sub={money ? "How the money and the school are doing." : "Here's how the school is doing today."}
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

      {/* This month at a glance: money first (front desk: collections and the day's work) */}
      <section className="relative isolate overflow-hidden rounded-[1.25rem] bg-[#161a2b] p-5 text-white dark:shadow-card sm:p-7" aria-label="This month">
        <span className="pointer-events-none absolute -right-20 -top-24 -z-10 size-64 rounded-full border-[20px] border-primary/25 sm:border-primary/50" aria-hidden />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-center lg:gap-8">
          <div className="min-w-0">
            <p className="t-eyebrow text-primary">{now.toLocaleDateString("en-GB", { month: "long" })} so far</p>
            <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2">
              <p className="font-heading text-[2.1rem] font-extrabold leading-none tnum sm:text-5xl">{rs(t.income)}</p>
              <p className="text-white/70 sm:pb-1">collected</p>
              {collectedChange != null && (
                <span className="inline-flex h-7 items-center gap-1 rounded-full bg-white/10 px-2.5 text-xs font-semibold sm:mb-1">
                  {collectedChange >= 0 ? <TrendingUp className="size-3.5 text-[#4ade80]" aria-hidden /> : <TrendingDown className="size-3.5 text-[#f87171]" aria-hidden />}
                  {collectedChange > 0 ? "+" : ""}
                  {collectedChange}% vs last month
                </span>
              )}
            </div>
            {/* Phones: one row per figure (label left, amount right); tablets up: three columns. */}
            <dl className="mt-5 grid grid-cols-1 divide-y divide-white/10 rounded-2xl bg-white/5 sm:mt-6 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              {heroStats.map(([k, v, h]) => (
                <div key={k} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 sm:block sm:py-3">
                  <dt className="truncate text-xs text-white/60">{k}</dt>
                  <dd className="row-span-2 text-right font-heading text-base font-bold tnum sm:mt-1 sm:truncate sm:text-left sm:text-xl">{v}</dd>
                  {h && <dd className="truncate text-[0.7rem] text-white/50 sm:text-xs">{h}</dd>}
                </div>
              ))}
            </dl>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#1e2335] p-4 sm:p-5">
            <p className="text-sm text-white/70">Still to collect</p>
            <p className="mt-1 font-heading text-2xl font-bold tnum">{rs(m.outstanding)}</p>
            <p className="mt-1 text-sm text-white/70">
              {overdue.length ? (
                <>
                  <span className="font-semibold text-white">{overdue.length} overdue</span> · {rs(m.collect.overdue)}
                </>
              ) : (
                "Nothing overdue"
              )}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Link href="/school/payments/" className="btn btn-primary btn-sm h-10 rounded-xl">
                <CreditCard className="size-4" aria-hidden /> Payments
              </Link>
              <Link href={money ? "/school/expenses/" : "/school/calendar/"} className="btn btn-sm h-10 rounded-xl border-white/20 bg-white/10 text-white hover:bg-white/20">
                {money ? <ReceiptText className="size-4" aria-hidden /> : <CalendarCheck className="size-4" aria-hidden />} {money ? "Expenses" : "Calendar"}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card
          title={money ? "Income and expenses" : "Collected per month"}
          className="xl:col-span-2"
          action={
            <Link href="/school/reports/" className="text-sm font-semibold text-accent-text">
              Reports
            </Link>
          }
        >
          <ColumnChart
            title={money ? "Collected and spent per month, last 6 months" : "Collected per month, last 6 months"}
            labels={months.map((r) => shortMonth(r.month))}
            series={[
              { key: "in", label: "Collected", color: "var(--viz-in)", values: months.map((r) => r.income) },
              ...(money ? [{ key: "out", label: "Spent", color: "var(--viz-out)", values: months.map((r) => r.expenses) }] : []),
            ]}
            format={rs}
            note={monthNote}
            extra={money ? (i) => [{ label: "Profit", value: signed(months[i].net) }] : undefined}
          />
          {money && (
            <p className="mt-3 text-sm text-muted">
              6 months: collected <span className="font-semibold text-base-content tnum">{rs(m.byMonth.income)}</span>, spent <span className="font-semibold text-base-content tnum">{rs(m.byMonth.expenses)}</span>, profit{" "}
              <span className={cn("font-semibold tnum", m.byMonth.net < 0 ? "text-error" : "text-base-content")}>{signed(m.byMonth.net)}</span>
              {m.byMonth.margin != null && ` (${m.byMonth.margin}% margin)`}.
            </p>
          )}
        </Card>

        <Card
          title="Collections"
          action={
            <Link href="/school/payments/" className="text-sm font-semibold text-accent-text">
              Payments
            </Link>
          }
        >
          <SegmentedBar
            format={rs}
            parts={[
              { key: "paid", label: "Collected this month", value: m.collect.collected, tone: "success", icon: <CircleCheck className="size-4" aria-hidden /> },
              { key: "due", label: "Due in the next 30 days", value: m.collect.due, tone: "warning", hint: `${m.collect.dueCount} instalments`, icon: <Clock className="size-4" aria-hidden /> },
              { key: "overdue", label: "Overdue", value: m.collect.overdue, tone: "error", hint: `${m.collect.overdueCount} instalments`, icon: <TriangleAlert className="size-4" aria-hidden /> },
            ]}
          />
          <p className="mt-4 border-t border-base-300 pt-3 text-sm text-muted">
            Still to collect from active students: <span className="font-semibold text-base-content tnum">{rs(m.outstanding)}</span>
          </p>
        </Card>
      </div>

      {money && (
        <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
          <Card
            title="Cash and bank balance"
            className="xl:col-span-2"
            action={
              <Link href="/school/cashbook/" className="text-sm font-semibold text-accent-text">
                Cash book
              </Link>
            }
          >
            <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p className="font-heading text-2xl font-bold tnum">{signed(m.funds)}</p>
              <p className="text-sm text-muted">
                {m.cash90 >= 0 ? "up" : "down"} <span className="font-semibold text-base-content tnum">{rs(Math.abs(m.cash90))}</span> in 90 days, all accounts
              </p>
            </div>
            <AreaChart title="Total of all accounts, last 90 days" points={m.cash} color="var(--viz-in)" format={signed} />
          </Card>
          <Card
            title="Where the money went"
            action={
              <Link href="/school/expenses/" className="text-sm font-semibold text-accent-text">
                Expenses
              </Link>
            }
          >
            <p className="-mt-2 mb-4 text-sm text-muted">This month, by category</p>
            <MeterList
              color="var(--viz-out)"
              format={rs}
              empty="No expenses recorded this month."
              rows={m.categories.slice(0, 6).map((c) => ({ key: c.category, label: CATEGORY_LABEL[c.category], value: c.total, icon: <CategoryIconTile category={c.category} className="size-8 rounded-lg" />, href: "/school/expenses/" }))}
            />
          </Card>
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card title="Today" className="flex flex-col xl:col-span-2" action={<Link href="/school/calendar/" className="text-sm font-semibold text-accent-text">Open calendar</Link>}>
          {/* Desktop: the list fills the card to the height of the column beside it, then scrolls. */}
          <div className="max-h-[30rem] space-y-2 overflow-y-auto pr-1 xl:max-h-none xl:min-h-0 xl:flex-1 xl:basis-0">
            {today.length ? today.map((ev) => <EventRow key={ev.id} ev={ev} onClick={() => setSel(ev)} sub={ev.type === "lesson" ? `${studentName(ev.studentId)} · ${data.instructors.find((i) => i.id === ev.instructorId)?.name.split(" ")[0]}` : ev.note} />) : <p className="text-sm text-muted">No lessons today.</p>}
          </div>
        </Card>
        <div className="flex min-w-0 flex-col gap-5">
          <Card title="School at a glance">
            <dl className="grid grid-cols-2 gap-2">
              {glance.map(({ icon: Icon, label, value, hint, warn }) => (
                <div key={label} className="min-w-0 rounded-xl bg-base-200 p-3">
                  <dt className="flex items-start gap-1.5 text-xs leading-tight text-muted">
                    <Icon className="size-3.5 shrink-0" aria-hidden />
                    <span>{label}</span>
                  </dt>
                  <dd className="mt-1.5 font-heading text-xl font-bold leading-none tnum">{value}</dd>
                  <dd className={cn("mt-1.5 text-xs leading-tight", warn ? "font-semibold text-error" : "text-muted")}>{hint}</dd>
                </div>
              ))}
              <div className="col-span-2 rounded-xl bg-base-200 p-3">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="flex items-center gap-1.5 text-xs text-muted">
                    <UserPlus className="size-3.5 shrink-0" aria-hidden /> Novice intake this month
                  </dt>
                  <dd className="text-sm font-semibold tnum">
                    {intake} <span className="font-normal text-muted">of {cap}</span>
                  </dd>
                </div>
                <dd className="mt-2 h-2 overflow-hidden rounded-full bg-base-300" role="progressbar" aria-valuenow={intake} aria-valuemax={cap} aria-label="Monthly novice intake">
                  <span className={cn("block h-full rounded-full transition-[width] duration-700", intake >= 35 ? "bg-warning" : "bg-primary")} style={{ width: `${Math.min(100, (intake / cap) * 100)}%` }} />
                </dd>
                <dd className="mt-1.5 text-xs text-muted">The DMT limit; online enrolment pauses at {cap}.</dd>
              </div>
            </dl>
          </Card>
          <Card title="Needs attention">
          <ul className="space-y-3">
            {overdue.length > 0 && (
              <li>
                <Link href="/school/payments/" className="flex items-start gap-3 rounded-xl bg-error/10 p-3 text-sm hover:bg-error/15">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-error text-error-content">
                    <AlertTriangle className="size-3.5" aria-hidden />
                  </span>
                  <span>
                    <span className="font-semibold">{overdue.length} overdue instalments</span> · {rs(overdue.reduce((a, p) => a + p.amount, 0))}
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
            {!overdue.length && !docAlerts.length && !soon.length && <li className="text-sm text-muted">All clear.</li>}
          </ul>
        </Card>
        </div>
      </div>

      <EventDetails ev={sel} onClose={() => setSel(null)} audience="owner" />
    </>
  );
}
