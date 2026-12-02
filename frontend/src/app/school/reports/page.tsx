"use client";
import { packageTitle } from "@/lib/licence";
import { licensedThisQuarter } from "@/lib/kpis";
import { USE_API } from "@/lib/data/config";
import { useMemo } from "react";
import { FileDown } from "lucide-react";
import { useMoneyAccess, useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { CATEGORY_LABEL, expenseTotals, monthLabel, profitByMonth, recentMonths } from "@/lib/expenses";
import { CategoryIconTile } from "@/components/domain/ExpenseBits";
import Link from "next/link";
import { Card, KpiTile, PageHeader } from "@/components/domain/portal";
import { MiniBars } from "@/components/domain/MiniBars";
import { toast } from "@/components/ui/Toast";
import { addDays, startOfWeek } from "@/lib/dates";
import { cn, rs } from "@/lib/format";

export default function ReportsPage() {
  const { data, school, events, enrolments, instructors, packages, payments } = useSchoolView();
  const money = useMoneyAccess();
  const spent = useDemo((s) => s.data.expenses);
  // Income (collected) against expenses, the last six months, and where the money went in that time.
  const pl = useMemo(() => {
    const months = recentMonths(6);
    const rows = profitByMonth(months, payments, spent ?? []);
    const inRange = (spent ?? []).filter((e) => e.date.slice(0, 7) >= months[months.length - 1]);
    const sum = (k: "income" | "expenses" | "net") => rows.reduce((a, r) => a + r[k], 0);
    return { rows, totals: { income: sum("income"), expenses: sum("expenses"), net: sum("net") }, categories: expenseTotals(inRange) };
  }, [payments, spent]);
  const r = useMemo(() => {
    const wk = startOfWeek(new Date());
    const weeks = Array.from({ length: 6 }, (_, i) => {
      const s = addDays(wk, (i - 3) * 7);
      return { label: s.toLocaleDateString("en-GB", { day: "numeric", month: "short" }), value: events.filter((e) => e.type === "lesson" && e.status !== "cancelled" && new Date(e.start) >= s && new Date(e.start) < addDays(s, 7)).length };
    });
    const byPkg = packages.map((p) => ({ label: packageTitle(p) + (p.transmission === "auto" ? " A" : " M"), value: payments.filter((x) => x.status === "paid" && enrolments.find((e) => e.id === x.enrolmentId)?.packageId === p.id).reduce((a, x) => a + x.amount, 0) }));
    const byIns = instructors.map((i) => {
      const done = events.filter((e) => e.instructorId === i.id && e.type === "lesson" && (e.status === "completed" || e.status === "no_show"));
      return { name: i.name, lessons: done.length, noShow: done.filter((e) => e.status === "no_show").length, students: enrolments.filter((e) => e.instructorId === i.id).length };
    });
    return { weeks, byPkg, byIns };
  }, [events, packages, payments, enrolments, instructors]);

  const csv = () => {
    const rows = [["Student", "Package", "Stage", "Total", "Paid"], ...enrolments.map((e) => [data.students.find((s) => s.id === e.studentId)?.name ?? "", data.packages.find((p) => p.id === e.packageId)?.name ?? "", e.stage, String(e.total), String(e.paid)])];
    const text = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    try {
      const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${school.slug}-students.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast("CSV exported", `${enrolments.length} rows`);
    } catch {
      toast("Export ready", "Downloads are disabled in this preview.", "info");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Last 6 weeks"
        title="Reports"
        actions={
          <button className="btn h-11 rounded-xl border-base-300 bg-base-100" onClick={csv}>
            <FileDown className="size-4" aria-hidden /> Export CSV
          </button>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiTile label="Pass rate (first try)" value={`${school.passRate}%`} delta={USE_API ? undefined : 3} hint={USE_API ? "from the school profile" : "vs last quarter"} />
        <KpiTile label="Licensed this quarter" value={USE_API ? licensedThisQuarter(enrolments) : enrolments.filter((e) => e.stage === "licensed").length} />
        <KpiTile label="Average lessons to pass" value="17" />
        <KpiTile label="Collected (all time)" value={rs(payments.filter((p) => p.status === "paid").reduce((a, p) => a + p.amount, 0))} />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {money && (
          <Card
            title="Income and expenses"
            className="lg:col-span-2"
            action={
              <Link href="/school/expenses/" className="text-sm font-semibold underline-offset-2 hover:underline">
                Expenses
              </Link>
            }
          >
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th className="py-2 font-semibold">Month</th>
                      <th className="py-2 text-right font-semibold">Collected</th>
                      <th className="py-2 text-right font-semibold">Spent</th>
                      <th className="py-2 text-right font-semibold">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-base-300">
                    {pl.rows.map((r) => (
                      <tr key={r.month}>
                        <td className="py-2.5 font-medium">{monthLabel(r.month)}</td>
                        <td className="py-2.5 text-right tnum">{rs(r.income)}</td>
                        <td className="py-2.5 text-right tnum">{rs(r.expenses)}</td>
                        <td className={cn("py-2.5 text-right font-semibold tnum", r.net < 0 && "text-error")}>{r.net < 0 ? `− ${rs(-r.net)}` : rs(r.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-base-300 font-semibold">
                    <tr>
                      <td className="py-2.5">6 months</td>
                      <td className="py-2.5 text-right tnum">{rs(pl.totals.income)}</td>
                      <td className="py-2.5 text-right tnum">{rs(pl.totals.expenses)}</td>
                      <td className={cn("py-2.5 text-right tnum", pl.totals.net < 0 && "text-error")}>{pl.totals.net < 0 ? `− ${rs(-pl.totals.net)}` : rs(pl.totals.net)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Spent by category</p>
                {pl.categories.categories.length === 0 ? (
                  <p className="text-sm text-muted">No expenses recorded yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {pl.categories.categories.map((c) => (
                      <li key={c.category} className="flex items-center gap-3">
                        <CategoryIconTile category={c.category} className="size-8 rounded-lg" />
                        <span className="min-w-0 flex-1">
                          <span className="flex justify-between gap-2 text-sm">
                            <span className="truncate">{CATEGORY_LABEL[c.category]}</span>
                            <span className="font-medium tnum">{rs(c.total)}</span>
                          </span>
                          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-base-200" aria-hidden>
                            <span className="block h-full rounded-full bg-muted" style={{ width: `${Math.max(3, Math.round((c.total / pl.categories.total) * 100))}%` }} />
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Card>
        )}
        <Card title="Lessons per week">
          <MiniBars data={r.weeks} format={(n) => String(n)} highlightLast={false} />
        </Card>
        <Card title="Collected by package">
          <MiniBars data={r.byPkg} format={(n) => `${Math.round(n / 1000)}k`} highlightLast={false} />
        </Card>
        <Card title="Instructors" className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="py-2 font-semibold">Instructor</th>
                  <th className="py-2 text-right font-semibold">Students</th>
                  <th className="py-2 text-right font-semibold">Lessons (3 wks)</th>
                  <th className="py-2 text-right font-semibold">No-shows</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-base-300">
                {r.byIns.map((i) => (
                  <tr key={i.name}>
                    <td className="py-2.5 font-medium">{i.name}</td>
                    <td className="py-2.5 text-right tnum">{i.students}</td>
                    <td className="py-2.5 text-right tnum">{i.lessons}</td>
                    <td className="py-2.5 text-right tnum">{i.noShow}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
