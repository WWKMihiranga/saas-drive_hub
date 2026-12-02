"use client";
import { packageTitle } from "@/lib/licence";
import { licensedThisQuarter } from "@/lib/kpis";
import { USE_API } from "@/lib/data/config";
import { useMemo } from "react";
import { FileDown } from "lucide-react";
import { useSchoolView } from "@/lib/hooks";
import { Card, KpiTile, PageHeader } from "@/components/domain/portal";
import { MiniBars } from "@/components/domain/MiniBars";
import { toast } from "@/components/ui/Toast";
import { addDays, startOfWeek } from "@/lib/dates";
import { rs } from "@/lib/format";

export default function ReportsPage() {
  const { data, school, events, enrolments, instructors, packages, payments } = useSchoolView();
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
