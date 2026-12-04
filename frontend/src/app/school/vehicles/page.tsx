"use client";
import { useState } from "react";
import { attempt } from "@/lib/data/attempt";
import { Archive, Car, Fuel, Pencil, Plus, Wrench } from "lucide-react";
import { retireVehicle } from "@/lib/data/owner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useMoneyAccess, useSchoolView } from "@/lib/hooks";
import { ExpenseDialog } from "@/components/domain/ExpenseDialog";
import { useDemo } from "@/lib/store";
import { Card, PageHeader, StatusBadge } from "@/components/domain/portal";
import { ROW_BTN, RowActions, ViewBar, ViewTable, useViewMode } from "@/components/domain/ViewToggle";
import { ClassIcon } from "@/components/domain/bits";
import { toast } from "@/components/ui/Toast";
import { daysBetween } from "@/lib/dates";
import { CLASS_LABEL, cn, fmtDate } from "@/lib/format";
import type { Vehicle } from "@/lib/types";
import { VehicleDialog } from "./VehicleDialog";
import { MaintenanceDialog } from "./MaintenanceDialog";

export default function VehiclesPage() {
  const { vehicles: all, events } = useSchoolView();
  // Retired vehicles keep their lesson history but leave the fleet.
  const vehicles = all.filter((v) => v.status !== "retired");
  const retired = all.filter((v) => v.status === "retired");
  const [retiring, setRetiring] = useState<Vehicle | null>(null);
  const toggle = useDemo((s) => s.toggleVehicleMaintenance);
  // `n` remounts the form on every open, so it starts from the vehicle's current values.
  const [dialog, setDialog] = useState<{ open: boolean; vehicle?: Vehicle; n: number }>({ open: false, n: 0 });
  const openDialog = (vehicle?: Vehicle) => setDialog((d) => ({ open: true, vehicle, n: d.n + 1 }));
  const money = useMoneyAccess();
  // Maintenance needs a reason; fuel is logged by vehicle (front desk too).
  const [maint, setMaint] = useState<{ vehicle?: Vehicle; n: number }>({ n: 0 });
  const [fuel, setFuel] = useState<{ open: boolean; vehicleId?: string; n: number }>({ open: false, n: 0 });
  const now = new Date();
  const [view, setView] = useViewMode("vehicles");
  const logFuel = (v: Vehicle) => setFuel((f) => ({ open: true, vehicleId: v.id, n: f.n + 1 }));
  // Active: ask why it's going off the road; in maintenance: straight back into service.
  const maintenance = async (v: Vehicle) => {
    if (v.status === "active") return setMaint((m) => ({ vehicle: v, n: m.n + 1 }));
    if (!(await attempt(() => toggle(v.id), "Couldn't update the vehicle"))) return;
    toast("Back in service", money ? "It can be booked again. Log the repair cost from Expenses › Vehicles." : "This vehicle can be booked again.", "info");
  };
  const docsOf = (v: Vehicle) =>
    [
      ["Revenue licence", v.revenueExpiry],
      ["Insurance", v.insuranceExpiry],
      ["Emission test", v.emissionExpiry],
    ] as const;
  return (
    <>
      <PageHeader
        eyebrow={`${vehicles.length} vehicles`}
        title="Vehicles"
        sub="Bookings stop automatically when insurance or the revenue licence expires, or when a car is in maintenance."
        actions={
          <button className="btn btn-primary h-11 rounded-xl" onClick={() => openDialog()}>
            <Plus className="size-4" aria-hidden /> Add vehicle
          </button>
        }
      />
      {vehicles.length === 0 && (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-base-200 dark:bg-base-300">
            <Car className="size-6" aria-hidden />
          </span>
          <p className="font-semibold">No vehicles yet</p>
          <p className="max-w-sm text-sm text-muted">Add your training vehicles to book lessons in them. You&apos;ll get SMS alerts before their documents expire.</p>
          <button className="btn btn-primary mt-2 h-11 rounded-xl" onClick={() => openDialog()}>
            <Plus className="size-4" aria-hidden /> Add vehicle
          </button>
        </Card>
      )}
      {vehicles.length > 0 && (
        <ViewBar mode={view} onChange={setView} label="Vehicles view">
          {(() => {
            const off = vehicles.filter((v) => v.status === "maintenance").length;
            const due = vehicles.filter((v) => docsOf(v).some(([, d]) => daysBetween(now, d) < 30)).length;
            if (!off && !due) return "All in service, documents up to date";
            return [off && `${off} in maintenance`, due && `${due} with a document due within 30 days`].filter(Boolean).join(", ");
          })()}
        </ViewBar>
      )}
      {view === "grid" ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {vehicles.map((v) => {
            // The document running out first, flagged when under 30 days.
            const [doc, due] = [...docsOf(v)].sort((a, b) => a[1].localeCompare(b[1]))[0];
            const soon = daysBetween(now, due) < 30;
            return (
              <li key={v.id}>
                <article className={cn("card-surface flex h-full flex-col p-4", v.status === "maintenance" && "ring-2 ring-warning/50")}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-base-200 dark:bg-base-300">
                      <ClassIcon cls={v.cls} className="size-6" />
                    </span>
                    {v.status !== "active" && <StatusBadge status={v.status} />}
                  </div>
                  <p className="mt-3 whitespace-nowrap font-mono text-sm font-semibold tracking-wide">{v.reg}</p>
                  <p className="truncate text-xs text-muted" title={v.model}>
                    {v.model}
                  </p>
                  {v.status === "maintenance" && v.maintenanceReason ? (
                    <p className="mt-2 line-clamp-2 text-xs font-medium" title={v.maintenanceReason}>
                      {v.maintenanceReason}
                    </p>
                  ) : (
                    <p className={cn("mt-2 flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs", soon ? "bg-warning/10 font-semibold ring-1 ring-inset ring-warning/40" : "text-muted")}>
                      {soon && <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden />}
                      <span className="truncate">
                        {doc} {fmtDate(due, { day: "numeric", month: "short" })}
                      </span>
                    </p>
                  )}
                  <div className="min-h-3 flex-1" aria-hidden />
                  <div className="grid grid-cols-4 border-t border-base-300 pt-2.5">
                    <button className="btn btn-text btn-square btn-sm h-9 w-full rounded-lg" onClick={() => openDialog(v)} aria-label={`Edit ${v.reg}`} title="Edit">
                      <Pencil className="size-4" aria-hidden />
                    </button>
                    <button className="btn btn-text btn-square btn-sm h-9 w-full rounded-lg" onClick={() => logFuel(v)} aria-label={`Log fuel for ${v.reg}`} title="Log fuel">
                      <Fuel className="size-4" aria-hidden />
                    </button>
                    <button className="btn btn-text btn-square btn-sm h-9 w-full rounded-lg" onClick={() => maintenance(v)} aria-label={v.status === "active" ? `Send ${v.reg} to maintenance` : `${v.reg} back in service`} title={v.status === "active" ? "Maintenance" : "Back in service"}>
                      <Wrench className="size-4" aria-hidden />
                    </button>
                    <button className="btn btn-text btn-square btn-sm h-9 w-full rounded-lg" onClick={() => setRetiring(v)} aria-label={`Retire ${v.reg}`} title="Retire">
                      <Archive className="size-4" aria-hidden />
                    </button>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      ) : view === "table" && vehicles.length > 0 ? (
        <ViewTable
          label="Vehicles"
          head={
            <>
              <th>Vehicle</th>
              <th className="hidden lg:table-cell">Class</th>
              <th className="hidden sm:table-cell">Status</th>
              <th className="hidden md:table-cell 2xl:hidden">Next renewal</th>
              {["Revenue licence", "Insurance", "Emission test"].map((k) => (
                <th key={k} className="hidden 2xl:table-cell">
                  {k}
                </th>
              ))}
              <th className="hidden text-right xl:table-cell">Upcoming</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </>
          }
        >
          {vehicles.map((v) => (
            <tr key={v.id}>
              <td>
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-base-200 dark:bg-base-300">
                    <ClassIcon cls={v.cls} className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block whitespace-nowrap font-mono font-semibold tracking-wide">{v.reg}</span>
                    <span className="block text-xs text-muted lg:whitespace-nowrap">{v.model}</span>
                  </span>
                </div>
              </td>
              <td className="hidden whitespace-nowrap lg:table-cell">
                {CLASS_LABEL[v.cls]}
                <span className="block text-xs capitalize text-muted">{v.transmission}</span>
              </td>
              <td className="hidden sm:table-cell">
                <StatusBadge status={v.status} />
                {v.status === "maintenance" && v.maintenanceReason && (
                  <span className="mt-1 block max-w-48 truncate text-xs text-muted" title={v.maintenanceReason}>
                    {v.maintenanceReason}
                  </span>
                )}
              </td>
              {(() => {
                // Below 2xl: just the document running out first.
                const [k, d] = [...docsOf(v)].sort((a, b) => a[1].localeCompare(b[1]))[0];
                return (
                  <td className="hidden md:table-cell 2xl:hidden">
                    <DocDate d={d} now={now} />
                    <span className="mt-0.5 block whitespace-nowrap text-xs text-muted">{k}</span>
                  </td>
                );
              })()}
              {docsOf(v).map(([k, d]) => (
                <td key={k} className="hidden 2xl:table-cell">
                  <DocDate d={d} now={now} />
                </td>
              ))}
              <td className="hidden text-right xl:table-cell tnum">{events.filter((e) => e.vehicleId === v.id && new Date(e.start) > now && e.status === "scheduled").length}</td>
              <td>
                <RowActions>
                  <button className={ROW_BTN} onClick={() => openDialog(v)} aria-label={`Edit ${v.reg}`} title="Edit">
                    <Pencil className="size-4" aria-hidden />
                  </button>
                  <button className={ROW_BTN} onClick={() => logFuel(v)} aria-label={`Log fuel for ${v.reg}`} title="Log fuel">
                    <Fuel className="size-4" aria-hidden />
                  </button>
                  <button className={ROW_BTN} onClick={() => maintenance(v)} aria-label={v.status === "active" ? `Send ${v.reg} to maintenance` : `${v.reg} back in service`} title={v.status === "active" ? "Maintenance" : "Back in service"}>
                    <Wrench className="size-4" aria-hidden />
                  </button>
                  <button className={ROW_BTN} onClick={() => setRetiring(v)} aria-label={`Retire ${v.reg}`} title="Retire">
                    <Archive className="size-4" aria-hidden />
                  </button>
                </RowActions>
              </td>
            </tr>
          ))}
        </ViewTable>
      ) : (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {vehicles.map((v) => {
          const docs = docsOf(v);
          const upcoming = events.filter((e) => e.vehicleId === v.id && new Date(e.start) > now && e.status === "scheduled").length;
          return (
            <Card key={v.id} className={cn(v.status === "maintenance" && "shadow-card ring-2 ring-warning/50")}>
              <div className="flex flex-wrap items-start gap-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-base-200 dark:bg-base-300">
                  <ClassIcon cls={v.cls} className="size-6" />
                </span>
                <div className="min-w-[8.5rem] flex-1">
                  <p className="font-semibold">{v.model}</p>
                  <p className="whitespace-nowrap font-mono text-sm tracking-wide">{v.reg}</p>
                  <p className="text-xs text-muted">
                    {CLASS_LABEL[v.cls]}, {v.transmission}
                  </p>
                </div>
                <StatusBadge status={v.status} />
              </div>
              {v.status === "maintenance" && v.maintenanceReason && (
                <p className="mt-4 flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
                  <Wrench className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <span className="font-semibold">{v.maintenanceReason}</span>
                    {v.maintenanceSince && <span className="block text-xs text-muted">Off the road since {fmtDate(`${v.maintenanceSince}T00:00:00`)}</span>}
                  </span>
                </p>
              )}
              <ul className="mt-4 space-y-1.5">
                {docs.map(([k, d]) => {
                  const days = daysBetween(now, d);
                  return (
                    <li key={k} className={cn("flex justify-between rounded-lg px-3 py-2 text-sm", days < 30 ? "bg-warning/10 ring-1 ring-inset ring-warning/40" : "bg-base-200")}>
                      <span className={days < 30 ? "flex items-center gap-2 font-semibold" : "text-muted"}>
                        {days < 30 && <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden />}
                        {k}
                      </span>
                      <span className="font-medium tnum">{fmtDate(d)}</span>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-muted">{upcoming} upcoming bookings</span>
                <div className="flex w-full flex-wrap gap-2 [&>button:last-child]:basis-full">
                  <button className="btn btn-sm btn-square h-9 rounded-lg border-base-300 bg-base-100" onClick={() => setRetiring(v)} aria-label={`Retire ${v.reg}`} title="Retire">
                    <Archive className="size-4" aria-hidden />
                  </button>
                  <button className="btn btn-sm h-9 rounded-lg border-base-300 bg-base-100" onClick={() => openDialog(v)} aria-label={`Edit ${v.reg}`}>
                    <Pencil className="size-4" aria-hidden /> Edit
                  </button>
                  <button className="btn btn-sm btn-square h-9 rounded-lg border-base-300 bg-base-100" onClick={() => logFuel(v)} aria-label={`Log fuel for ${v.reg}`} title="Log fuel">
                    <Fuel className="size-4" aria-hidden />
                  </button>
                  <button
                    className="btn btn-sm h-9 rounded-lg border-base-300 bg-base-100"
                    onClick={() => maintenance(v)}
                  >
                    <Wrench className="size-4" aria-hidden /> {v.status === "active" ? "Maintenance" : "Back in service"}
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      )}
      {retired.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-semibold text-muted">Retired ({retired.length})</summary>
          <ul className="mt-2 divide-y divide-base-300 rounded-xl bg-base-200/60 px-4">
            {retired.map((v) => (
              <li key={v.id} className="flex flex-wrap justify-between gap-2 py-2.5 text-sm">
                <span className="font-medium">{v.model}</span>
                <span className="font-mono text-muted">{v.reg}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <ConfirmDialog
        open={!!retiring}
        onClose={() => setRetiring(null)}
        title={`Retire ${retiring?.reg ?? ""}?`}
        description="It leaves your fleet for good (sold or scrapped). Its past lessons stay on record. Use Maintenance instead if it's coming back."
        confirmLabel="Retire"
        onConfirm={async () => {
          const v = retiring!;
          if (await attempt(() => retireVehicle(v.id), "Couldn't retire the vehicle")) toast("Vehicle retired", `${v.reg} is no longer in your fleet.`, "info");
        }}
      />
      {maint.vehicle && <MaintenanceDialog key={maint.n} open={!!maint.vehicle} vehicle={maint.vehicle} onClose={() => setMaint((m) => ({ ...m, vehicle: undefined }))} />}
      <ExpenseDialog key={`fuel-${fuel.n}`} open={fuel.open} fuelOnly={!money} preset={{ category: "fuel", vehicleId: fuel.vehicleId }} onClose={() => setFuel((f) => ({ ...f, open: false }))} />
      <VehicleDialog key={dialog.n} open={dialog.open} vehicle={dialog.vehicle} onClose={() => setDialog((d) => ({ ...d, open: false }))} />
    </>
  );
}

/** A document's expiry in the Table view, flagged (dot, tint, outline) when it runs out within 30 days. */
function DocDate({ d, now }: { d: string; now: Date }) {
  const soon = daysBetween(now, d) < 30;
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap tnum", soon && "rounded-md bg-warning/10 px-2 py-0.5 font-semibold ring-1 ring-inset ring-warning/40")}>
      {soon && <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden />}
      {fmtDate(d)}
      {soon && <span className="sr-only"> (renew soon)</span>}
    </span>
  );
}
