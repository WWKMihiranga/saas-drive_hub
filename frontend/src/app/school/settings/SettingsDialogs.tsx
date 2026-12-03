"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Required, describedBy } from "@/components/ui/Field";
import { Photo } from "@/components/ui/Photo";
import { toast } from "@/components/ui/Toast";
import { attemptForm } from "@/lib/data/attempt";
import { addStaff, saveBranch, saveProfile, updateStaff } from "@/lib/data/owner";
import { PHOTOS, type PhotoKey } from "@/lib/media";
import { LOCALE_LABEL } from "@/lib/i18n";
import { cn } from "@/lib/format";
import type { Branch, BranchInput, Locale, School, StaffMember } from "@/lib/types";

const LOCALES = Object.keys(LOCALE_LABEL) as Locale[];

/** Footer shared by the settings forms: Cancel + a primary button with a spinner. */
function Footer({ onClose, onSave, busy, label }: { onClose: () => void; onSave: () => void; busy: boolean; label: string }) {
  return (
    <div className="flex justify-end gap-2">
      <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
        Cancel
      </button>
      <button className="btn btn-primary h-11 rounded-xl px-6" onClick={onSave} disabled={busy}>
        {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
        {label}
      </button>
    </div>
  );
}

const aria = (id: string, error?: string) => ({ id, "aria-invalid": !!error || undefined, "aria-describedby": describedBy(id, error) });

/* ------------------------------------------------------------------ */

/** "Edit public profile": what learners see on the school's page. Name and DMT number are fixed (ask DriveHub). */
export function ProfileDialog({ open, onClose, school }: { open: boolean; onClose: () => void; school: School }) {
  const [f, setF] = useState({ tagline: school.tagline, about: school.about ?? "", phone: school.phone, languages: school.languages, yearsActive: school.yearsActive, photos: school.photos });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => (setF((x) => ({ ...x, [k]: v })), setErrors((e) => ({ ...e, [k]: undefined })));

  const submit = async () => {
    const e: Record<string, string> = {};
    if (f.tagline.trim().length > 200) e.tagline = "Keep the tagline under 200 characters.";
    if (f.about.trim().length > 2000) e.about = "Keep the description under 2,000 characters.";
    if (!f.phone.trim()) e.phone = "Enter the school's phone number.";
    if (!f.languages.length) e.languages = "Choose at least one teaching language.";
    if (!Number.isInteger(f.yearsActive) || f.yearsActive < 0 || f.yearsActive > 100) e.yearsActive = "Enter 0 to 100 years.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const ok = await attemptForm(
      () => saveProfile({ tagline: f.tagline.trim(), about: f.about.trim(), phone: f.phone.trim(), languages: f.languages, yearsActive: f.yearsActive, photos: f.photos }),
      (field, message) => setErrors((x) => ({ ...x, [field]: message })),
      "Couldn't save the profile",
    );
    setBusy(false);
    if (!ok) return;
    onClose();
    toast("Profile saved", "Learners see the changes on your page within a minute.");
  };

  const togglePhoto = (k: string) => set("photos", f.photos.includes(k) ? f.photos.filter((x) => x !== k) : f.photos.length >= 8 ? f.photos : [...f.photos, k]);

  return (
    <Dialog open={open} onClose={onClose} size="lg" title="Edit public profile" description="Shown on your page in the DriveHub marketplace." footer={<Footer onClose={onClose} onSave={submit} busy={busy} label="Save profile" />}>
      <div className="space-y-4">
        <Field label="Tagline" id="p-tagline" error={errors.tagline} hint="One line under your name.">
          <input {...aria("p-tagline", errors.tagline)} data-autofocus className="input field-border h-12" maxLength={200} value={f.tagline} onChange={(e) => set("tagline", e.target.value)} />
        </Field>
        <Field label="About the school" id="p-about" error={errors.about}>
          <textarea {...aria("p-about", errors.about)} className="textarea field-border min-h-28 w-full" maxLength={2000} value={f.about} onChange={(e) => set("about", e.target.value)} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field required label="Phone" id="p-phone" error={errors.phone}>
            <input {...aria("p-phone", errors.phone)} type="tel" inputMode="tel" className="input field-border h-12" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field required label="Years in business" id="p-yearsActive" error={errors.yearsActive}>
            <input {...aria("p-yearsActive", errors.yearsActive)} type="number" inputMode="numeric" min={0} max={100} className="input field-border h-12 tnum" value={Number.isNaN(f.yearsActive) ? "" : f.yearsActive} onChange={(e) => set("yearsActive", e.target.valueAsNumber)} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium">
            Teaching languages
            <Required />
          </legend>
          <div className="flex flex-wrap gap-2">
            {LOCALES.map((l) => {
              const on = f.languages.includes(l);
              return (
                <button key={l} type="button" aria-pressed={on} onClick={() => set("languages", on ? f.languages.filter((x) => x !== l) : [...f.languages, l])} className={cn("h-10 rounded-full border px-4 text-sm", on ? "border-transparent bg-primary font-semibold text-[#161a2b]" : "border-base-300")}>
                  {LOCALE_LABEL[l]}
                </button>
              );
            })}
          </div>
          {errors.languages && <p className="mt-1.5 text-sm text-error">{errors.languages}</p>}
        </fieldset>
        <fieldset>
          <legend className="mb-1.5 flex w-full justify-between text-sm font-medium">
            Photos <span className="font-normal text-muted tnum">{f.photos.length} of 8</span>
          </legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {(Object.keys(PHOTOS) as PhotoKey[]).map((k) => {
              const on = f.photos.includes(k);
              return (
                <button key={k} type="button" aria-pressed={on} aria-label={PHOTOS[k].alt} onClick={() => togglePhoto(k)} className={cn("relative aspect-[4/3] overflow-hidden rounded-xl ring-offset-2 ring-offset-base-100", on && "ring-2 ring-primary")}>
                  <Photo name={k} className="h-full w-full" rounded={false} sizes="160px" />
                  {on && (
                    <span className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-primary text-[#161a2b]">
                      <Check className="size-4" aria-hidden />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-muted">The first photo you pick leads your gallery.</p>
        </fieldset>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

const LOCATION = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

/** "Add branch" / "Edit": address, hours and the map pin (pasted from Google Maps). */
export function BranchDialog({ open, onClose, branch }: { open: boolean; onClose: () => void; branch?: Branch }) {
  const [f, setF] = useState<BranchInput>(() => (branch ? { name: branch.name, address: branch.address, town: branch.town, hours: branch.hours, location: `${branch.lat}, ${branch.lon}` } : { name: "", address: "", town: "", hours: "Mon–Sat 6.30 am – 7 pm", location: "" }));
  const [errors, setErrors] = useState<Partial<Record<keyof BranchInput, string>>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof BranchInput, v: string) => (setF((x) => ({ ...x, [k]: v })), setErrors((e) => ({ ...e, [k]: undefined })));

  const submit = async () => {
    const e: Partial<Record<keyof BranchInput, string>> = {};
    if (!f.name.trim()) e.name = "Enter the branch name.";
    if (!f.address.trim()) e.address = "Enter the address.";
    if (!f.town.trim()) e.town = "Enter the town.";
    const m = LOCATION.exec(f.location);
    if (!m || +m[1] < 5.7 || +m[1] > 10 || +m[2] < 79.4 || +m[2] > 82) e.location = "Paste the map location from Google Maps, for example 6.8720, 79.8890.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const ok = await attemptForm(() => saveBranch(f, branch?.id), (field, message) => setErrors((x) => ({ ...x, [field]: message })), "Couldn't save the branch");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast(branch ? "Branch updated" : "Branch added", branch ? undefined : "Add its instructors and vehicles next.");
  };

  return (
    <Dialog open={open} onClose={onClose} title={branch ? `Edit ${branch.name}` : "Add a branch"} footer={<Footer onClose={onClose} onSave={submit} busy={busy} label={branch ? "Save changes" : "Add branch"} />}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field required label="Branch name" id="b-name" error={errors.name}>
            <input {...aria("b-name", errors.name)} data-autofocus className="input field-border h-12" placeholder="Maharagama" maxLength={120} value={f.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field required label="Town" id="b-town" error={errors.town}>
            <input {...aria("b-town", errors.town)} className="input field-border h-12" maxLength={80} value={f.town} onChange={(e) => set("town", e.target.value)} />
          </Field>
        </div>
        <Field required label="Address" id="b-address" error={errors.address}>
          <input {...aria("b-address", errors.address)} className="input field-border h-12" maxLength={200} value={f.address} onChange={(e) => set("address", e.target.value)} />
        </Field>
        <Field label="Opening hours" id="b-hours">
          <input id="b-hours" className="input field-border h-12" maxLength={120} value={f.hours} onChange={(e) => set("hours", e.target.value)} />
        </Field>
        <Field required label="Map location" id="b-location" error={errors.location} hint="In Google Maps, right-click the branch and click the numbers at the top to copy them.">
          <input {...aria("b-location", errors.location)} inputMode="decimal" className="input field-border h-12 tnum" placeholder="6.8720, 79.8890" value={f.location} onChange={(e) => set("location", e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

export const STAFF_ROLE_LABEL: Record<StaffMember["role"], string> = { owner: "Owner", front_desk: "Front desk", accountant: "Accountant", instructor: "Instructor" };
const OFFICE_ROLES: [StaffMember["role"], string][] = [
  ["front_desk", "Bookings, enrolments, payments"],
  ["accountant", "Payments and refunds"],
  ["owner", "Everything, including settings"],
];

/** "Add staff" / "Edit": office people. They sign in with their mobile number and the usual SMS code. */
export function StaffDialog({ open, onClose, member }: { open: boolean; onClose: () => void; member?: StaffMember }) {
  const [f, setF] = useState({ name: member?.name ?? "", phone: member?.phone ?? "", role: (member?.role ?? "front_desk") as StaffMember["role"] });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = "Enter their name.";
    if (!member && !/^(\+94|0)?7\d{8}$/.test(f.phone.replace(/[\s-]/g, ""))) e.phone = "Enter their mobile number, for example 077 123 4567.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const ok = await attemptForm(
      () => (member ? updateStaff(member.id, { name: f.name.trim(), role: f.role }) : addStaff({ name: f.name.trim(), phone: f.phone.trim(), role: f.role })),
      (field, message) => setErrors((x) => ({ ...x, [field]: message })),
      "Couldn't save",
    );
    setBusy(false);
    if (!ok) return;
    onClose();
    toast(member ? "Staff member updated" : "Staff member added", member ? "A role change applies at their next sign-in." : `${f.name.trim().split(" ")[0]} can sign in now with ${f.phone.trim()} and the SMS code.`);
  };

  return (
    <Dialog open={open} onClose={onClose} title={member ? `Edit ${member.name}` : "Add a staff member"} description={member ? undefined : "They sign in to the school office with their mobile number."} footer={<Footer onClose={onClose} onSave={submit} busy={busy} label={member ? "Save changes" : "Add"} />}>
      <div className="space-y-4">
        <Field required label="Name" id="s-name" error={errors.name}>
          <input {...aria("s-name", errors.name)} data-autofocus className="input field-border h-12" maxLength={120} value={f.name} onChange={(e) => (setF((x) => ({ ...x, name: e.target.value })), setErrors((x) => ({ ...x, name: undefined })))} />
        </Field>
        <Field required={!member} label="Mobile number" id="s-phone" error={errors.phone} hint={member ? "To change the number, remove them and add them again." : undefined}>
          <input {...aria("s-phone", errors.phone)} type="tel" inputMode="tel" autoComplete="off" className="input field-border h-12" placeholder="077 123 4567" disabled={!!member} value={f.phone} onChange={(e) => (setF((x) => ({ ...x, phone: e.target.value })), setErrors((x) => ({ ...x, phone: undefined })))} />
        </Field>
        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium">Role</legend>
          <div className="space-y-2" role="radiogroup" aria-label="Role">
            {OFFICE_ROLES.map(([r, sub]) => (
              <button key={r} type="button" role="radio" aria-checked={f.role === r} onClick={() => setF((x) => ({ ...x, role: r }))} className={cn("flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left", f.role === r ? "border-primary bg-primary/10" : "border-base-300")}>
                <span>
                  <span className="block text-sm font-semibold">{STAFF_ROLE_LABEL[r]}</span>
                  <span className="text-xs text-muted">{sub}</span>
                </span>
                {f.role === r && <Check className="size-4 shrink-0" aria-hidden />}
              </button>
            ))}
          </div>
          {errors.role && <p className="mt-1.5 text-sm text-error">{errors.role}</p>}
        </fieldset>
      </div>
    </Dialog>
  );
}
