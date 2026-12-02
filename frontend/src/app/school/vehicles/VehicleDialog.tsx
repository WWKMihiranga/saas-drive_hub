"use client";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Segmented, describedBy } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { attemptForm } from "@/lib/data/attempt";
import { useSchoolView } from "@/lib/hooks";
import { checkVehicle, normalizeReg, type FieldErrors } from "@/lib/rules";
import { useDemo } from "@/lib/store";
import { CLASS_LABEL } from "@/lib/format";
import type { Transmission, Vehicle, VehicleClass, VehicleInput } from "@/lib/types";

const CLASSES = Object.keys(CLASS_LABEL) as VehicleClass[];

const DOCS = [
  ["revenueExpiry", "Revenue licence expires"],
  ["insuranceExpiry", "Insurance expires"],
  ["emissionExpiry", "Emission test expires"],
] as const;

/**
 * "Add vehicle" (no `vehicle`) or "Edit". Mount with a fresh `key` each time it opens so the form
 * starts from the vehicle's current values.
 */
export function VehicleDialog({ open, onClose, vehicle }: { open: boolean; onClose: () => void; vehicle?: Vehicle }) {
  const { vehicles, branches } = useSchoolView();
  const save = useDemo((s) => s.saveVehicle);
  const [form, setForm] = useState<VehicleInput>(() =>
    vehicle
      ? { branchId: vehicle.branchId, reg: vehicle.reg, model: vehicle.model, cls: vehicle.cls, transmission: vehicle.transmission, revenueExpiry: vehicle.revenueExpiry, insuranceExpiry: vehicle.insuranceExpiry, emissionExpiry: vehicle.emissionExpiry }
      : { branchId: branches[0]?.id ?? "", reg: "", model: "", cls: "B", transmission: "manual", revenueExpiry: "", insuranceExpiry: "", emissionExpiry: "" },
  );
  const [errors, setErrors] = useState<FieldErrors<VehicleInput>>({});
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof VehicleInput>(k: K, v: VehicleInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const submit = async () => {
    const others = vehicles.filter((v) => v.id !== vehicle?.id);
    const found = checkVehicle(form, others, branches.map((b) => b.id));
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const ok = await attemptForm(() => save({ ...form, reg: normalizeReg(form.reg), model: form.model.trim() }, vehicle?.id), (field, message) => setErrors((e) => ({ ...e, [field]: message })), "Couldn't save the vehicle");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast(vehicle ? "Vehicle updated" : "Vehicle added", vehicle ? `${normalizeReg(form.reg)} is saved.` : `${normalizeReg(form.reg)} can be booked for lessons now.`);
  };

  const input = (id: keyof VehicleInput, error?: string) => ({ id: `veh-${id}`, "aria-invalid": !!error || undefined, "aria-describedby": describedBy(`veh-${id}`, error) });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={vehicle ? `Edit ${vehicle.reg}` : "Add a vehicle"}
      description={vehicle ? "Update the details, or new expiry dates after a renewal." : "Bookings stop automatically when the insurance or revenue licence expires."}
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={submit} disabled={busy}>
            {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
            {vehicle ? "Save changes" : "Add vehicle"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Registration number" id="veh-reg" error={errors.reg}>
            <input
              {...input("reg", errors.reg)}
              data-autofocus
              className="input field-border h-12 font-mono uppercase tracking-wide"
              placeholder="WP CAB-4521"
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={20}
              value={form.reg}
              onChange={(e) => set("reg", e.target.value)}
            />
          </Field>
          <Field label="Make and model" id="veh-model" error={errors.model}>
            <input {...input("model", errors.model)} className="input field-border h-12" placeholder="Suzuki Alto 800" maxLength={80} value={form.model} onChange={(e) => set("model", e.target.value)} />
          </Field>
          <Field label="Class" id="veh-cls">
            <select id="veh-cls" className="select field-border h-12" value={form.cls} onChange={(e) => set("cls", e.target.value as VehicleClass)}>
              {CLASSES.map((c) => (
                <option key={c} value={c}>
                  {CLASS_LABEL[c]} ({c})
                </option>
              ))}
            </select>
          </Field>
          <Segmented<Transmission> label="Gearbox" value={form.transmission} options={[["manual", "Manual"], ["auto", "Automatic"]]} onChange={(v) => set("transmission", v)} />
          {branches.length > 1 && (
            <Field label="Branch" id="veh-branchId" error={errors.branchId} className="sm:col-span-2">
              <select {...input("branchId", errors.branchId)} className="select field-border h-12" value={form.branchId} onChange={(e) => set("branchId", e.target.value)}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <fieldset className="grid grid-cols-1 gap-4 border-t border-base-300 pt-4 sm:grid-cols-3">
          <legend className="sr-only">Document expiry dates</legend>
          {DOCS.map(([k, label]) => (
            <Field key={k} label={label} id={`veh-${k}`} error={errors[k]}>
              <input {...input(k, errors[k])} type="date" className="input field-border h-12" value={form[k]} onChange={(e) => set(k, e.target.value)} />
            </Field>
          ))}
        </fieldset>
        {errors.branchId && branches.length <= 1 && <p className="text-sm text-error">{errors.branchId}</p>}
      </div>
    </Dialog>
  );
}
