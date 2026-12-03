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
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {vehicles.map((v) => {
          const docs = [
            ["Revenue licence", v.revenueExpiry],
            ["Insurance", v.insuranceExpiry],
            ["Emission test", v.emissionExpiry],
          ] as const;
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
                    {CLASS_LABEL[v.cls]} · {v.transmission}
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
                  <button className="btn btn-sm btn-square h-9 rounded-lg border-base-300 bg-base-100" onClick={() => setFuel((f) => ({ open: true, vehicleId: v.id, n: f.n + 1 }))} aria-label={`Log fuel for ${v.reg}`} title="Log fuel">
                    <Fuel className="size-4" aria-hidden />
                  </button>
                  <button
                    className="btn btn-sm h-9 rounded-lg border-base-300 bg-base-100"
                    onClick={async () => {
                      if (v.status === "active") return setMaint((m) => ({ vehicle: v, n: m.n + 1 }));
                      if (!(await attempt(() => toggle(v.id), "Couldn't update the vehicle"))) return;
                      toast("Back in service", money ? "It can be booked again. Log the repair cost from Expenses › Vehicles." : "This vehicle can be booked again.", "info");
                    }}
                  >
                    <Wrench className="size-4" aria-hidden /> {v.status === "active" ? "Maintenance" : "Back in service"}
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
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
