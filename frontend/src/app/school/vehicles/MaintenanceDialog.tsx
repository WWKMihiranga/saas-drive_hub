"use client";
import { useState } from "react";
import { Wrench } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, describedBy } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { attemptForm } from "@/lib/data/attempt";
import { useDemo } from "@/lib/store";
import type { Vehicle } from "@/lib/types";

const COMMON = ["Regular service", "Brake repair", "Clutch repair", "Tyre replacement", "Accident repair", "Electrical fault"];

/** Vehicles page "Maintenance": why the vehicle is off the road (kept with the date, for its history). */
export function MaintenanceDialog({ open, onClose, vehicle }: { open: boolean; onClose: () => void; vehicle: Vehicle }) {
  const toggle = useDemo((s) => s.toggleVehicleMaintenance);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (reason.trim().length < 3) return setError('Say why it is off the road, e.g. "Clutch repair".');
    setBusy(true);
    const ok = await attemptForm(() => toggle(vehicle.id, reason.trim()), (_f, m) => setError(m), "Couldn't update the vehicle");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast("Marked as in maintenance", `${vehicle.reg}: ${reason.trim()}. No new lessons can be booked in it.`, "info");
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={`${vehicle.reg} into maintenance`}
      description="No new lessons can be booked in it until it's back in service."
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={save} disabled={busy}>
            {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <Wrench className="size-4" aria-hidden />}
            Into maintenance
          </button>
        </div>
      }
    >
      <Field required label="Reason" id="maint-reason" error={error} hint="Kept in the vehicle's maintenance history.">
        <input
          id="maint-reason"
          data-autofocus
          className="input field-border h-12"
          maxLength={200}
          placeholder="e.g. Clutch repair"
          value={reason}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy("maint-reason", error)}
          onChange={(e) => (setReason(e.target.value), setError(undefined))}
        />
      </Field>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Common reasons">
        {COMMON.map((r) => (
          <button key={r} type="button" onClick={() => (setReason(r), setError(undefined))} className="h-9 rounded-full border border-base-300 px-3.5 text-sm transition-colors hover:bg-base-200">
            {r}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
