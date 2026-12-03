"use client";
import { activeStudentsDelta } from "@/lib/kpis";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, BookOpenText, CalendarCheck, CalendarClock, CircleCheck, CircleDollarSign, ClipboardPlus, Clock, CreditCard, FileWarning, Landmark, PiggyBank, Plus, ReceiptText, TriangleAlert, UserPlus, Users, UserX, Wallet } from "lucide-react";
import { useLedgers, useMoneyAccess, useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { USE_API } from "@/lib/data/config";
import { useAuth } from "@/lib/data/auth";
import { Card, CardTotal, EventRow, KpiTile, PageHeader, SectionHeading } from "@/components/domain/portal";
import { AreaChart, ColumnChart, LineChart, MeterList, SegmentedBar } from "@/components/charts/Charts";
import { CategoryIconTile } from "@/components/domain/ExpenseBits";
import { CategoryIcon } from "@/components/domain/CategoryIcon";
import { METHOD_ICON } from "@/components/domain/bits";
import { EventDetails } from "@/components/domain/EventDetails";
import { LICENCE_RULES, balance, monthlyIntake } from "@/lib/rules";
import { categoriesOf, packageTitle } from "@/lib/licence";
import { accountName } from "@/lib/cashbook";
import { CATEGORY_LABEL, expenseTotals, recentMonths } from "@/lib/expenses";
import { byMethod, cashPosition, collectedByPackage, collections, expectedByWeek, moneyByMonth, paceByDay, shortMonth } from "@/lib/reports";
import { addDays, daysBetween, isoDay, sameDay, startOfWeek } from "@/lib/dates";
import { METHOD_LABEL, cn, fmtDate, greeting, rs } from "@/lib/format";
import type { CalEvent } from "@/lib/types";

/** "Rs 396K" for the small glance tiles (full figures are on the Payments page). */
const compactRs = (n: number) => (n >= 100_000 ? `Rs ${Math.round(n / 1000)}K` : rs(n));
const signed = (n: number) => (n < 0 ? `− ${rs(-n)}` : rs(n));
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const monthName = (d: Date, month: "long" | "short" = "long") => d.toLocaleDateString("en-GB", { month });

export default function SchoolDashboard() {
  const v = useSchoolView();
  const meName = useAuth((s) => s.me?.name);
  const money = useMoneyAccess();
  const expenses = useDemo((s) => s.data.expenses);
  const { accounts, ledgers, balances } = useLedgers();
  const { data, school, enrolments, events, payments, packages, vehicles, instructors, deadlines } = v;
  const [sel, setSel] = useState<CalEvent | null>(null);
  const now = new Date();
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const m = useMemo(() => {
    const months = recentMonths(6);
    const quarter = recentMonths(3);
    const byMonth = moneyByMonth(months, payments, expenses ?? []);
    const spentNow = (expenses ?? []).filter((e) => e.date.slice(0, 7) === months[0]);
    const cash = cashPosition(accounts.map((a) => ledgers[a.id]), 90).map((p) => ({ label: dayLabel(p.date), value: p.value }));
    const today = isoDay(new Date());
    const paidToday = payments.filter((p) => p.status === "paid" && isoDay(p.date) === today);
    return {
      byMonth,
      thisMonth: byMonth.rows.at(-1)!,
      lastMonth: byMonth.rows.at(-2)!,
      categories: expenseTotals(spentNow).categories,
      cash,
      funds: accounts.filter((a) => a.active).reduce((s, a) => s + balances[a.id], 0),
      cash90: cash.length ? cash.at(-1)!.value - cash[0].value : 0,
      collect: collections(payments),
      outstanding: enrolments.reduce((a, e) => a + balance(e), 0),
      pace: paceByDay(payments),
      expected: expectedByWeek(payments),
      methods: byMethod(payments, quarter),
      courses: collectedByPackage(packages, payments, enrolments, quarter).slice(0, 4),
      today: { total: paidToday.reduce((a, p) => a + p.amount, 0), count: paidToday.length },
    };
  }, [payments, expenses, accounts, ledgers, balances, enrolments, packages]);

  const ops = useMemo(() => {
    const active = enrolments.filter((e) => e.status === "active").length;
    const wk = startOfWeek(now);
    const lessonsWeek = events.filter((e) => e.type === "lesson" && e.status !== "cancelled" && new Date(e.start) >= wk && new Date(e.start) < addDays(wk, 7)).length;
    const past = events.filter((e) => e.type === "lesson" && (e.status === "completed" || e.status === "no_show"));
    const noShow = past.length ? Math.round((past.filter((e) => e.status === "no_show").length / past.length) * 100) : 0;
    const month = isoDay(now).slice(0, 7);
    const newThisMonth = enrolments.filter((e) => isoDay(e.createdAt).slice(0, 7) === month).length;
    return { active, lessonsWeek, noShow, newThisMonth };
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
  const months = m.byMonth.rows;
  const pace = m.pace;
  const collectedNow = pace.thisMonth.at(-1) ?? 0;
  const studentsChange = USE_API ? activeStudentsDelta(enrolments) : 8;
  const activeAccounts = accounts.filter((a) => a.active);
  const expectedTotal = m.expected.reduce((a, w) => a + w.value, 0);
  const expectedCount = m.expected.reduce((a, w) => a + w.count, 0);
  const glance = [
    { icon: Users, label: "Active students", value: String(ops.active), hint: studentsChange != null ? `${studentsChange > 0 ? "+" : ""}${studentsChange}% vs last month` : "enrolled now", warn: false },
    { icon: CalendarCheck, label: "Lessons this week", value: String(ops.lessonsWeek), hint: `${today.filter((e) => e.type === "lesson").length} today`, warn: false },
    { icon: UserX, label: "No-show rate", value: `${ops.noShow}%`, hint: ops.noShow > 8 ? "Above 8%: follow up" : "last 3 weeks", warn: ops.noShow > 8 },
    { icon: ClipboardPlus, label: "New enrolments", value: String(ops.newThisMonth), hint: "this month", warn: false },
  ];

  const link = (href: string, text: string) => (
    <Link href={href} className="text-sm font-semibold text-accent-text">
      {text}
    </Link>
  );

  return (
    <>
      <PageHeader
        eyebrow={`${school.name}, ${now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`}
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

      {/* ------------------------------ This month ------------------------------ */}
      <section aria-label="This month">
        {/* The month's money, and how it's tracking against last month day by day */}
        <div className="on-band relative isolate overflow-hidden rounded-[1.25rem] bg-band p-5 text-white dark:ring-1 dark:ring-white/10 sm:p-8 lg:p-10">
          <span className="pointer-events-none absolute -right-20 -top-24 -z-10 size-64 rounded-full border-[20px] border-primary/25 sm:border-primary/50" aria-hidden />
          <div className="grid gap-7 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-12">
            <div className="min-w-0">
              <p className="t-eyebrow text-primary">{monthName(now)} so far</p>
              <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-2">
                <p className="font-heading text-[2.1rem] font-extrabold leading-none tnum sm:text-5xl">{rs(collectedNow)}</p>
                <p className="text-white/70 sm:pb-1">collected</p>
                {pace.change != null && (
                  <span className="inline-flex h-7 items-center gap-1 rounded-full bg-white/10 px-2.5 text-xs font-semibold sm:mb-1">
                    {pace.change >= 0 ? <ArrowUpRight className="size-3.5 text-[#4ade80]" aria-hidden /> : <ArrowDownRight className="size-3.5 text-[#f87171]" aria-hidden />}
                    {pace.change > 0 ? "+" : ""}
                    {pace.change}% vs {monthName(lastMonthDate, "short")}
                  </span>
                )}
              </div>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-white/70">
                {pace.ahead >= 0 ? (
                  <>
                    <span className="font-semibold text-white tnum">{rs(pace.ahead)}</span> ahead of {monthName(lastMonthDate)} at this point of the month.
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-white tnum">{rs(-pace.ahead)}</span> behind {monthName(lastMonthDate)} at this point of the month.
                  </>
                )}
              </p>
              <dl className="mt-6 grid grid-cols-2 divide-x divide-white/10 rounded-2xl bg-white/5">
                {[
                  [`All of ${monthName(lastMonthDate, "short")}`, rs(pace.lastMonth.at(-1) ?? 0)],
                  ["Per day so far", rs(pace.today ? collectedNow / pace.today : 0)],
                ].map(([k, val]) => (
                  <div key={k} className="min-w-0 px-4 py-3.5 sm:px-5">
                    <dt className="truncate text-xs text-white/60">{k}</dt>
                    <dd className="mt-1 truncate font-heading text-base font-bold tnum sm:text-lg">{val}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:gap-3">
                <Link href="/school/payments/" className="btn btn-primary h-11 rounded-xl">
                  <CreditCard className="size-4" aria-hidden /> Payments
                </Link>
                <Link href={money ? "/school/cashbook/" : "/school/calendar/"} className="btn h-11 rounded-xl border-white/20 bg-white/10 text-white hover:bg-white/20">
                  {money ? <BookOpenText className="size-4" aria-hidden /> : <CalendarCheck className="size-4" aria-hidden />} {money ? "Cash book" : "Calendar"}
                </Link>
              </div>
            </div>
            <div className="min-w-0 rounded-2xl border border-white/10 bg-[#1b2032] p-4 sm:p-6">
              <p className="mb-4 text-sm font-semibold">Collected day by day</p>
              <LineChart
                title={`Money collected in ${monthName(now)} so far against ${monthName(lastMonthDate)}, running total by day of the month`}
                labels={Array.from({ length: pace.days }, (_, i) => `${i + 1} ${monthName(now, "short")}`)}
                marks={[0, 9, 19, pace.days - 1]}
                tip={(i) => `Day ${i + 1} of the month`}
                series={[
                  { key: "now", label: monthName(now), color: "var(--color-primary)", values: pace.thisMonth },
                  { key: "last", label: monthName(lastMonthDate), color: "rgb(255 255 255 / 0.4)", values: pace.lastMonth },
                ]}
                format={rs}
                height={200}
              />
            </div>
          </div>
        </div>

        {/* Headline figures, each with its 6-month trend */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:mt-6 sm:gap-5 xl:grid-cols-4 xl:gap-6">
          {money ? (
            <>
              <KpiTile label="Spent this month" value={rs(t.expenses)} icon={ReceiptText} hint={`${rs(m.lastMonth.expenses)} in ${monthName(lastMonthDate, "short")}`} spark={months.map((r) => r.expenses)} sparkColor="var(--viz-out)" />
              <KpiTile label="Profit this month" value={signed(t.net)} icon={PiggyBank} tone={t.net >= 0 ? "success" : "warning"} hint={t.net < 0 ? "spent more than collected" : t.income > 0 ? `${Math.round((t.net / t.income) * 100)}% of collected` : "nothing collected yet"} spark={months.map((r) => r.net)} sparkColor="var(--color-base-content)" />
              <KpiTile label="Cash and bank" value={signed(m.funds)} icon={Landmark} hint={`${activeAccounts.length} account${activeAccounts.length === 1 ? "" : "s"}`} spark={m.cash.map((p) => p.value)} />
              <KpiTile label="Still to collect" value={compactRs(m.outstanding)} icon={Clock} tone={m.collect.overdueCount ? "warning" : "default"} hint={m.collect.overdueCount ? `${m.collect.overdueCount} overdue, ${rs(m.collect.overdue)}` : "nothing overdue"} />
            </>
          ) : (
            <>
              <KpiTile label="Collected today" value={rs(m.today.total)} icon={Wallet} hint={`${m.today.count} payment${m.today.count === 1 ? "" : "s"}`} />
              <KpiTile label="Due in 30 days" value={rs(m.collect.due)} icon={CalendarClock} hint={`${m.collect.dueCount} instalments`} />
              <KpiTile label="Overdue" value={rs(m.collect.overdue)} icon={TriangleAlert} tone={m.collect.overdueCount ? "warning" : "success"} hint={`${m.collect.overdueCount} instalments`} />
              <KpiTile label={`Collected in ${monthName(lastMonthDate, "short")}`} value={rs(m.lastMonth.income)} icon={CircleDollarSign} hint="last 6 months" spark={months.map((r) => r.income)} />
            </>
          )}
        </div>
      </section>

      {/* -------------------------- Income and spending -------------------------- */}
      <section className="mt-10 sm:mt-14" aria-label="Income and spending">
        <SectionHeading title={money ? "Income and spending" : "Income"} sub={money ? "The last six months, and where your cash sits now." : "What came in over the last six months, and what's due."} action={link("/school/reports/", "Full report")} />
        <div className="grid grid-cols-1 gap-5 lg:gap-6 xl:grid-cols-3">
          <Card roomy title={money ? "Income, spending and profit" : "Collected per month"} sub="Last 6 months" className="flex flex-col xl:col-span-2">
            <ColumnChart
              title={money ? "Collected, spent and profit per month, last 6 months" : "Collected per month, last 6 months"}
              labels={months.map((r) => shortMonth(r.month))}
              series={[
                { key: "in", label: "Collected", color: "var(--viz-in)", values: months.map((r) => r.income) },
                ...(money ? [{ key: "out", label: "Spent", color: "var(--viz-out)", values: months.map((r) => r.expenses) }] : []),
              ]}
              line={money ? { key: "net", label: "Profit", color: "var(--color-base-content)", values: months.map((r) => r.net) } : undefined}
              format={signed}
              height={260}
              note={(i) => (i === months.length - 1 ? "so far" : undefined)}
            />
            {money && (
              <dl className="mt-auto grid grid-cols-1 gap-2 border-t border-base-300 pt-5 sm:grid-cols-3 sm:gap-5">
                {[
                  ["Collected", rs(m.byMonth.income), false],
                  ["Spent", rs(m.byMonth.expenses), false],
                  [m.byMonth.margin != null ? `Profit (${m.byMonth.margin}%)` : "Profit", signed(m.byMonth.net), m.byMonth.net < 0],
                ].map(([k, v, bad]) => (
                  <div key={String(k)} className="flex min-w-0 items-baseline justify-between gap-3 sm:block">
                    <dt className="truncate text-xs text-muted">{k}</dt>
                    <dd className={cn("shrink-0 font-heading text-sm font-bold tnum sm:mt-1 sm:truncate sm:text-base", bad && "text-error")}>{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Card>

          <Card roomy title="Collections" sub="This month and what's next" action={link("/school/payments/", "Payments")} className="flex flex-col">
            <SegmentedBar
              format={rs}
              parts={[
                { key: "paid", label: "Collected this month", value: m.collect.collected, tone: "success", icon: <CircleCheck className="size-4" aria-hidden /> },
                { key: "due", label: "Due in the next 30 days", value: m.collect.due, tone: "warning", hint: `${m.collect.dueCount} instalments`, icon: <Clock className="size-4" aria-hidden /> },
                { key: "overdue", label: "Overdue", value: m.collect.overdue, tone: "error", hint: `${m.collect.overdueCount} instalments`, icon: <TriangleAlert className="size-4" aria-hidden /> },
              ]}
            />
            <div className="mt-auto pt-6">
              <div className="flex items-baseline justify-between gap-3 border-t border-base-300 pt-5 text-sm">
                <span className="text-muted">Still to collect from active students</span>
                <span className="shrink-0 font-semibold tnum">{rs(m.outstanding)}</span>
              </div>
            </div>
          </Card>
        </div>

        {money && (
          <div className="mt-5 grid grid-cols-1 gap-5 lg:mt-6 lg:gap-6 xl:grid-cols-3">
            <Card roomy title="Cash and bank balance" sub="All accounts, last 90 days" action={link("/school/cashbook/", "Cash book")} className="xl:col-span-2">
              <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="font-heading text-2xl font-bold tnum">{signed(m.funds)}</p>
                <p className="text-sm text-muted">
                  {m.cash90 >= 0 ? "up" : "down"} <span className="font-semibold text-base-content tnum">{rs(Math.abs(m.cash90))}</span> in 90 days
                </p>
              </div>
              <AreaChart title="Total of all accounts, last 90 days" points={m.cash} color="var(--viz-in)" format={signed} />
              {activeAccounts.length > 1 && (
                <ul className="mt-6 flex flex-wrap gap-2.5 border-t border-base-300 pt-5" aria-label="Balance per account">
                  {activeAccounts.map((a) => {
                    const Icon = a.kind === "cash" ? BookOpenText : Landmark;
                    return (
                      <li key={a.id} className="max-w-full">
                        <Link href={`/school/cashbook/?account=${a.id}`} className="inline-flex h-9 max-w-full items-center gap-2 rounded-full bg-base-200 dark:bg-base-300 px-3.5 text-xs transition-colors hover:bg-base-300 dark:hover:bg-[#30364f]">
                          <Icon className="size-3.5 shrink-0" aria-hidden />
                          <span className="truncate text-muted">{a.kind === "cash" ? "Cash book" : accountName(a)}</span>
                          <span className={cn("font-semibold tnum", balances[a.id] < 0 && "text-error")}>{signed(balances[a.id])}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
            <Card roomy title="Where the money went" sub="This month, by category" className="flex flex-col" action={link("/school/expenses/", "Expenses")}>
              <MeterList
                color="var(--viz-out)"
                format={rs}
                empty="No expenses recorded this month."
                rows={m.categories.slice(0, 6).map((c) => ({ key: c.category, label: CATEGORY_LABEL[c.category], value: c.total, icon: <CategoryIconTile category={c.category} className="size-8 rounded-lg" />, href: "/school/expenses/" }))}
              />
              <CardTotal label="Spent this month" value={rs(t.expenses)} />
            </Card>
          </div>
        )}
      </section>

      {/* ------------------------------ Money ahead ------------------------------ */}
      <section className="mt-10 sm:mt-14" aria-label="Money ahead">
        <SectionHeading title="Money ahead" sub="What's falling due, how students pay, and which courses earn most." />
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:gap-6 xl:grid-cols-3">
          <Card roomy title="Money coming in" sub="Instalments due, next 6 weeks" className="flex flex-col md:col-span-2 xl:col-span-1" action={link("/school/payments/", "Payments")}>
            <div className="mb-4 flex flex-wrap items-baseline gap-x-2">
              <p className="font-heading text-2xl font-bold tnum">{rs(expectedTotal)}</p>
              <p className="text-sm text-muted">
                from {expectedCount} instalment{expectedCount === 1 ? "" : "s"}
              </p>
            </div>
            <ColumnChart
              title="Instalments falling due per week, next 6 weeks"
              labels={m.expected.map((w) => w.label)}
              series={[{ key: "due", label: "Falling due", color: "var(--viz-in)", values: m.expected.map((w) => w.value) }]}
              format={rs}
              height={180}
              extra={(i) => [{ label: "Instalments", value: String(m.expected[i].count) }]}
            />
            <CardTotal label={`Already overdue (${m.collect.overdueCount})`} value={rs(m.collect.overdue)} tone={m.collect.overdueCount ? "error" : undefined} />
          </Card>
          <Card roomy title="How students pay" sub="Last 3 months, by method" className="flex flex-col">
            <MeterList
              color="var(--viz-in)"
              format={rs}
              empty="No payments in the last 3 months."
              rows={m.methods.map((x) => {
                const Icon = METHOD_ICON[x.method];
                return {
                  key: x.method,
                  label: METHOD_LABEL[x.method],
                  hint: `${x.share}%`,
                  value: x.value,
                  icon: (
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-base-200 dark:bg-base-300">
                      <Icon className="size-4" aria-hidden />
                    </span>
                  ),
                };
              })}
            />
            <CardTotal label="Paid" value={rs(m.methods.reduce((a, x) => a + x.value, 0))} />
          </Card>
          <Card roomy title="Top earning courses" sub="Collected, last 3 months" className="flex flex-col" action={link("/school/packages/", "Packages")}>
            <MeterList
              color="var(--viz-in)"
              format={rs}
              empty="No payments in the last 3 months."
              rows={m.courses.map((x) => ({
                key: x.id,
                label: packageTitle(x.pkg),
                hint: x.pkg.transmission === "auto" ? "auto" : "manual",
                value: x.value,
                icon: (
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-base-200 dark:bg-base-300">
                    <CategoryIcon code={categoriesOf(x.pkg)[0]} className="size-4" />
                  </span>
                ),
              }))}
            />
            <CardTotal label={`Top ${m.courses.length} together`} value={rs(m.courses.reduce((a, x) => a + x.value, 0))} />
          </Card>
        </div>
      </section>

      {/* --------------------------- At the school today --------------------------- */}
      <section className="mt-10 sm:mt-14" aria-label="At the school today">
        <SectionHeading title="At the school today" sub="Lessons and tests, the week's numbers, and what needs you." action={link("/school/calendar/", "Open calendar")} />
        <div className="grid grid-cols-1 gap-5 lg:gap-6 xl:grid-cols-3">
          <Card roomy title="Today" sub={`${today.length} ${today.length === 1 ? "entry" : "entries"} in the calendar`} className="flex flex-col xl:col-span-2">
            {/* Desktop: the list fills the card to the height of the column beside it, then scrolls. */}
            <div className="max-h-[32rem] space-y-2.5 overflow-y-auto pr-1 xl:max-h-none xl:min-h-0 xl:flex-1 xl:basis-0">
              {today.length ? today.map((ev) => <EventRow key={ev.id} ev={ev} onClick={() => setSel(ev)} sub={ev.type === "lesson" ? `${studentName(ev.studentId)} with ${data.instructors.find((i) => i.id === ev.instructorId)?.name.split(" ")[0]}` : ev.note} />) : <p className="text-sm text-muted">No lessons today.</p>}
            </div>
          </Card>
          <div className="flex min-w-0 flex-col gap-5 lg:gap-6">
            <Card roomy title="School at a glance">
              {/* Each tile shares its row's three tracks (label, number, hint) through subgrid, so a label that
                  wraps to two lines moves both numbers down together instead of knocking them out of line. */}
              <dl className="grid grid-cols-2 gap-3">
                {glance.map(({ icon: Icon, label, value, hint, warn }) => (
                  <div key={label} className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-2 rounded-xl bg-base-200 p-4">
                    <dt className="flex items-start gap-1.5 text-xs leading-snug text-muted">
                      <Icon className="mt-px size-3.5 shrink-0" aria-hidden />
                      <span>{label}</span>
                    </dt>
                    <dd className="self-end font-heading text-2xl font-bold leading-none tnum">{value}</dd>
                    <dd className={cn("text-xs leading-snug", warn ? "font-semibold text-error" : "text-muted")}>{hint}</dd>
                  </div>
                ))}
                <div className="col-span-2 rounded-xl bg-base-200 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="flex items-center gap-1.5 text-xs text-muted">
                      <UserPlus className="size-3.5 shrink-0" aria-hidden /> Novice intake this month
                    </dt>
                    <dd className="text-sm font-semibold tnum">
                      {intake} <span className="font-normal text-muted">of {cap}</span>
                    </dd>
                  </div>
                  <dd className="mt-3 h-2 overflow-hidden rounded-full bg-base-300" role="progressbar" aria-valuenow={intake} aria-valuemax={cap} aria-label="Monthly novice intake">
                    <span className={cn("block h-full rounded-full transition-[width] duration-700", intake >= 35 ? "bg-warning" : "bg-primary")} style={{ width: `${Math.min(100, (intake / cap) * 100)}%` }} />
                  </dd>
                  <dd className="mt-2 text-xs text-muted">The DMT limit; online enrolment pauses at {cap}.</dd>
                </div>
              </dl>
            </Card>
            <Card roomy title="Needs attention">
              {/* Neutral rows: the solid icon carries how urgent it is, never a tint of the same colour behind it */}
              <ul className="space-y-3">
                {overdue.length > 0 && (
                  <li>
                    <Link href="/school/payments/" className="flex items-start gap-3 rounded-xl bg-base-200 p-3.5 text-sm transition-colors hover:bg-base-300">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-error text-error-content">
                        <AlertTriangle className="size-3.5" aria-hidden />
                      </span>
                      <span>
                        <span className="font-semibold">{overdue.length} overdue {overdue.length === 1 ? "instalment" : "instalments"}</span>, {rs(overdue.reduce((a, p) => a + p.amount, 0))}
                      </span>
                    </Link>
                  </li>
                )}
                {docAlerts.map((a) => (
                  <li key={a.id}>
                    <Link href="/school/vehicles/" className="flex items-start gap-3 rounded-xl bg-base-200 p-3.5 text-sm transition-colors hover:bg-base-300">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-warning text-warning-content">
                        <FileWarning className="size-3.5" aria-hidden />
                      </span>
                      <span>{a.text}</span>
                    </Link>
                  </li>
                ))}
                {soon.slice(0, 3).map((d) => (
                  <li key={d.id} className="flex items-start gap-3 rounded-xl bg-base-200 p-3.5 text-sm">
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
      </section>
      <EventDetails ev={sel} onClose={() => setSel(null)} audience="owner" />
    </>
  );
}
