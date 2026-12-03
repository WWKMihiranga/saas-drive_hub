"use client";
import { Select } from "@/components/ui/Select";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Required, Segmented, describedBy } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { attemptForm } from "@/lib/data/attempt";
import { saveInstructor } from "@/lib/data/owner";
import { useSchoolView } from "@/lib/hooks";
import { LOCALE_LABEL } from "@/lib/i18n";
import { CLASS_LABEL, cn } from "@/lib/format";
import { isoDay, addMonths } from "@/lib/dates";
import type { Instructor, InstructorInput, Locale, VehicleClass } from "@/lib/types";

const CLASSES = Object.keys(CLASS_LABEL) as VehicleClass[];
const LOCALES = Object.keys(LOCALE_LABEL) as Locale[];
type Errors = Partial<Record<keyof InstructorInput, string>>;

/** Same checks as drivehub-api's InstructorAdminService. */
export function checkInstructor(f: InstructorInput, branchIds: string[], now = new Date()): Errors {
  const e: Errors = {};
  if (!f.name.trim() || f.name.trim().length > 120) e.name = "Enter their name (up to 120 characters).";
  if (f.phone.trim() && !/^(\+94|0)?7\d{8}$/.test(f.phone.replace(/[\s-]/g, ""))) e.phone = "Enter their mobile number, for example 077 123 4567.";
  if (!branchIds.includes(f.branchId)) e.branchId = "Choose one of your branches.";
  if (!/^[A-Z0-9/-]{3,30}$/.test(f.licenceNo.replace(/\s+/g, "").toUpperCase())) e.licenceNo = "Enter their DMT instructor licence number, for example DI-WP-1182.";
  if (!f.licenceExpiry || f.licenceExpiry < isoDay(addMonths(now, -60)) || f.licenceExpiry > isoDay(addMonths(now, 180))) e.licenceExpiry = "Enter the licence expiry date.";
  if (!Number.isInteger(f.years) || f.years < 0 || f.years > 60) e.years = "Enter 0 to 60 years.";
  if (!f.languages.length) e.languages = "Choose at least one language they teach in.";
  if (!f.classes.length) e.classes = "Choose at least one vehicle class they teach.";
  return e;
}

/** "Add instructor" (no `instructor`) or "Edit". Mount with a fresh `key` each time it opens. */
export function InstructorDialog({ open, onClose, instructor }: { open: boolean; onClose: () => void; instructor?: Instructor }) {
  const { branches } = useSchoolView();
  const [f, setF] = useState<InstructorInput>(() =>
    instructor
      ? { branchId: instructor.branchId, name: instructor.name, gender: instructor.gender, phone: instructor.phone ?? "", licenceNo: instructor.licenceNo, licenceExpiry: instructor.licenceExpiry, years: instructor.years, languages: instructor.languages, classes: instructor.classes }
      : { branchId: branches[0]?.id ?? "", name: "", gender: "female", phone: "", licenceNo: "", licenceExpiry: "", years: 0, languages: ["si"], classes: ["B"] },
  );
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof InstructorInput>(k: K, v: InstructorInput[K]) => (setF((x) => ({ ...x, [k]: v })), setErrors((e) => ({ ...e, [k]: undefined })));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const aria = (k: keyof InstructorInput) => ({ id: `ins-${k}`, "aria-invalid": !!errors[k] || undefined, "aria-describedby": describedBy(`ins-${k}`, errors[k]) });

  const submit = async () => {
    const found = checkInstructor(f, branches.map((b) => b.id));
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const ok = await attemptForm(() => saveInstructor({ ...f, name: f.name.trim(), licenceNo: f.licenceNo.trim() }, instructor?.id), (field, message) => setErrors((e) => ({ ...e, [field]: message })), "Couldn't save the instructor");
    setBusy(false);
    if (!ok) return;
    onClose();
    const first = f.name.trim().split(" ")[0];
    toast(instructor ? "Instructor updated" : "Instructor added", instructor ? undefined : f.phone.trim() ? `${first} can sign in to the instructor app with ${f.phone.trim()}. They work Mon–Sat 6 am – 7 pm until they change it.` : `${first} works Mon–Sat 6 am – 7 pm. Add a mobile number so they can use the instructor app.`);
  };

  const chip = (on: boolean) => cn("h-10 rounded-full border px-4 text-sm", on ? "border-transparent bg-primary font-semibold text-[#161a2b]" : "border-base-300");

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={instructor ? `Edit ${instructor.name}` : "Add an instructor"}
      description={instructor ? "Update their licence after a renewal, or what they teach." : "Licences are checked before every booking."}
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={submit} disabled={busy}>
            {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
            {instructor ? "Save changes" : "Add instructor"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field required label="Name" id="ins-name" error={errors.name}>
            <input {...aria("name")} data-autofocus className="input field-border h-12" maxLength={120} value={f.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Segmented<"female" | "male"> label="Gender" value={f.gender} options={[["female", "Female"], ["male", "Male"]]} onChange={(v) => set("gender", v)} />
          <Field label="Mobile number (optional)" id="ins-phone" error={errors.phone} hint="For the instructor app (SMS code sign-in).">
            <input {...aria("phone")} type="tel" inputMode="tel" autoComplete="off" className="input field-border h-12" placeholder="077 123 4567" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          {branches.length > 1 && (
            <Field required label="Branch" id="ins-branchId" error={errors.branchId}>
              <Select id="ins-branchId" label="Branch" invalid={!!errors.branchId} describedBy={describedBy("ins-branchId", errors.branchId)} value={f.branchId} onChange={(v) => set("branchId", v)} options={branches.map((b) => ({ value: b.id, label: b.name, hint: b.town }))} />
            </Field>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 border-t border-base-300 pt-4 sm:grid-cols-3">
          <Field required label="DMT licence number" id="ins-licenceNo" error={errors.licenceNo}>
            <input {...aria("licenceNo")} className="input field-border h-12 font-mono uppercase" placeholder="DI-WP-1182" maxLength={30} value={f.licenceNo} onChange={(e) => set("licenceNo", e.target.value)} />
          </Field>
          <Field required label="Licence expires" id="ins-licenceExpiry" error={errors.licenceExpiry}>
            <input {...aria("licenceExpiry")} type="date" className="input field-border h-12" value={f.licenceExpiry} onChange={(e) => set("licenceExpiry", e.target.value)} />
          </Field>
          <Field required label="Years teaching" id="ins-years" error={errors.years}>
            <input {...aria("years")} type="number" inputMode="numeric" min={0} max={60} className="input field-border h-12 tnum" value={Number.isNaN(f.years) ? "" : f.years} onChange={(e) => set("years", e.target.valueAsNumber)} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium">
            Teaches
            <Required />
          </legend>
          <div className="flex flex-wrap gap-2">
            {CLASSES.map((c) => (
              <button key={c} type="button" aria-pressed={f.classes.includes(c)} onClick={() => set("classes", toggle(f.classes, c))} className={chip(f.classes.includes(c))}>
                {CLASS_LABEL[c]} ({c})
              </button>
            ))}
          </div>
          {errors.classes && <p className="mt-1.5 text-sm text-error">{errors.classes}</p>}
        </fieldset>
        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium">
            Languages
            <Required />
          </legend>
          <div className="flex flex-wrap gap-2">
            {LOCALES.map((l) => (
              <button key={l} type="button" aria-pressed={f.languages.includes(l)} onClick={() => set("languages", toggle(f.languages, l))} className={chip(f.languages.includes(l))}>
                {LOCALE_LABEL[l]}
              </button>
            ))}
          </div>
          {errors.languages && <p className="mt-1.5 text-sm text-error">{errors.languages}</p>}
        </fieldset>
      </div>
    </Dialog>
  );
}
