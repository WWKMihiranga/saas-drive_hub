"use client";
import { useMemo, useState } from "react";
import { Car, Fuel, Gauge, Wrench } from "lucide-react";
import { ClassIcon } from "@/components/domain/bits";
import { StatusBadge } from "@/components/domain/portal";
import { ExpenseDialog } from "@/components/domain/ExpenseDialog";
import { monthLabel, recentMonths, vehicleCosts } from "@/lib/expenses";
import { useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { fmtDate, rs } from "@/lib/format";
import type { ExpenseInput } from "@/lib/types";

const day = (d: string) => fmtDate(`${d}T00:00:00`);

/** Running costs per vehicle: fuel this month, last fill-up, and the maintenance history with reasons. */
export function VehicleCostsTab() {
  const { vehicles } = useSchoolView();
  const expenses = useDemo((s) => s.data.expenses);
  const [month] = recentMonths(1);
  const [log, setLog] = useState<{ open: boolean; preset?: Partial<ExpenseInput>; n: number }>({ open: false, n: 0 });
  const [all, setAll] = useState<Record<string, boolean>>({});
  const fleet = useMemo(() => vehicles.filter((v) => v.status !== "retired").map((v) => ({ v, c: vehicleCosts(v, expenses ?? [], month) })), [vehicles, expenses, month]);
  const open = (preset: Partial<ExpenseInput>) => setLog((d) => ({ open: true, preset, n: d.n + 1 }));

  if (!fleet.length)
    return (
      <div className="card-surface flex flex-col items-center gap-2 px-6 py-12 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-base-200 dark:bg-base-300">
          <Car className="size-5" aria-hidden />
        </span>
        <p className="font-semibold">No vehicles yet</p>
        <p className="max-w-sm text-sm text-muted">Add your vehicles on the Vehicles page to track fuel and maintenance by vehicle number.</p>
      </div>
    );

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {fleet.map(({ v, c }) => {
          const shown = all[v.id] ? c.repairs : c.repairs.slice(0, 3);
          return (
            <section key={v.id} className="card-surface flex min-w-0 flex-col p-5" aria-label={`${v.reg} running costs`}>
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-base-200 dark:bg-base-300">
                  <ClassIcon cls={v.cls} className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="whitespace-nowrap font-mono text-sm font-semibold tracking-wide">{v.reg}</p>
                  <p className="truncate text-xs text-muted">{v.model}</p>
                </div>
                {v.status === "maintenance" && <StatusBadge status="maintenance" />}
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl bg-base-200 px-3 py-2.5">
                  <dt className="text-xs text-muted">Fuel in {monthLabel(month).split(" ")[0]}</dt>
                  <dd className="font-semibold tnum">{rs(c.fuelMonth)}</dd>
                  <dd className="text-xs text-muted tnum">{c.litresMonth ? `${c.litresMonth} L` : "No fills"}</dd>
                </div>
                <div className="rounded-xl bg-base-200 px-3 py-2.5">
                  <dt className="text-xs text-muted">Last fill-up</dt>
                  <dd className="font-semibold tnum">{c.lastFill ? day(c.lastFill.date) : "None yet"}</dd>
                  <dd className="flex items-center gap-1 text-xs text-muted tnum">
                    {c.lastFill?.odometer != null && <Gauge className="size-3" aria-hidden />}
                    {c.lastFill?.odometer != null ? `${c.lastFill.odometer.toLocaleString("en-GB")} km` : "no reading"}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold">Maintenance history</h3>
                  {c.maintenanceAll > 0 && <span className="text-xs text-muted tnum">{rs(c.maintenanceAll)} in all</span>}
                </div>
                {v.status === "maintenance" && v.maintenanceReason && (
                  <p className="mt-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
                    <span className="font-semibold">Off the road{v.maintenanceSince ? ` since ${day(v.maintenanceSince)}` : ""}:</span> {v.maintenanceReason}
                  </p>
                )}
                {c.repairs.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">No repairs or services recorded.</p>
                ) : (
                  <ol className="mt-2 space-y-1.5">
                    {shown.map((r) => (
                      <li key={r.id} className="flex items-start justify-between gap-3 rounded-lg px-3 py-2 text-sm ring-1 ring-inset ring-base-300">
                        <span className="min-w-0">
                          <span className="block font-medium leading-snug">{r.reason}</span>
                          <span className="block text-xs text-muted">
                            {day(r.date)}
                            {r.vendor ? `, ${r.vendor}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 font-semibold tnum">{rs(r.amount)}</span>
                      </li>
                    ))}
                  </ol>
                )}
                {c.repairs.length > 3 && (
                  <button type="button" className="mt-1.5 text-xs font-semibold underline-offset-2 hover:underline" onClick={() => setAll((a) => ({ ...a, [v.id]: !a[v.id] }))}>
                    {all[v.id] ? "Show fewer" : `Show all ${c.repairs.length}`}
                  </button>
                )}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button className="btn btn-sm h-10 rounded-lg border-base-300 bg-base-100" onClick={() => open({ category: "fuel", vehicleId: v.id })}>
                  <Fuel className="size-4" aria-hidden /> Log fuel
                </button>
                <button className="btn btn-sm h-10 rounded-lg border-base-300 bg-base-100" onClick={() => open({ category: "maintenance", vehicleId: v.id, reason: v.status === "maintenance" ? v.maintenanceReason : undefined })}>
                  <Wrench className="size-4" aria-hidden /> Log repair
                </button>
              </div>
            </section>
          );
        })}
      </div>
      <ExpenseDialog key={log.n} open={log.open} preset={log.preset} onClose={() => setLog((d) => ({ ...d, open: false }))} />
    </>
  );
}
