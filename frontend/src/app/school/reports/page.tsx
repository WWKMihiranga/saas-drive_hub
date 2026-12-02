"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { BadgeCheck, CalendarRange, CircleDollarSign, FileDown, FileSpreadsheet, FileText, GraduationCap, Percent, ReceiptText, Route, TrendingUp, Users, UserX } from "lucide-react";
import { Card, KpiTile, PageHeader } from "@/components/domain/portal";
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
import { licensedThisQuarter } from "@/lib/kpis";
import { categoriesOf, packageTitle } from "@/lib/licence";
import { CATEGORY_LABEL, expenseTotals, monthLabel, recentMonths } from "@/lib/expenses";
import { STAGE_TEXT, collectedByPackage, enrolmentsByMonth, instructorRows, instructorsTable, lessonsByWeek, moneyByMonth, profitLossTable, shortMonth, stageCounts, studentsTable } from "@/lib/reports";
import { isoDay, startOfWeek } from "@/lib/dates";
import { cn, rs } from "@/lib/format";
import type { ExportTable } from "@/lib/export";

type Tab = "money" | "students" | "instructors";
const TAB_LABEL: Record<Tab, string> = { money: "Money", students: "Students", instructors: "Instructors" };
const PERIODS = [
  ["3", "Last 3 months"],
  ["6", "Last 6 months"],
  ["12", "Last 12 months"],
] as const;
const signed = (n: number) => (n < 0 ? `− ${rs(-n)}` : rs(n));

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
  const [period, setPeriod] = useState<(typeof PERIODS)[number][0]>("6");
  const [busy, setBusy] = useState(false);

  const months = useMemo(() => recentMonths(Number(period)), [period]);
  const scope = `${PERIODS.find(([k]) => k === period)![1]} (${monthLabel(months.at(-1)!)} to ${monthLabel(months[0])})`;
  const mo = useMemo(() => {
    const byMonth = moneyByMonth(months, payments, expenses ?? []);
    const spent = (expenses ?? []).filter((e) => months.includes(e.date.slice(0, 7)));
    return { byMonth, categories: expenseTotals(spent).categories, byPackage: collectedByPackage(packages, payments, enrolments, months) };
  }, [months, payments, expenses, packages, enrolments]);
  const st = useMemo(() => ({ intake: enrolmentsByMonth(months, enrolments), stages: stageCounts(enrolments) }), [months, enrolments]);
  const ins = useMemo(() => ({ weeks: lessonsByWeek(events, startOfWeek(new Date())), rows: instructorRows(instructors, events, enrolments) }), [events, instructors, enrolments]);

  const nameOf = (id: string) => data.students.find((s) => s.id === id)?.name ?? "";
  const packageOf = (id: string) => {
    const p = data.packages.find((x) => x.id === id);
    return p ? `${packageTitle(p)} · ${p.transmission === "auto" ? "auto" : "manual"}` : "";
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
      toast("Export ready", `${TAB_LABEL[tab]} report · ${kind === "xlsx" ? "Excel" : kind.toUpperCase()}`);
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
                <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted">{tab === "money" ? `Income and expenses · ${PERIODS.find(([k]) => k === period)![1].toLowerCase()}` : `${TAB_LABEL[tab]} report`}</p>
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

      <div className="flex flex-col gap-3 border-b border-base-300 sm:flex-row sm:items-end sm:justify-between">
        <div className="no-scrollbar -mb-px flex gap-1 overflow-x-auto" role="tablist" aria-label="Reports">
          {tabs.map((k) => (
            <button
              key={k}
              role="tab"
              id={`tab-${k}`}
              aria-selected={tab === k}
              aria-controls={`panel-${k}`}
              onClick={() => go(k)}
              className={cn("h-11 shrink-0 border-b-2 px-4 text-sm font-semibold transition-colors", tab === k ? "border-primary text-base-content" : "border-transparent text-muted hover:text-base-content")}
            >
              {TAB_LABEL[k]}
            </button>
          ))}
        </div>
        {tab !== "instructors" && (
          <div className="pb-3 sm:w-52">
            <Select size="sm" className="h-10" label="Period" icon={<CalendarRange className="size-4" />} value={period} onChange={setPeriod} options={PERIODS.map(([k, l]) => ({ value: k, label: l }))} />
          </div>
        )}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pt-5">
        {tab === "money" && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              <KpiTile label="Collected" value={rs(b.income)} icon={CircleDollarSign} hint="student payments" />
              <KpiTile label="Spent" value={rs(b.expenses)} icon={ReceiptText} hint="all expenses" />
              <KpiTile label="Profit" value={signed(b.net)} icon={TrendingUp} tone={b.net >= 0 ? "success" : "warning"} hint="collected less spent" />
              <KpiTile label="Profit margin" value={b.margin == null ? "—" : `${b.margin}%`} icon={Percent} hint="of what was collected" />
            </div>
            <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
              <Card title="Collected and spent per month" className="xl:col-span-2">
                <ColumnChart
                  title={`Collected and spent per month, ${scope}`}
                  labels={b.rows.map((r) => shortMonth(r.month))}
                  series={[
                    { key: "in", label: "Collected", color: "var(--viz-in)", values: b.rows.map((r) => r.income) },
                    { key: "out", label: "Spent", color: "var(--viz-out)", values: b.rows.map((r) => r.expenses) },
                  ]}
                  format={rs}
                  height={240}
                  note={(i) => (i === b.rows.length - 1 ? "so far" : undefined)}
                  extra={(i) => [{ label: "Profit", value: signed(b.rows[i].net) }]}
                />
              </Card>
              <Card title="Spent by category" action={<Link href="/school/expenses/" className="text-sm font-semibold text-accent-text">Expenses</Link>}>
                <MeterList
                  color="var(--viz-out)"
                  format={rs}
                  empty="No expenses in this period."
                  rows={mo.categories.map((c) => ({ key: c.category, label: CATEGORY_LABEL[c.category], value: c.total, icon: <CategoryIconTile category={c.category} className="size-8 rounded-lg" /> }))}
                />
              </Card>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
              <Card title="Month by month" className="xl:col-span-2">
                {/* Phones: a list (month and profit, then in and out) */}
                <ul className="-my-1 divide-y divide-base-300 sm:hidden">
                  {[...b.rows].reverse().map((r) => (
                    <li key={r.month} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 py-3">
                      <p className="font-medium">{monthLabel(r.month)}</p>
                      <p className={cn("text-right font-semibold tnum", r.net < 0 && "text-error")}>{signed(r.net)}</p>
                      <p className="text-xs text-muted tnum">
                        In {rs(r.income)} · Out {rs(r.expenses)}
                      </p>
                      <p className="text-right text-xs text-muted tnum">{r.income > 0 ? `${Math.round((r.net / r.income) * 100)}%` : "—"}</p>
                    </li>
                  ))}
                  <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 pt-3 font-semibold">
                    <p>Total</p>
                    <p className={cn("text-right tnum", b.net < 0 && "text-error")}>{signed(b.net)}</p>
                  </li>
                </ul>
                <div className="-mx-5 hidden overflow-x-auto px-5 sm:-mx-6 sm:block sm:px-6">
                  <table className="w-full min-w-[30rem] text-sm">
                    <thead className="text-left text-xs uppercase tracking-wide text-muted">
                      <tr>
                        <th scope="col" className="py-2 font-semibold">Month</th>
                        <th scope="col" className="py-2 text-right font-semibold">Collected</th>
                        <th scope="col" className="py-2 text-right font-semibold">Spent</th>
                        <th scope="col" className="py-2 text-right font-semibold">Profit</th>
                        <th scope="col" className="py-2 text-right font-semibold">Margin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-base-300">
                      {[...b.rows].reverse().map((r) => (
                        <tr key={r.month}>
                          <td className="py-2.5 font-medium">{monthLabel(r.month)}</td>
                          <td className="py-2.5 text-right tnum">{rs(r.income)}</td>
                          <td className="py-2.5 text-right tnum">{rs(r.expenses)}</td>
                          <td className={cn("py-2.5 text-right font-semibold tnum", r.net < 0 && "text-error")}>{signed(r.net)}</td>
                          <td className="py-2.5 text-right text-muted tnum">{r.income > 0 ? `${Math.round((r.net / r.income) * 100)}%` : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-base-300 font-semibold">
                      <tr>
                        <td className="py-2.5">Total</td>
                        <td className="py-2.5 text-right tnum">{rs(b.income)}</td>
                        <td className="py-2.5 text-right tnum">{rs(b.expenses)}</td>
                        <td className={cn("py-2.5 text-right tnum", b.net < 0 && "text-error")}>{signed(b.net)}</td>
                        <td className="py-2.5 text-right tnum">{b.margin == null ? "—" : `${b.margin}%`}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Card>
              <Card title="Collected by package">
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
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-base-200">
                        <CategoryIcon code={categoriesOf(x.pkg)[0]} className="size-4" />
                      </span>
                    ),
                  }))}
                />
              </Card>
            </div>
          </>
        )}

        {tab === "students" && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              <KpiTile label="Active students" value={active} icon={Users} />
              <KpiTile label="New in this period" value={st.intake.reduce((a, x) => a + x.value, 0)} icon={GraduationCap} hint={PERIODS.find(([k]) => k === period)![1].toLowerCase()} />
              <KpiTile label="Licensed this quarter" value={licensed} icon={BadgeCheck} />
              <KpiTile label="Pass rate (first try)" value={`${school.passRate}%`} icon={Route} delta={USE_API ? undefined : 3} hint={USE_API ? "from the school profile" : "vs last quarter"} />
            </div>
            <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
              <Card title="New enrolments per month" className="xl:col-span-2">
                <ColumnChart title={`New enrolments per month, ${scope}`} labels={st.intake.map((x) => shortMonth(x.month))} series={[{ key: "new", label: "New enrolments", color: "var(--viz-in)", values: st.intake.map((x) => x.value) }]} format={(n) => `${n} student${n === 1 ? "" : "s"}`} note={(i) => (i === st.intake.length - 1 ? "so far" : undefined)} />
              </Card>
              <Card title="Where students are" action={<Link href="/school/students/" className="text-sm font-semibold text-accent-text">Students</Link>}>
                <p className="-mt-2 mb-4 text-sm text-muted">By licence stage</p>
                <MeterList color="var(--viz-in)" format={(n) => String(n)} rows={st.stages.map((s) => ({ key: s.stage, label: STAGE_TEXT[s.stage], value: s.value }))} />
              </Card>
            </div>
          </>
        )}

        {tab === "instructors" && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              <KpiTile label="Instructors" value={instructors.length} icon={GraduationCap} />
              <KpiTile label="Lessons taught" value={lessons} icon={BadgeCheck} hint="last 3 weeks" />
              <KpiTile label="No-shows" value={noShows} icon={UserX} hint="last 3 weeks" />
              <KpiTile label="No-show rate" value={`${lessons ? Math.round((noShows / lessons) * 100) : 0}%`} icon={Percent} tone={lessons && noShows / lessons > 0.08 ? "warning" : "success"} />
            </div>
            <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
              <Card title="Lessons per week" className="xl:col-span-1">
                <ColumnChart title="Lessons per week, 3 weeks back to 2 weeks ahead" labels={ins.weeks.map((w) => w.label)} series={[{ key: "lessons", label: "Lessons", color: "var(--viz-in)", values: ins.weeks.map((w) => w.value) }]} format={(n) => `${n} lessons`} note={(i) => (i === 3 ? "this week" : i > 3 ? "booked" : undefined)} />
              </Card>
              <Card title="By instructor" className="xl:col-span-2">
                <ul className="-my-1 divide-y divide-base-300 sm:hidden">
                  {ins.rows.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 py-3">
                      <PersonAvatar name={r.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{r.name}</span>
                        <span className="block text-xs text-muted tnum">
                          {r.students} students · {r.lessons} lessons · {r.noShow} no-shows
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
                        <th scope="col" className="py-2 font-semibold">Instructor</th>
                        <th scope="col" className="py-2 text-right font-semibold">Students</th>
                        <th scope="col" className="py-2 text-right font-semibold">Lessons</th>
                        <th scope="col" className="py-2 text-right font-semibold">No-shows</th>
                        <th scope="col" className="py-2 text-right font-semibold">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-base-300">
                      {ins.rows.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5">
                            <span className="flex items-center gap-3">
                              <PersonAvatar name={r.name} size="sm" />
                              <span className="font-medium">{r.name}</span>
                            </span>
                          </td>
                          <td className="py-2.5 text-right tnum">{r.students}</td>
                          <td className="py-2.5 text-right tnum">{r.lessons}</td>
                          <td className="py-2.5 text-right tnum">{r.noShow}</td>
                          <td className="py-2.5 text-right tnum">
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
