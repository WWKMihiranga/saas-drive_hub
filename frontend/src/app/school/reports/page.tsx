"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { BadgeCheck, CalendarClock, CalendarRange, CircleCheck, CircleDollarSign, Clock, Ellipsis, FileDown, FileSpreadsheet, FileText, GraduationCap, Percent, ReceiptText, PiggyBank, Route, TriangleAlert, Users, UserX, Wallet } from "lucide-react";
import { Card, CardTotal, KpiTile, PageHeader, SectionHeading } from "@/components/domain/portal";
import { SegmentedBar } from "@/components/charts/Charts";
import { METHOD_ICON } from "@/components/domain/bits";
import { ColumnChart, MeterList } from "@/components/charts/Charts";
import { CategoryIconTile } from "@/components/domain/ExpenseBits";
import { CategoryIcon } from "@/components/domain/CategoryIcon";
import { PersonAvatar } from "@/components/ui/Brand";
import { Menu, MenuAction } from "@/components/ui/Popover";
import { Select } from "@/components/ui/Select";
import { toast } from "@/components/ui/Toast";
import { useMoneyAccess, useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { USE_API } from "@/lib/data/config";
import { licensedThisQuarter, pctChange } from "@/lib/kpis";
import { categoriesOf, packageTitle } from "@/lib/licence";
import { CATEGORY_LABEL, expenseTotals, monthLabel } from "@/lib/expenses";
import { STAGE_TEXT, byMethod, collectedByPackage, enrolmentsByMonth, enrolmentsByPackage, feeSummary, instructorRows, instructorsTable, lessonsByWeek, moneyByMonth, overdueAging, periodMonths, profitLossTable, shortMonth, stageCounts, studentsTable, type ReportPeriod } from "@/lib/reports";
import { isoDay, startOfWeek } from "@/lib/dates";
import { METHOD_LABEL, cn, rs } from "@/lib/format";
import type { ExportTable } from "@/lib/export";

type Tab = "money" | "students" | "instructors";
const TAB_LABEL: Record<Tab, string> = { money: "Money", students: "Students", instructors: "Instructors" };
/** Overdue ageing rows: a neutral chip each, so the text lines up with the cards beside it. */
const AGE_ICON: Record<string, typeof Wallet> = { "30": Clock, "60": CalendarClock, "60+": TriangleAlert };
const TAB_ICON: Record<Tab, typeof Wallet> = { money: Wallet, students: Users, instructors: GraduationCap };
const PERIODS: [ReportPeriod, string][] = [
  ["3", "Last 3 months"],
  ["6", "Last 6 months"],
  ["12", "Last 12 months"],
  ["ytd", "This year"],
];
const signed = (n: number) => (n < 0 ? `− ${rs(-n)}` : rs(n));
/** % change, left out when there's too little to compare with (a near-empty earlier period gives "+3700%"). */
const change = (now: number, before: number) => {
  const c = pctChange(now, before);
  return c != null && Math.abs(c) <= 999 ? c : undefined;
};
/** A margin as text; past ±999% (almost nothing collected) it says nothing useful. */
const marginText = (m: number | null | undefined) => (m == null || Math.abs(m) > 999 ? "N/A" : `${m}%`);

export default function Page() {
  // useSearchParams (?tab=) needs a Suspense boundary in a static export.
  return (
    <Suspense>
      <ReportsPage />
    </Suspense>
  );
}

function ReportsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const money = useMoneyAccess();
  // Front desk doesn't see costs: no Money tab.
  const tabs: Tab[] = money ? ["money", "students", "instructors"] : ["students", "instructors"];
  const tab: Tab = tabs.includes(params.get("tab") as Tab) ? (params.get("tab") as Tab) : tabs[0];
  const go = (t: Tab) => router.replace(t === tabs[0] ? "/school/reports/" : `/school/reports/?tab=${t}`, { scroll: false });
  const { data, school, events, enrolments, instructors, packages, payments } = useSchoolView();
  const expenses = useDemo((s) => s.data.expenses);
  const [period, setPeriod] = useState<ReportPeriod>("6");
  const [busy, setBusy] = useState(false);

  const { months, previous } = useMemo(() => periodMonths(period), [period]);
  const periodText = PERIODS.find(([k]) => k === period)![1];
  const scope = months.length === 1 ? `${periodText} (${monthLabel(months[0])})` : `${periodText} (${monthLabel(months.at(-1)!)} to ${monthLabel(months[0])})`;
  const vsText = period === "ytd" ? "vs same months last year" : `vs previous ${months.length} months`;
  const mo = useMemo(() => {
    const byMonth = moneyByMonth(months, payments, expenses ?? []);
    const spent = (expenses ?? []).filter((e) => months.includes(e.date.slice(0, 7)));
    return {
      byMonth,
      prev: moneyByMonth(previous, payments, expenses ?? []),
      categories: expenseTotals(spent).categories,
      byPackage: collectedByPackage(packages, payments, enrolments, months),
      methods: byMethod(payments, months),
      aging: overdueAging(payments),
    };
  }, [months, previous, payments, expenses, packages, enrolments]);
  const st = useMemo(
    () => ({
      intake: enrolmentsByMonth(months, enrolments),
      before: enrolmentsByMonth(previous, enrolments).reduce((a, x) => a + x.value, 0),
      stages: stageCounts(enrolments),
      fees: feeSummary(enrolments),
      popular: enrolmentsByPackage(packages, enrolments, months),
    }),
    [months, previous, enrolments, packages],
  );
  const ins = useMemo(() => ({ weeks: lessonsByWeek(events, startOfWeek(new Date())), rows: instructorRows(instructors, events, enrolments) }), [events, instructors, enrolments]);

  const nameOf = (id: string) => data.students.find((s) => s.id === id)?.name ?? "";
  const packageOf = (id: string) => {
    const p = data.packages.find((x) => x.id === id);
    return p ? `${packageTitle(p)}, ${p.transmission === "auto" ? "auto" : "manual"}` : "";
  };

  const exportAs = async (kind: "csv" | "xlsx" | "pdf") => {
    setBusy(true);
    try {
      const { toCsv, toXlsx, toPdf, download } = await import("@/lib/export");
      const generated = new Date();
      const table: ExportTable =
        tab === "money" ? profitLossTable(mo.byMonth, mo.categories, { school: school.name, scope, generated }) : tab === "students" ? studentsTable(enrolments, { school: school.name, nameOf, packageOf, generated }) : instructorsTable(ins.rows, { school: school.name, generated });
      if (!table.rows.length) return toast("Nothing to export", "There's no data for this report yet.", "info");
      const blob = kind === "csv" ? toCsv(table) : kind === "xlsx" ? toXlsx(table) : toPdf(table, signed);
      const name = tab === "money" ? "income-and-expenses" : tab;
      download(blob, `${school.slug}-${name}-${isoDay(generated)}.${kind}`);
      toast("Export ready", `${TAB_LABEL[tab]} report as ${kind === "xlsx" ? "Excel" : kind.toUpperCase()}`);
    } catch {
      toast("Couldn't export", "Downloads may be blocked in this browser.", "warning");
    } finally {
      setBusy(false);
    }
  };

  const licensed = USE_API ? licensedThisQuarter(enrolments) : enrolments.filter((e) => e.stage === "licensed").length;
  const active = enrolments.filter((e) => e.status === "active").length;
  const lessons = ins.rows.reduce((a, r) => a + r.lessons, 0);
  const noShows = ins.rows.reduce((a, r) => a + r.noShow, 0);
  const b = mo.byMonth;
  const p = mo.prev;
  const intakeNow = st.intake.reduce((a, x) => a + x.value, 0);
  const overdueTotal = mo.aging.reduce((a, x) => a + x.value, 0);
  const maxLessons = Math.max(1, ...ins.rows.map((r) => r.lessons));
  const best = b.rows.reduce<(typeof b.rows)[number] | undefined>((x, r) => (!x || r.net > x.net ? r : x), undefined);
  // The statement lists the five biggest costs; the rest fold into one line.
  const tail = mo.categories.slice(5);
  const costs = [
    ...mo.categories.slice(0, 5).map((c) => ({ key: c.category, category: c.category, label: CATEGORY_LABEL[c.category], total: c.total })),
    ...(tail.length ? [{ key: "rest", category: tail.length === 1 ? tail[0].category : undefined, label: tail.length === 1 ? CATEGORY_LABEL[tail[0].category] : `${tail.length} more categories`, total: tail.reduce((a, c) => a + c.total, 0) }] : []),
  ];

  return (
    <>
      <PageHeader
        eyebrow={tab === "money" ? scope : tab === "students" ? `${enrolments.length} enrolments` : `${instructors.length} instructors`}
        title="Reports"
        actions={
          <Menu
            label={`Export ${TAB_LABEL[tab]} report`}
            buttonClassName="btn h-11 rounded-xl border-base-300 bg-base-100"
            button={
              <>
                {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <FileDown className="size-4" aria-hidden />} Export
              </>
            }
          >
            {(done) => (
              <>
                <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted">{tab === "money" ? `Income and expenses, ${periodText.toLowerCase()}` : `${TAB_LABEL[tab]} report`}</p>
                <MenuAction icon={<FileSpreadsheet className="size-4" />} onClick={() => (done(), exportAs("xlsx"))}>
                  Excel (.xlsx)
                </MenuAction>
                <MenuAction icon={<FileText className="size-4" />} onClick={() => (done(), exportAs("csv"))}>
                  CSV (Sheets, Numbers)
                </MenuAction>
                <MenuAction icon={<FileDown className="size-4" />} onClick={() => (done(), exportAs("pdf"))}>
                  PDF (to print or share)
                </MenuAction>
              </>
            )}
          </Menu>
        }
      />

      {/* One toolbar for the page: the report, and the period it covers */}
      <div className="card-surface flex flex-col gap-1.5 p-1.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="no-scrollbar flex gap-1 overflow-x-auto" role="tablist" aria-label="Reports">
          {tabs.map((k) => {
            const Icon = TAB_ICON[k];
            const on = tab === k;
            return (
              <button
                key={k}
                role="tab"
                id={`tab-${k}`}
                aria-selected={on}
                aria-controls={`panel-${k}`}
                onClick={() => go(k)}
                className={cn("inline-flex h-10 flex-1 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[0.9rem] px-3 text-sm sm:px-4 font-semibold transition-colors sm:flex-none", on ? "bg-[#161a2b] text-white dark:bg-primary dark:text-[#0e111b]" : "text-muted hover:bg-base-200 hover:text-base-content")}
              >
                <Icon className={cn("size-4 shrink-0 max-[379px]:hidden", on && "text-primary dark:text-[#0e111b]")} aria-hidden />
                {TAB_LABEL[k]}
              </button>
            );
          })}
        </div>
        {tab !== "instructors" && (
          <div className="sm:w-52">
            <Select size="sm" className="h-10" label="Period" icon={<CalendarRange className="size-4" />} value={period} onChange={setPeriod} options={PERIODS.map(([k, l]) => ({ value: k, label: l }))} />
          </div>
        )}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pt-8 sm:pt-10">
        {tab === "money" && (
          <>
            <SectionHeading title="Overview" sub={`${periodText}, compared with the period before.`} />
            <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4 xl:gap-6">
              <KpiTile label="Collected" value={rs(b.income)} icon={CircleDollarSign} delta={change(b.income, p.income)} hint={change(b.income, p.income) != null ? vsText : "student payments"} spark={b.rows.map((r) => r.income)} />
              <KpiTile label="Spent" value={rs(b.expenses)} icon={ReceiptText} delta={change(b.expenses, p.expenses)} goodWhen="down" hint={change(b.expenses, p.expenses) != null ? vsText : "all expenses"} spark={b.rows.map((r) => r.expenses)} sparkColor="var(--viz-out)" />
              <KpiTile label="Profit" value={signed(b.net)} icon={PiggyBank} tone={b.net >= 0 ? "success" : "warning"} delta={b.net >= 0 ? change(b.net, p.net) : undefined} hint={b.net >= 0 && change(b.net, p.net) != null ? vsText : "collected less spent"} spark={b.rows.map((r) => r.net)} sparkColor="var(--color-base-content)" />
              <KpiTile label="Profit margin" value={marginText(b.margin)} icon={Percent} hint={p.margin != null && marginText(p.margin) !== "N/A" ? `${p.margin}% in the period before` : "of what was collected"} spark={b.rows.map((r) => (r.income > 0 ? Math.round((r.net / r.income) * 100) : 0))} sparkColor="var(--color-base-content)" />
            </div>
            <SectionHeading className="mt-10 sm:mt-14" title="Income and spending" sub="Each month of the period, and the whole period as an income statement." />
            <div className="grid grid-cols-1 gap-5 lg:gap-6 xl:grid-cols-3">
              <Card roomy title="Income, spending and profit" sub="Per month, on one scale" className="flex flex-col xl:col-span-2">
                <ColumnChart
                  title={`Collected, spent and profit per month, ${scope}`}
                  labels={b.rows.map((r) => shortMonth(r.month))}
                  series={[
                    { key: "in", label: "Collected", color: "var(--viz-in)", values: b.rows.map((r) => r.income) },
                    { key: "out", label: "Spent", color: "var(--viz-out)", values: b.rows.map((r) => r.expenses) },
                  ]}
                  line={{ key: "net", label: "Profit", color: "var(--color-base-content)", values: b.rows.map((r) => r.net) }}
                  format={signed}
                  height={300}
                  note={(i) => (i === b.rows.length - 1 ? "so far" : undefined)}
                />
                <dl className="mt-auto grid grid-cols-1 gap-2.5 pt-6 sm:grid-cols-3 sm:gap-3">
                  {[
                    ["Best month", best ? `${monthLabel(best.month)}` : "None", best ? signed(best.net) : ""],
                    ["Collected per month", rs(b.income / Math.max(1, b.rows.length)), "on average"],
                    ["Spent per month", rs(b.expenses / Math.max(1, b.rows.length)), "on average"],
                  ].map(([k, v, h]) => (
                    <div key={k} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 rounded-xl bg-base-200 px-4 py-3.5 sm:block">
                      <dt className="truncate text-xs text-muted">{k}</dt>
                      <dd className="truncate text-right font-heading text-base font-bold tnum sm:mt-1 sm:text-left">{v}</dd>
                      <dd className="col-span-2 truncate text-xs text-muted">{h}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
              {/* The period as an income statement: what came in, each cost, what's left */}
              <Card roomy title="Income statement" sub={periodText} action={<Link href="/school/expenses/" className="text-sm font-semibold text-accent-text">Expenses</Link>}>
                <dl className="text-sm">
                  <div className="flex items-baseline justify-between gap-3 pb-4">
                    <dt className="font-semibold">Collected</dt>
                    <dd className="font-heading text-base font-bold tnum">{rs(b.income)}</dd>
                  </div>
                  <dt className="t-eyebrow border-t border-base-300 pb-2 pt-4 text-[0.68rem] text-muted">Less spending</dt>
                  {costs.length ? (
                    costs.map((c) => {
                      const share = b.income > 0 ? Math.round((c.total / b.income) * 100) : 0;
                      return (
                        <div key={c.key} className="flex items-center gap-3 py-2">
                          {c.category ? (
                            <CategoryIconTile category={c.category} className="size-7 rounded-lg" />
                          ) : (
                            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-base-200 dark:bg-base-300">
                              <Ellipsis className="size-4" aria-hidden />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-3">
                              <dt className="truncate">{c.label}</dt>
                              <dd className="shrink-0 tnum">
                                {rs(c.total)}
                                <span className="ml-1.5 inline-block w-9 text-right text-xs text-muted">{share}%</span>
                              </dd>
                            </div>
                            <dd className="mt-1 h-1 overflow-hidden rounded-full bg-base-200" aria-hidden>
                              <span className="dh-grow-x block h-full rounded-full bg-viz-out" style={{ width: `${Math.min(100, Math.max(2, share))}%` }} />
                            </dd>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <dd className="py-1.5 text-muted">No expenses in this period.</dd>
                  )}
                  <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-base-300 pt-4">
                    <dt className="text-muted">Total spent</dt>
                    <dd className="font-semibold tnum">{rs(b.expenses)}</dd>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-base-200 px-4 py-3.5">
                    <dt className="font-semibold">Profit</dt>
                    <dd className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                      {marginText(b.margin) !== "N/A" && <span className={cn("inline-flex h-6 items-center rounded-full px-2 text-xs font-semibold tnum", b.net >= 0 ? "bg-success text-success-content" : "bg-error text-error-content")}>{marginText(b.margin)}</span>}
                      <span className={cn("whitespace-nowrap font-heading text-lg font-bold tnum", b.net < 0 && "text-error")}>{signed(b.net)}</span>
                    </dd>
                  </div>
                </dl>
              </Card>
            </div>
            <SectionHeading className="mt-10 sm:mt-14" title="Where the money comes from" sub="Courses and payment methods in the period, and what's still overdue today." />
            <div className="grid grid-cols-1 gap-5 lg:gap-6 md:grid-cols-2 xl:grid-cols-3">
              <Card roomy title="Collected by package" sub="Largest first" className="flex flex-col">
                <MeterList
                  color="var(--viz-in)"
                  format={rs}
                  empty="No payments in this period."
                  rows={mo.byPackage.slice(0, 6).map((x) => ({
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
                <CardTotal label="Collected" value={rs(b.income)} />
              </Card>
              <Card roomy title="How students paid" sub="By payment method" className="flex flex-col">
                <MeterList
                  color="var(--viz-in)"
                  format={rs}
                  empty="No payments in this period."
                  rows={mo.methods.map((x) => {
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
                <CardTotal label="Paid" value={rs(mo.methods.reduce((a, x) => a + x.value, 0))} />
              </Card>
              <Card roomy title="Overdue by age" sub="How late, as of today" className="flex flex-col md:col-span-2 xl:col-span-1" action={<Link href="/school/payments/" className="text-sm font-semibold text-accent-text">Payments</Link>}>
                {overdueTotal > 0 ? (
                  <MeterList
                    color="var(--color-error)"
                    format={rs}
                    rows={mo.aging.map((x) => {
                      const Icon = AGE_ICON[x.key];
                      return {
                        key: x.key,
                        label: x.label,
                        hint: `${x.count} instalment${x.count === 1 ? "" : "s"}`,
                        value: x.value,
                        icon: (
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-base-200 dark:bg-base-300">
                            <Icon className="size-4" aria-hidden />
                          </span>
                        ),
                      };
                    })}
                  />
                ) : (
                  <p className="flex items-center gap-3 text-sm">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-success text-success-content">
                      <CircleCheck className="size-4" aria-hidden />
                    </span>
                    Every instalment is paid on time.
                  </p>
                )}
                <CardTotal label="Overdue" value={rs(overdueTotal)} tone={overdueTotal > 0 ? "error" : undefined} />
              </Card>
            </div>
            <SectionHeading className="mt-10 sm:mt-14" title="Month by month" sub="Newest first, with each month's profit margin." />
            <Card roomy>
              {/* Phones: a list (month and profit, then in and out) */}
              <ul className="-my-1 divide-y divide-base-300 sm:hidden">
                {[...b.rows].reverse().map((r) => (
                  <li key={r.month} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-3.5">
                    <p className="font-medium">{monthLabel(r.month)}</p>
                    <p className={cn("text-right font-semibold tnum", r.net < 0 && "text-error")}>{signed(r.net)}</p>
                    <p className="text-xs text-muted tnum">
                      In {rs(r.income)}, out {rs(r.expenses)}
                    </p>
                    <p className="text-right text-xs text-muted tnum">{marginText(r.income > 0 ? Math.round((r.net / r.income) * 100) : null)}</p>
                  </li>
                ))}
                <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 pt-3 font-semibold">
                  <p>Total</p>
                  <p className={cn("text-right tnum", b.net < 0 && "text-error")}>{signed(b.net)}</p>
                </li>
              </ul>
              <div className="-mx-5 hidden overflow-x-auto px-5 sm:-mx-6 sm:block sm:px-6">
                <table className="w-full min-w-[36rem] text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="pb-3 pt-1 font-semibold">Month</th>
                      <th scope="col" className="pb-3 pt-1 text-right font-semibold">Collected</th>
                      <th scope="col" className="pb-3 pt-1 text-right font-semibold">Spent</th>
                      <th scope="col" className="pb-3 pt-1 text-right font-semibold">Profit</th>
                      <th scope="col" className="pb-3 pt-1 pl-6 text-right font-semibold">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-base-300">
                    {[...b.rows].reverse().map((r) => {
                      const margin = r.income > 0 ? Math.round((r.net / r.income) * 100) : null;
                      return (
                        <tr key={r.month} className="transition-colors hover:bg-base-200/50">
                          <td className="py-3.5 font-medium">{monthLabel(r.month)}</td>
                          <td className="py-3.5 text-right tnum">{rs(r.income)}</td>
                          <td className="py-3.5 text-right tnum">{rs(r.expenses)}</td>
                          <td className={cn("py-3.5 text-right font-semibold tnum", r.net < 0 && "text-error")}>{signed(r.net)}</td>
                          <td className="py-3.5 pl-6">
                            <span className="flex items-center justify-end gap-3">
                              <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-base-200 md:block" aria-hidden>
                                {margin != null && margin > 0 && <span className="dh-grow-x block h-full rounded-full bg-viz-in" style={{ width: `${Math.min(100, margin)}%` }} />}
                              </span>
                              <span className={cn("w-14 text-right tnum", margin != null && margin < 0 ? "text-error" : "text-muted")}>{marginText(margin)}</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t-2 border-base-300 font-semibold">
                    <tr>
                      <td className="py-3.5">Total</td>
                      <td className="py-3.5 text-right tnum">{rs(b.income)}</td>
                      <td className="py-3.5 text-right tnum">{rs(b.expenses)}</td>
                      <td className={cn("py-3.5 text-right tnum", b.net < 0 && "text-error")}>{signed(b.net)}</td>
                      <td className="py-3.5 text-right tnum">{marginText(b.margin)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          </>
        )}

        {tab === "students" && (
          <>
            <SectionHeading title="Overview" sub="Where your students are now, and who joined in the period." />
            <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4 xl:gap-6">
              <KpiTile label="Active students" value={active} icon={Users} />
              <KpiTile label="New in this period" value={intakeNow} icon={GraduationCap} delta={change(intakeNow, st.before)} hint={change(intakeNow, st.before) != null ? vsText : periodText.toLowerCase()} spark={st.intake.map((x) => x.value)} />
              <KpiTile label="Licensed this quarter" value={licensed} icon={BadgeCheck} />
              <KpiTile label="Pass rate (first try)" value={`${school.passRate}%`} icon={Route} delta={USE_API ? undefined : 3} hint={USE_API ? "from the school profile" : "vs last quarter"} />
            </div>
            <SectionHeading className="mt-10 sm:mt-14" title="Enrolments" sub="Who joined each month, and where every student is in the licence process." />
            <div className="grid grid-cols-1 gap-5 lg:gap-6 xl:grid-cols-3">
              <Card roomy title="New enrolments per month" sub={periodText} className="flex flex-col xl:col-span-2">
                <ColumnChart title={`New enrolments per month, ${scope}`} labels={st.intake.map((x) => shortMonth(x.month))} series={[{ key: "new", label: "New enrolments", color: "var(--viz-in)", values: st.intake.map((x) => x.value) }]} format={(n) => `${n} student${n === 1 ? "" : "s"}`} height={240} note={(i) => (i === st.intake.length - 1 ? "so far" : undefined)} />
                <CardTotal label="New in the period" value={`${intakeNow} student${intakeNow === 1 ? "" : "s"}`} />
              </Card>
              <Card roomy title="Where students are" sub="By licence stage, in order" className="flex flex-col" action={<Link href="/school/students/" className="text-sm font-semibold text-accent-text">Students</Link>}>
                <MeterList color="var(--viz-in)" format={(n) => String(n)} rows={st.stages.map((s) => ({ key: s.stage, label: STAGE_TEXT[s.stage], value: s.value }))} />
                <CardTotal label="Students" value={String(st.stages.reduce((a, x) => a + x.value, 0))} />
              </Card>
            </div>
            <SectionHeading className="mt-10 sm:mt-14" title="Fees and packages" sub="What students owe, and the courses they choose." />
            <div className="grid grid-cols-1 gap-5 lg:gap-6 md:grid-cols-2">
              <Card
                roomy
                title="Course fees"
                sub="Current and finished students"
                className="flex flex-col"
                action={<Link href="/school/payments/" className="text-sm font-semibold text-accent-text">Payments</Link>}
              >
                <SegmentedBar
                  format={rs}
                  parts={[
                    { key: "paid", label: "Paid", value: st.fees.paid, tone: "success", hint: st.fees.fees > 0 ? `${Math.round((st.fees.paid / st.fees.fees) * 100)}% of fees` : undefined, icon: <CircleCheck className="size-4" aria-hidden /> },
                    { key: "owed", label: "Still owed", value: st.fees.owed, tone: "warning", hint: `${st.fees.owing} student${st.fees.owing === 1 ? "" : "s"}`, icon: <Clock className="size-4" aria-hidden /> },
                  ]}
                />
                <CardTotal label="Fees in total" value={rs(st.fees.fees)} />
              </Card>
              <Card roomy title="Popular packages" sub={`New enrolments, ${periodText.toLowerCase()}`} className="flex flex-col" action={<Link href="/school/packages/" className="text-sm font-semibold text-accent-text">Packages</Link>}>
                <MeterList
                  color="var(--viz-in)"
                  format={(n) => `${n} student${n === 1 ? "" : "s"}`}
                  empty="No new enrolments in this period."
                  rows={st.popular.slice(0, 6).map((x) => ({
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
                <CardTotal label="New enrolments" value={String(intakeNow)} />
              </Card>
            </div>
          </>
        )}

        {tab === "instructors" && (
          <>
            <SectionHeading title="Overview" sub="Lessons in the calendar over the last 3 weeks." />
            <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4 xl:gap-6">
              <KpiTile label="Instructors" value={instructors.length} icon={GraduationCap} />
              <KpiTile label="Lessons taught" value={lessons} icon={BadgeCheck} hint="last 3 weeks" />
              <KpiTile label="No-shows" value={noShows} icon={UserX} hint="last 3 weeks" />
              <KpiTile label="No-show rate" value={`${lessons ? Math.round((noShows / lessons) * 100) : 0}%`} icon={Percent} tone={lessons && noShows / lessons > 0.08 ? "warning" : "success"} />
            </div>
            <SectionHeading className="mt-10 sm:mt-14" title="Lessons" sub="The weeks around now, and each instructor's share." />
            <div className="grid grid-cols-1 gap-5 lg:gap-6 xl:grid-cols-3">
              <Card roomy title="Lessons per week" sub="3 weeks back to 2 weeks ahead" className="xl:col-span-1">
                <ColumnChart title="Lessons per week, 3 weeks back to 2 weeks ahead" labels={ins.weeks.map((w) => w.label)} series={[{ key: "lessons", label: "Lessons", color: "var(--viz-in)", values: ins.weeks.map((w) => w.value) }]} format={(n) => `${n} lessons`} note={(i) => (i === 3 ? "this week" : i > 3 ? "booked" : undefined)} />
              </Card>
              <Card roomy title="By instructor" sub="Active students, lessons and no-shows" className="xl:col-span-2">
                <ul className="-my-1 divide-y divide-base-300 sm:hidden">
                  {ins.rows.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 py-3.5">
                      <PersonAvatar name={r.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{r.name}</span>
                        <span className="block text-xs text-muted tnum">
                          {r.students} students, {r.lessons} lessons, {r.noShow} no-shows
                        </span>
                      </span>
                      <span className={cn("inline-flex h-6 shrink-0 items-center rounded-full px-2 text-xs font-semibold tnum", r.rate > 8 ? "bg-warning text-warning-content" : "bg-base-200 text-base-content")}>{r.rate}%</span>
                    </li>
                  ))}
                </ul>
                <div className="-mx-5 hidden overflow-x-auto px-5 sm:-mx-6 sm:block sm:px-6">
                  <table className="w-full min-w-[32rem] text-sm">
                    <thead className="text-left text-xs uppercase tracking-wide text-muted">
                      <tr>
                        <th scope="col" className="pb-3 pt-1 font-semibold">Instructor</th>
                        <th scope="col" className="pb-3 pt-1 text-right font-semibold">Students</th>
                        <th scope="col" className="pb-3 pt-1 text-right font-semibold">Lessons</th>
                        <th scope="col" className="pb-3 pt-1 text-right font-semibold">No-shows</th>
                        <th scope="col" className="pb-3 pt-1 text-right font-semibold">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-base-300">
                      {ins.rows.map((r) => (
                        <tr key={r.id}>
                          <td className="py-3.5">
                            <span className="flex items-center gap-3">
                              <PersonAvatar name={r.name} size="sm" />
                              <span className="font-medium">{r.name}</span>
                            </span>
                          </td>
                          <td className="py-3.5 text-right tnum">{r.students}</td>
                          <td className="py-3.5 text-right tnum">
                            <span className="flex items-center justify-end gap-3">
                              <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-base-200 md:block" aria-hidden>
                                <span className="dh-grow-x block h-full rounded-full bg-viz-in" style={{ width: `${(r.lessons / maxLessons) * 100}%` }} />
                              </span>
                              {r.lessons}
                            </span>
                          </td>
                          <td className="py-3.5 text-right tnum">{r.noShow}</td>
                          <td className="py-3.5 text-right tnum">
                            <span className={cn("inline-flex h-6 items-center rounded-full px-2 text-xs font-semibold", r.rate > 8 ? "bg-warning text-warning-content" : "bg-base-200 text-base-content")}>{r.rate}%</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          </>
        )}
      </div>
    </>
  );
}
