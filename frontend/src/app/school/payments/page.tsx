"use client";
import { remindOverdue } from "@/lib/data/owner";
import { attempt } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BellRing, CircleDollarSign, Clock, TriangleAlert } from "lucide-react";
import { useSchoolView } from "@/lib/hooks";
import { KpiTile, PageHeader, StatusBadge } from "@/components/domain/portal";
import { PersonAvatar } from "@/components/ui/Brand";
import { toast } from "@/components/ui/Toast";
import { METHOD_LABEL, cn, fmtDate, rs } from "@/lib/format";

type F = "all" | "paid" | "due" | "overdue";

export default function SchoolPayments() {
  const { data, payments } = useSchoolView();
  const [f, setF] = useState<F>("all");
  const rows = useMemo(() => [...payments].filter((p) => f === "all" || p.status === f).sort((a, b) => b.date.localeCompare(a.date)), [payments, f]);
  const sum = (s: string) => payments.filter((p) => p.status === s).reduce((a, p) => a + p.amount, 0);
  const name = (id: string) => data.students.find((s) => s.id === id)?.name ?? "—";
  const overdue = payments.filter((p) => p.status === "overdue");

  return (
    <>
      <PageHeader
        eyebrow="PayHere · cash · bank"
        title="Payments"
        actions={
          overdue.length > 0 && (
            <button className="btn btn-primary h-11 rounded-xl" onClick={async () => {
                let sent = overdue.length;
                if (USE_API && !(await attempt(async () => (sent = (await remindOverdue()).sent), "Couldn't send reminders"))) return;
                toast("Reminders sent", `${sent} students reminded by SMS in their own language.`, "info");
              }}>
              <BellRing className="size-4" aria-hidden /> Remind {overdue.length} overdue
            </button>
          )
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <KpiTile label="Collected (all time)" value={rs(sum("paid"))} icon={CircleDollarSign} tone="success" />
        <KpiTile label="Due in the next 30 days" value={rs(sum("due"))} icon={Clock} />
        <KpiTile label="Overdue" value={rs(sum("overdue"))} icon={TriangleAlert} tone="warning" hint={`${overdue.length} instalments`} />
      </div>
      <div className="no-scrollbar -mx-4 my-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {(["all", "paid", "due", "overdue"] as F[]).map((x) => (
          <button key={x} onClick={() => setF(x)} aria-pressed={f === x} className={cn("h-10 shrink-0 rounded-full border px-4 text-sm capitalize", f === x ? "border-transparent bg-[#161a2b] font-semibold text-white dark:bg-primary dark:text-[#0e111b]" : "border-base-300 bg-base-100")}>
            {x}
          </button>
        ))}
      </div>
      <div className="card-surface divide-y divide-base-300 overflow-hidden">
        {rows.map((p) => (
          <Link key={p.id} href={`/school/student/?id=${p.enrolmentId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-base-200/60 sm:px-5">
            <PersonAvatar name={name(p.studentId)} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{name(p.studentId)}</p>
              <p className="truncate text-xs text-muted">
                {p.label} · {fmtDate(p.date)}
                {p.status === "paid" && ` · ${METHOD_LABEL[p.method]} · ${p.ref}`}
              </p>
            </div>
            <span className="text-sm font-semibold tnum">{rs(p.amount)}</span>
            <span className="hidden w-20 text-right sm:block">
              <StatusBadge status={p.status} />
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}
