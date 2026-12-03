"use client";
import { useIsGuardian } from "@/components/domain/GuardianGate";
import { useMemo, useState } from "react";
import { Receipt } from "lucide-react";
import { useStudentView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { toast } from "@/components/ui/Toast";
import { Card, PageHeader, StatusBadge } from "@/components/domain/portal";
import { Dialog } from "@/components/ui/Dialog";
import { MockPayHere } from "@/components/domain/MockPayHere";
import { Lottie } from "@/components/lottie/Lottie";
import { successAnimation } from "@/components/lottie/animations";
import { SchoolMark } from "@/components/ui/Brand";
import { balance } from "@/lib/rules";
import { METHOD_LABEL, cn, fmtDate, rs } from "@/lib/format";

export default function PaymentsPage() {
  const { data, enrolments, payments } = useStudentView();
  const guardian = useIsGuardian();
  const pay = useDemo((s) => s.recordPayment);
  const [paying, setPaying] = useState<{ enrolmentId: string; amount: number } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const success = useMemo(() => successAnimation(), []);
  // Courses on the go or finished. A cancelled one (e.g. a checkout left at the payment step and done
  // again) only shows when money actually changed hands on it, as history: no balance, nothing to pay.
  const shown = enrolments.filter((e) => e.status !== "cancelled" || payments.some((x) => x.enrolmentId === e.id && (x.status === "paid" || x.status === "refunded")));

  return (
    <>
      <PageHeader eyebrow="Card, LankaQR or eZ Cash" title="Payments" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {shown.map((e) => {
          const s = data.schools.find((x) => x.id === e.schoolId)!;
          const p = data.packages.find((x) => x.id === e.packageId)!;
          const bal = balance(e);
          const next = payments.find((x) => x.enrolmentId === e.id && (x.status === "due" || x.status === "overdue"));
          const pct = Math.round((e.paid / e.total) * 100);
          const cancelled = e.status === "cancelled";
          return (
            <Card key={e.id}>
              <div className="flex items-center gap-3">
                <SchoolMark monogram={s.monogram} hue={s.hue} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{s.name}</p>
                  <p className="text-sm text-muted">{p.name}</p>
                </div>
                {cancelled ? <StatusBadge status="cancelled" /> : next && <StatusBadge status={next.status} />}
              </div>
              <div className="mt-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
                <div>
                  <p className="text-sm text-muted">Balance</p>
                  <p className="font-heading text-3xl font-extrabold tnum">{rs(bal)}</p>
                  {cancelled && <p className="text-sm text-muted">Course cancelled. Nothing more to pay.</p>}
                  {next && <p className={cn("text-sm", next.status === "overdue" ? "text-error" : "text-muted")}>{next.status === "overdue" ? "Overdue since" : "Due"} {fmtDate(next.date)}</p>}
                </div>
                {bal > 0 && !guardian && (
                  <button className="btn btn-primary h-11 rounded-xl px-5" onClick={() => setPaying({ enrolmentId: e.id, amount: next?.amount ?? bal })}>
                    Pay {rs(next?.amount ?? bal)}
                  </button>
                )}
              </div>
              <div className="mt-4">
                <div className="flex justify-between text-xs text-muted">
                  <span>Paid {rs(e.paid)}</span>
                  <span>Total {rs(e.total)}</span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-base-300" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Amount paid">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#ffc400] to-[#ff8a00] transition-[width] duration-700" style={{ width: `${pct}%` }} />
                </div>
              </div>
              <ul className="mt-5 divide-y divide-base-300">
                {payments
                  .filter((x) => x.enrolmentId === e.id)
                  .map((x) => (
                    <li key={x.id} className="flex items-center gap-3 py-3 text-sm">
                      <Receipt className="size-4 text-muted" aria-hidden />
                      <div className="flex-1">
                        <p className="font-medium">{x.label}</p>
                        <p className="text-xs text-muted">
                          {fmtDate(x.date)}
                          {x.status === "paid" && `, ${METHOD_LABEL[x.method]}, receipt ${x.ref}`}
                        </p>
                      </div>
                      <span className="font-semibold tnum">{rs(x.amount)}</span>
                      <StatusBadge status={x.status} />
                    </li>
                  ))}
              </ul>
            </Card>
          );
        })}
      </div>

      <Dialog open={!!paying} onClose={() => setPaying(null)} title="Pay instalment">
        {paying && (
          <MockPayHere
            amount={paying.amount}
            merchant={data.schools.find((s) => s.id === enrolments.find((e) => e.id === paying.enrolmentId)?.schoolId)?.name ?? "School"}
            onPaid={async (m) => {
              try {
                const ref = await pay({ enrolmentId: paying.enrolmentId, amount: paying.amount, method: m, label: "Instalment" });
                setPaying(null);
                setDone(ref);
              } catch (e) {
                setPaying(null);
                toast("Payment didn't go through", (e as Error).message, "warning");
              }
            }}
          />
        )}
      </Dialog>
      <Dialog open={!!done} onClose={() => setDone(null)} title="Payment received" size="sm">
        <div className="pb-2 text-center">
          <Lottie data={success} className="mx-auto w-36" label="Payment successful" />
          <p className="font-semibold">Receipt {done}</p>
          <p className="mt-1 text-sm text-muted">Sent to your phone by SMS. Your school can see it straight away.</p>
          <button className="btn btn-primary mt-5 rounded-xl" onClick={() => setDone(null)}>
            Done
          </button>
        </div>
      </Dialog>
    </>
  );
}
