"use client";
import { useState } from "react";
import { Card, PageHeader } from "@/components/domain/portal";
import { toast } from "@/components/ui/Toast";
import { savePlans } from "@/lib/data/admin";
import { attempt } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";
import { useDemo } from "@/lib/store";
import type { PlanRow } from "@/lib/types";

const INIT = [
  { name: "Starter", price: 4900, students: 60, sms: 300, branches: 1 },
  { name: "Growth", price: 9900, students: 250, sms: 1500, branches: 2 },
  { name: "Multi-branch", price: 19900, students: 0, sms: 6000, branches: 0 },
];

type PlanForm = (typeof INIT)[number] & { code?: PlanRow["code"] };

export default function PlansPage() {
  // api mode: the saved plans (same fields, plus the plan code); mock mode: the demo's values.
  const saved = useDemo((s) => s.data.plans);
  const [plans, setPlans] = useState<PlanForm[]>(() => saved?.map(({ code, name, price, students, sms, branches }) => ({ code, name, price, students, sms, branches })) ?? INIT);
  const set = (i: number, k: keyof (typeof INIT)[number], v: string) => setPlans((p) => p.map((x, j) => (j === i ? { ...x, [k]: k === "name" ? v : Number(v) } : x)));
  return (
    <>
      <PageHeader eyebrow="LKR per month" title="Subscription plans" sub="0 means unlimited. Changes apply to new billing periods." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {plans.map((p, i) => (
          <Card key={i} title={p.name}>
            <div className="space-y-3">
              {(
                [
                  ["price", "Price (LKR)"],
                  ["students", "Active students"],
                  ["sms", "SMS per month"],
                  ["branches", "Branches"],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex items-center justify-between gap-3">
                  <span className="text-sm text-muted">{l}</span>
                  <input type="number" className="input field-border h-10 w-32 pe-3 text-right tnum" value={p[k]} onChange={(e) => set(i, k, e.target.value)} />
                </label>
              ))}
            </div>
          </Card>
        ))}
      </div>
      <button
        className="btn btn-primary mt-5 h-11 rounded-xl"
        onClick={async () => {
          if (!USE_API) return toast("Plans saved");
          const rows = plans.filter((p): p is PlanForm & { code: PlanRow["code"] } => !!p.code).map((p) => ({ ...p, code: p.code }));
          if (await attempt(() => savePlans(rows), "Couldn't save the plans")) toast("Plans saved");
        }}
      >
        Save plans
      </button>
    </>
  );
}
