"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Fuel, Lock, Plus, ReceiptText, Scale, Users } from "lucide-react";
import { KpiTile, PageHeader } from "@/components/domain/portal";
import { ExpenseDialog } from "@/components/domain/ExpenseDialog";
import { useMoneyAccess, useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { monthLabel, monthOf, profitByMonth, recentMonths } from "@/lib/expenses";
import { cn, rs } from "@/lib/format";
import { ExpensesTab } from "./ExpensesTab";
import { SalariesTab } from "./SalariesTab";
import { VehicleCostsTab } from "./VehicleCostsTab";

const TABS = [
  ["expenses", "Expenses"],
  ["salaries", "Salaries"],
  ["vehicles", "Vehicles"],
] as const;
type Tab = (typeof TABS)[number][0];

export default function Page() {
  // useSearchParams (?tab=) needs a Suspense boundary in a static export.
  return (
    <Suspense>
      <SchoolExpenses />
    </Suspense>
  );
}

function SchoolExpenses() {
  const params = useSearchParams();
  const router = useRouter();
  const tab: Tab = TABS.some(([k]) => k === params.get("tab")) ? (params.get("tab") as Tab) : "expenses";
  const go = (t: Tab) => router.replace(t === "expenses" ? "/school/expenses/" : `/school/expenses/?tab=${t}`, { scroll: false });
  const allowed = useMoneyAccess();
  const hydrated = useDemo((s) => s.hydrated);
  const { payments } = useSchoolView();
  const expenses = useDemo((s) => s.data.expenses);
  const runs = useDemo((s) => s.data.salaryRuns);
  // `n` remounts the dialog on every open, so it starts empty.
  const [adding, setAdding] = useState({ open: false, n: 0 });

  const k = useMemo(() => {
    const [thisMonth, lastMonth] = recentMonths(2);
    const list = expenses ?? [];
    const [now] = profitByMonth([thisMonth], payments, list);
    const fuel = list.filter((e) => e.category === "fuel" && monthOf(e.date) === thisMonth);
    const lastRun = runs?.find((r) => r.month === lastMonth);
    return { thisMonth, lastMonth, now, fuel: fuel.reduce((s, e) => s + e.amount, 0), fills: fuel.length, lastRun };
  }, [expenses, runs, payments]);

  if (hydrated && !allowed)
    return (
      <>
        <PageHeader title="Expenses" />
        <div className="card-surface flex flex-col items-center gap-3 px-6 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-base-200 dark:bg-base-300">
            <Lock className="size-5" aria-hidden />
          </span>
          <p className="font-semibold">Only the owner and accountant see expenses</p>
          <p className="max-w-sm text-sm text-muted">You can still log fuel for a vehicle from the Vehicles page.</p>
          <Link href="/school/vehicles/" className="btn mt-2 h-11 rounded-xl border-base-300 bg-base-100">
            <Fuel className="size-4" aria-hidden /> Go to Vehicles
          </Link>
        </div>
      </>
    );

  return (
    <>
      <PageHeader
        eyebrow="Rent, utilities, fuel and salaries"
        title="Expenses"
        actions={
          <button className="btn btn-primary h-11 rounded-xl" onClick={() => setAdding((a) => ({ open: true, n: a.n + 1 }))}>
            <Plus className="size-4" aria-hidden /> Add expense
          </button>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiTile label="Spent this month" value={rs(k.now.expenses)} icon={ReceiptText} hint={monthLabel(k.thisMonth)} />
        <KpiTile label="Income less expenses" value={k.now.net < 0 ? `− ${rs(-k.now.net)}` : rs(k.now.net)} icon={Scale} tone={k.now.net >= 0 ? "success" : "warning"} hint={`Collected ${rs(k.now.income)} this month`} />
        <KpiTile label="Fuel this month" value={rs(k.fuel)} icon={Fuel} hint={`${k.fills} fill-ups`} />
        <KpiTile label={`Salaries for ${monthLabel(k.lastMonth).split(" ")[0]}`} value={k.lastRun ? rs(k.lastRun.cost) : "Not recorded"} icon={Users} tone={k.lastRun ? "default" : "warning"} hint={k.lastRun ? "Paid, with EPF and ETF" : "Record it on the Salaries tab"} />
      </div>

      <div className="mt-6 border-b border-base-300">
        <div className="no-scrollbar -mb-px flex gap-1 overflow-x-auto" role="tablist" aria-label="Expenses sections">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              id={`tab-${key}`}
              aria-selected={tab === key}
              aria-controls={`panel-${key}`}
              onClick={() => go(key)}
              className={cn("h-11 shrink-0 border-b-2 px-4 text-sm font-semibold transition-colors", tab === key ? "border-primary text-base-content" : "border-transparent text-muted hover:text-base-content")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pt-5">
        {tab === "expenses" ? <ExpensesTab /> : tab === "salaries" ? <SalariesTab /> : <VehicleCostsTab />}
      </div>
      <ExpenseDialog key={adding.n} open={adding.open} onClose={() => setAdding((a) => ({ ...a, open: false }))} />
    </>
  );
}
