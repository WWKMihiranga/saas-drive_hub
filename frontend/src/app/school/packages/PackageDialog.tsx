"use client";
import { CategoryPicker } from "@/components/domain/CategoryPicker";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Segmented, describedBy } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { PackageCard } from "@/components/domain/PackageCard";
import { attemptForm } from "@/lib/data/attempt";
import { useSchoolView } from "@/lib/hooks";
import { checkPackage, type FieldErrors } from "@/lib/rules";
import { useDemo } from "@/lib/store";
import { categoriesOf, mainClass } from "@/lib/licence";
import type { LicenceCategory, Package, PackageInput, Transmission } from "@/lib/types";

const NUMBERS = [
  ["lessons", "Practical lessons", "60 min each"],
  ["theoryHours", "Theory hours", undefined],
  ["durationWeeks", "Typical weeks", undefined],
] as const;

const SWITCHES = [
  ["instalments", "Instalments", "Learners can pay in up to three parts"],
  ["trialVehicle", "Trial vehicle included", "The school's vehicle for the DMT trial"],
  ["popular", "Mark as “Most chosen”", "A badge on the public profile"],
] as const;

/**
 * "Add package" (no `pkg`) or "Edit". Mount with a fresh `key` each time it opens so the form
 * starts from the package's current values.
 */
export function PackageDialog({ open, onClose, pkg }: { open: boolean; onClose: () => void; pkg?: Package }) {
  const { school } = useSchoolView();
  const save = useDemo((s) => s.savePackage);
  const [form, setForm] = useState<PackageInput>(() =>
    pkg
      ? { cls: pkg.cls, categories: categoriesOf(pkg), name: pkg.name, transmission: pkg.transmission, lessons: pkg.lessons, theoryHours: pkg.theoryHours, durationWeeks: pkg.durationWeeks, price: pkg.price, instalments: pkg.instalments, trialVehicle: pkg.trialVehicle, popular: !!pkg.popular }
      : { cls: "B", categories: ["B"], name: "", transmission: "manual", lessons: 15, theoryHours: 8, durationWeeks: 12, price: 0, instalments: true, trialVehicle: true, popular: false },
  );
  const [errors, setErrors] = useState<FieldErrors<PackageInput>>({});
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof PackageInput>(k: K, v: PackageInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  // The main vehicle (lessons, fleet, search) follows the categories: car + motorcycle is a car course.
  const setCategories = (next: LicenceCategory[]) => {
    setForm((f) => ({ ...f, categories: next, cls: mainClass(next) ?? f.cls }));
    setErrors((e) => ({ ...e, categories: undefined }));
  };

  const submit = async () => {
    const found = checkPackage(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const ok = await attemptForm(() => save({ ...form, name: form.name.trim() }, pkg?.id), (field, message) => setErrors((e) => ({ ...e, [field]: message })), "Couldn't save the package");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast(pkg ? "Package updated" : "Package added", pkg ? "Students already enrolled keep the price they signed up for." : "It's on your public profile now. Learners can enrol online.");
  };

  const input = (id: keyof PackageInput, error?: string) => ({ id: `pkg-${id}`, "aria-invalid": !!error || undefined, "aria-describedby": describedBy(`pkg-${id}`, error) });
  const preview: Package = { ...form, id: pkg?.id ?? "preview", schoolId: school.id, name: form.name.trim() || "Package name" };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={pkg ? "Edit package" : "Add a package"}
      description={pkg ? "Changes show on your public profile. Students already enrolled keep their price." : "New packages show on your public profile straight away."}
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={submit} disabled={busy}>
            {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
            {pkg ? "Save changes" : "Add package"}
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]">
        <div className="space-y-4">
          <Field required label="Package name" id="pkg-name" error={errors.name} hint={"What learners see under the class, e.g. “Car (manual, weekend)”."}>
            <input {...input("name", errors.name)} data-autofocus className="input field-border h-12" maxLength={120} value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <CategoryPicker value={form.categories ?? []} onChange={setCategories} error={errors.categories} />
          <div className="border-t border-base-300 pt-4 sm:max-w-sm">
            <Segmented<Transmission> label={form.cls === "A" ? "Gearbox" : "Gearbox (main vehicle)"} value={form.transmission} options={[["manual", "Manual"], ["auto", "Automatic"]]} onChange={(v) => set("transmission", v)} />
          </div>
          {/* Subgrid: the three fields share label / input / hint rows, so the inputs line up even when a label wraps */}
          <div className="grid grid-cols-3 gap-x-3">
            {NUMBERS.map(([k, label, hint]) => (
              <Field required key={k} label={label} id={`pkg-${k}`} error={errors[k]} hint={hint} className="row-span-3 grid grid-rows-subgrid [&>label]:self-end">
                <input {...input(k, errors[k])} type="number" inputMode="numeric" min={k === "theoryHours" ? 0 : 1} className="input field-border h-12 tnum" value={Number.isNaN(form[k]) ? "" : form[k]} onChange={(e) => set(k, e.target.valueAsNumber)} />
              </Field>
            ))}
          </div>
          <Field required label="Full price (LKR)" id="pkg-price" error={errors.price} hint="The deposit follows your booking rules in Settings.">
            <input {...input("price", errors.price)} type="number" inputMode="numeric" min={1} step={500} className="input field-border h-12 text-lg tnum" placeholder="38500" value={form.price || ""} onChange={(e) => set("price", e.target.valueAsNumber || 0)} />
          </Field>
          <div className="space-y-4 border-t border-base-300 pt-4">
            {SWITCHES.map(([k, label, sub]) => (
              <label key={k} className="flex items-center justify-between gap-4">
                <span className="text-sm">
                  <span className="block font-medium">{label}</span>
                  <span className="text-muted">{sub}</span>
                </span>
                <input type="checkbox" className="switch switch-primary shrink-0" checked={form[k]} onChange={(e) => set(k, e.target.checked)} />
              </label>
            ))}
          </div>
        </div>
        <div className="hidden md:block">
          <p className="t-eyebrow mb-2 text-muted">Preview</p>
          <div className="pointer-events-none" aria-hidden>
            <PackageCard pkg={preview} hue={school.hue} />
          </div>
        </div>
      </div>
    </Dialog>
  );
}
