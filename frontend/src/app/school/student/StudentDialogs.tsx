"use client";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, describedBy } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { attempt, attemptForm } from "@/lib/data/attempt";
import { cancelEnrolment, changeInstructor, changePackage, refundPayment, updateStudent, type StudentDetails } from "@/lib/data/owner";
import { useSchoolView } from "@/lib/hooks";
import { LOCALE_LABEL } from "@/lib/i18n";
import { CLASS_LABEL, rs } from "@/lib/format";
import type { Enrolment, Locale, Payment, Student } from "@/lib/types";

const aria = (id: string, error?: string) => ({ id, "aria-invalid": !!error || undefined, "aria-describedby": describedBy(id, error) });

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

/* ------------------------------------------------------------------ */

/** "Edit details": fix a typo in the name, NIC, date of birth or phone; add or change the guardian. */
export function EditStudentDialog({ open, onClose, student }: { open: boolean; onClose: () => void; student: Student }) {
  const [f, setF] = useState({
    name: student.name,
    nic: "",
    dob: student.dob ?? "",
    phone: student.phone,
    language: student.language,
    town: student.town ?? "",
    guardianName: student.guardian?.name ?? "",
    guardianPhone: student.guardian?.phone ?? "",
    guardianRelation: student.guardian?.relation ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => (setF((x) => ({ ...x, [k]: v })), setErrors((e) => ({ ...e, [k]: undefined })));

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = "Enter the full name as on the NIC.";
    if (f.nic.trim() && !/^(\d{9}[vVxX]|\d{12})$/.test(f.nic.trim())) e.nic = "Enter the NIC: 12 digits, or 9 digits and V.";
    if (!/^(\+94|0)?7\d{8}$/.test(f.phone.replace(/[\s-]/g, ""))) e.phone = "Enter a mobile number, for example 077 123 4567.";
    const hasGuardian = f.guardianName.trim() || f.guardianPhone.trim();
    if (hasGuardian && !f.guardianName.trim()) e.guardianName = "Enter the guardian's name.";
    if (hasGuardian && !/^(\+94|0)?7\d{8}$/.test(f.guardianPhone.replace(/[\s-]/g, ""))) e.guardianPhone = "Enter the guardian's mobile number.";
    setErrors(e);
    if (Object.keys(e).length) return;
    const details: StudentDetails = {
      name: f.name.trim(),
      dob: f.dob || undefined,
      language: f.language,
      town: f.town.trim(),
      ...(f.nic.trim() ? { nic: f.nic.trim() } : {}),
      ...(f.phone.replace(/\s/g, "") !== student.phone.replace(/\s/g, "") ? { phone: f.phone.trim() } : {}),
      ...(hasGuardian ? { guardianName: f.guardianName.trim(), guardianPhone: f.guardianPhone.trim(), guardianRelation: f.guardianRelation.trim() || "Guardian" } : student.guardian ? { removeGuardian: true } : {}),
    };
    setBusy(true);
    const ok = await attemptForm(() => updateStudent(student.id, details), (field, message) => setErrors((x) => ({ ...x, [field]: message })), "Couldn't save the details");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast("Details saved", hasGuardian ? "The guardian can sign in with their mobile to follow progress." : undefined);
  };

  return (
    <Dialog open={open} onClose={onClose} size="lg" title="Edit student details" description="Shared by the student with your school." footer={<Footer onClose={onClose} onSave={submit} busy={busy} label="Save details" />}>
      <div className="space-y-4">
        <Field label="Full name" id="st-name" error={errors.name}>
          <input {...aria("st-name", errors.name)} data-autofocus className="input field-border h-12" maxLength={120} value={f.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="NIC" id="st-nic" error={errors.nic} hint={`Now ${student.nic || "not given"}. Leave blank to keep it.`}>
            <input {...aria("st-nic", errors.nic)} className="input field-border h-12" placeholder="200112345678" value={f.nic} onChange={(e) => set("nic", e.target.value)} />
          </Field>
          <Field label="Date of birth" id="st-dob">
            <input id="st-dob" type="date" className="input field-border h-12" value={f.dob} onChange={(e) => set("dob", e.target.value)} />
          </Field>
          <Field label="Mobile number" id="st-phone" error={errors.phone} hint="Once the student signs in with it, only they can change it.">
            <input {...aria("st-phone", errors.phone)} type="tel" inputMode="tel" className="input field-border h-12" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label="SMS language" id="st-language">
            <select id="st-language" className="select field-border h-12" value={f.language} onChange={(e) => set("language", e.target.value as Locale)}>
              {(Object.keys(LOCALE_LABEL) as Locale[]).map((l) => (
                <option key={l} value={l}>
                  {LOCALE_LABEL[l]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Home town" id="st-town" className="sm:col-span-2">
            <input id="st-town" className="input field-border h-12" maxLength={80} value={f.town} onChange={(e) => set("town", e.target.value)} />
          </Field>
        </div>
        <fieldset className="grid grid-cols-1 gap-4 border-t border-base-300 pt-4 sm:grid-cols-3">
          <legend className="sr-only">Guardian</legend>
          <Field label="Guardian (optional)" id="st-guardianName" error={errors.guardianName}>
            <input {...aria("st-guardianName", errors.guardianName)} className="input field-border h-12" placeholder="Name" value={f.guardianName} onChange={(e) => set("guardianName", e.target.value)} />
          </Field>
          <Field label="Guardian's mobile" id="st-guardianPhone" error={errors.guardianPhone}>
            <input {...aria("st-guardianPhone", errors.guardianPhone)} type="tel" inputMode="tel" className="input field-border h-12" value={f.guardianPhone} onChange={(e) => set("guardianPhone", e.target.value)} />
          </Field>
          <Field label="Relation" id="st-guardianRelation">
            <input id="st-guardianRelation" className="input field-border h-12" placeholder="Mother" maxLength={30} value={f.guardianRelation} onChange={(e) => set("guardianRelation", e.target.value)} />
          </Field>
        </fieldset>
        <p className="text-xs text-muted">A guardian can sign in with their mobile and follow lessons, progress and payments (read-only). Clear both guardian fields to remove them.</p>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

/** "Change instructor": who new lessons are booked with. Lessons already booked keep theirs. */
export function ChangeInstructorDialog({ open, onClose, enrolment }: { open: boolean; onClose: () => void; enrolment: Enrolment }) {
  const { data, instructors } = useSchoolView();
  const pkg = data.packages.find((p) => p.id === enrolment.packageId);
  const options = instructors.filter((i) => !pkg || i.classes.includes(pkg.cls));
  const [id, setId] = useState(enrolment.instructorId);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const ok = await attempt(() => changeInstructor(enrolment.id, id), "Couldn't change the instructor");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast("Instructor changed", "New lessons are booked with them. Move any booked lessons on the calendar.");
  };
  return (
    <Dialog open={open} onClose={onClose} size="sm" title="Change instructor" description={pkg ? `Instructors who teach ${CLASS_LABEL[pkg.cls].toLowerCase()} lessons.` : undefined} footer={<Footer onClose={onClose} onSave={submit} busy={busy} label="Change" />}>
      <Field label="Instructor" id="ci-instructor">
        <select id="ci-instructor" className="select field-border h-12" value={id} onChange={(e) => setId(e.target.value)}>
          {options.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </Field>
    </Dialog>
  );
}

/** "Change package": the new package's price becomes the total; what was paid stays paid. */
export function ChangePackageDialog({ open, onClose, enrolment }: { open: boolean; onClose: () => void; enrolment: Enrolment }) {
  const { packages } = useSchoolView();
  const [id, setId] = useState(enrolment.packageId);
  const [busy, setBusy] = useState(false);
  const next = packages.find((p) => p.id === id);
  const owed = next ? next.price - enrolment.paid : 0;
  const submit = async () => {
    setBusy(true);
    const ok = await attempt(() => changePackage(enrolment.id, id), "Couldn't change the package");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast("Package changed", `New balance ${rs(Math.max(owed, 0))}, due in 30 days.`);
  };
  return (
    <Dialog open={open} onClose={onClose} size="sm" title="Change package" footer={<Footer onClose={onClose} onSave={submit} busy={busy || id === enrolment.packageId} label="Change" />}>
      <div className="space-y-3">
        <Field label="Package" id="cp-package">
          <select id="cp-package" className="select field-border h-12" value={id} onChange={(e) => setId(e.target.value)}>
            {packages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {rs(p.price)}
              </option>
            ))}
          </select>
        </Field>
        {next && id !== enrolment.packageId && (
          <p className={owed < 0 ? "rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm text-base-content" : "rounded-xl bg-base-200 p-3 text-sm"}>
            {owed < 0 ? `They've already paid ${rs(enrolment.paid)}, more than this package costs. Refund the difference first.` : `Paid so far ${rs(enrolment.paid)}. New balance ${rs(owed)}, due in 30 days. ${next.lessons} lessons.`}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** "Cancel enrolment": nothing more is owed and upcoming lessons and appointments are cancelled. */
export function CancelEnrolmentDialog({ open, onClose, enrolment, studentName }: { open: boolean; onClose: () => void; enrolment: Enrolment; studentName: string }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title={`Cancel ${studentName}'s enrolment?`}
      description="Nothing more is owed and their upcoming lessons are cancelled. Money already paid stays recorded; refund it from Payments if you give it back."
      confirmLabel="Cancel enrolment"
      keepLabel="Keep"
      onConfirm={async () => {
        if (!reason.trim()) {
          setError("Say why, for example “Moved abroad”.");
          return false;
        }
        const ok = await attempt(() => cancelEnrolment(enrolment.id, reason.trim()), "Couldn't cancel");
        if (ok) toast("Enrolment cancelled", `${studentName} owes nothing more.`, "info");
        return ok;
      }}
    >
      <Field label="Reason" id="ce-reason" error={error}>
        <input {...aria("ce-reason", error)} className="input field-border h-12" maxLength={200} value={reason} onChange={(e) => (setReason(e.target.value), setError(""))} />
      </Field>
    </ConfirmDialog>
  );
}

/** "Refund": money given back, or a desk payment recorded by mistake. Owner or accountant. */
export function RefundDialog({ open, onClose, payment, enrolmentCancelled }: { open: boolean; onClose: () => void; payment: Payment | null; enrolmentCancelled: boolean }) {
  const [reason, setReason] = useState("");
  const [reopen, setReopen] = useState(!enrolmentCancelled);
  const [error, setError] = useState("");
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title={`Refund ${payment ? rs(payment.amount) : ""}?`}
      description={payment ? `Receipt ${payment.ref}. PayHere card payments are refunded in the PayHere portal; this records it.` : undefined}
      confirmLabel="Refund"
      onConfirm={async () => {
        if (!payment) return;
        if (!reason.trim()) {
          setError("Say why, for example “Recorded twice”.");
          return false;
        }
        const ok = await attempt(() => refundPayment(payment.id, reason.trim(), reopen), "Couldn't refund");
        if (ok) toast("Payment refunded", reopen ? "The amount is owed again, due in 30 days." : "Nothing more is owed for it.", "info");
        return ok;
      }}
    >
      <div className="space-y-4">
        <Field label="Reason" id="rf-reason" error={error}>
          <input {...aria("rf-reason", error)} className="input field-border h-12" maxLength={200} value={reason} onChange={(e) => (setReason(e.target.value), setError(""))} />
        </Field>
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>
            <span className="block font-medium">The student still owes it</span>
            <span className="text-muted">Off when you refund because they left</span>
          </span>
          <input type="checkbox" className="switch switch-primary shrink-0" checked={reopen} onChange={(e) => setReopen(e.target.checked)} />
        </label>
      </div>
    </ConfirmDialog>
  );
}
