"use client";
import { useState } from "react";
import { BriefcaseBusiness, Check, GraduationCap, TriangleAlert } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, describedBy } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { toast } from "@/components/ui/Toast";
import { attemptForm } from "@/lib/data/attempt";
import { EPF_EMPLOYEE_PERCENT, EPF_EMPLOYER_PERCENT, ETF_PERCENT, MINIMUM_MONTHLY_WAGE, PAY_TYPE_LABEL, payFor } from "@/lib/expenses";
import { useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { cn, rs } from "@/lib/format";
import type { Payee, PayeeInput, PayType } from "@/lib/types";

type Errors = Partial<Record<keyof PayeeInput, string>>;

const PAY_TYPE_HINT: Record<PayType, string> = {
  basic_lessons: "A basic salary plus a rate for every lesson taught",
  lessons: "Freelance: paid only for lessons taught, no EPF or ETF",
  monthly: "The same salary every month",
};

/** Salaries tab: someone's pay terms. Instructors can be paid by the lesson; others get a monthly salary. */
export function PayeeDialog({ open, onClose, payee }: { open: boolean; onClose: () => void; payee?: Payee }) {
  const { instructors } = useSchoolView();
  const payees = useDemo((s) => s.data.payees) ?? [];
  const save = useDemo((s) => s.savePayee);
  const free = instructors.filter((i) => !payees.some((p) => p.instructorId === i.id));
  const [kind, setKind] = useState<"instructor" | "staff">(payee ? (payee.instructorId ? "instructor" : "staff") : free.length ? "instructor" : "staff");
  const [form, setForm] = useState<PayeeInput>(() =>
    payee ? { ...payee } : { instructorId: undefined, name: "", role: "", payType: "basic_lessons", basic: 25000, lessonRate: 500, epf: true, active: true },
  );
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof PayeeInput>(k: K, v: PayeeInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const instructor = kind === "instructor";
  const type: PayType = instructor ? form.payType : "monthly";
  const example = payFor({ ...form, payType: type }, 40, 0);

  const check = (): Errors => {
    if (instructor && !payee && !form.instructorId) return { instructorId: "Choose the instructor." };
    if (!instructor && !form.name.trim()) return { name: "Enter the person's name." };
    if (!instructor && !form.role.trim()) return { role: "Enter their job, e.g. Front desk." };
    if (type !== "lessons" && !(form.basic > 0)) return { basic: type === "monthly" ? "Enter the monthly salary." : "Enter the basic salary." };
    if (type !== "monthly" && !(form.lessonRate > 0)) return { lessonRate: "Enter the pay for each lesson." };
    return {};
  };

  const submit = async () => {
    const found = check();
    setErrors(found);
    if (Object.keys(found).length) return;
    const name = instructor ? (instructors.find((i) => i.id === (form.instructorId ?? payee?.instructorId))?.name ?? form.name) : form.name;
    const input: PayeeInput = { ...form, payType: type, name, role: instructor ? form.role.trim() || "Instructor" : form.role, instructorId: instructor ? form.instructorId : undefined, epf: type === "lessons" ? false : form.epf };
    setBusy(true);
    const ok = await attemptForm(() => save(input, payee?.id), (field, message) => setErrors((e) => ({ ...e, [field]: message })), "Couldn't save the pay terms");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast(payee ? "Pay terms updated" : "Added to the payroll", `${name}, ${PAY_TYPE_LABEL[type]}. Applies to months not yet recorded.`);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      title={payee ? `Pay terms for ${payee.name}` : "Add to the payroll"}
      description="Used for each month's salary sheet. Months already recorded as paid don't change."
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={submit} disabled={busy}>
            {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <Check className="size-4" aria-hidden />}
            {payee ? "Save changes" : "Add"}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {!payee && (
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Who">
            {(
              [
                ["instructor", "An instructor", GraduationCap],
                ["staff", "Office or other staff", BriefcaseBusiness],
              ] as const
            ).map(([k, label, Icon]) => {
              const on = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on}
                  onClick={() => (setKind(k), setErrors({}))}
                  className={cn("flex min-h-14 items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors", on ? "border-[#161a2b] bg-base-200 dark:border-primary" : "border-base-300 hover:bg-base-200/60")}
                >
                  <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors", on ? "bg-[#161a2b] text-primary dark:bg-primary dark:text-[#0e111b]" : "bg-base-200 text-base-content")}>
                    <Icon className="size-[1.1rem]" aria-hidden />
                  </span>
                  <span className="text-sm font-semibold leading-tight">{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {instructor ? (
          !payee && (
            <Field required label="Instructor" id="payee-instructor" error={errors.instructorId} hint={free.length ? "Their lessons are counted from the calendar." : "Every instructor already has pay terms."}>
              <Select
                id="payee-instructor"
                label="Instructor"
                placeholder="Choose the instructor"
                icon={<GraduationCap className="size-4" />}
                value={form.instructorId ?? ""}
                onChange={(v) => set("instructorId", v || undefined)}
                invalid={!!errors.instructorId}
                describedBy={describedBy("payee-instructor", errors.instructorId)}
                disabled={!free.length}
                options={free.map((i) => ({ value: i.id, label: i.name }))}
              />
            </Field>
          )
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field required label="Name" id="payee-name" error={errors.name}>
              <input id="payee-name" className="input field-border h-12" maxLength={80} value={form.name} aria-invalid={!!errors.name || undefined} aria-describedby={describedBy("payee-name", errors.name)} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <Field required label="Job" id="payee-role" error={errors.role}>
              <input id="payee-role" className="input field-border h-12" maxLength={40} placeholder="e.g. Front desk, Cleaner" value={form.role} aria-invalid={!!errors.role || undefined} aria-describedby={describedBy("payee-role", errors.role)} onChange={(e) => set("role", e.target.value)} />
            </Field>
          </div>
        )}

        {instructor && (
          <fieldset className="min-w-0">
            <legend className="text-sm font-medium">How they are paid</legend>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(Object.keys(PAY_TYPE_LABEL) as PayType[]).map((t) => {
                const on = form.payType === t;
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("payType", t)}
                    className={cn("rounded-xl border p-3 text-left transition-colors", on ? "border-[#161a2b] bg-base-200 dark:border-primary" : "border-base-300 hover:bg-base-200/60")}
                  >
                    <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                      {PAY_TYPE_LABEL[t]}
                      <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border", on ? "border-transparent bg-[#161a2b] text-primary dark:bg-primary dark:text-[#0e111b]" : "border-base-300")} aria-hidden>
                        {on && <Check className="size-3" />}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-muted">{PAY_TYPE_HINT[t]}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {type !== "lessons" && (
            <Field required label={type === "monthly" ? "Monthly salary (LKR)" : "Basic salary (LKR)"} id="payee-basic" error={errors.basic}>
              <input
                id="payee-basic"
                type="number"
                inputMode="numeric"
                min={0}
                step={500}
                className="input field-border h-12 tnum"
                value={form.basic || ""}
                aria-invalid={!!errors.basic || undefined}
                aria-describedby={describedBy("payee-basic", errors.basic)}
                onChange={(e) => set("basic", e.target.valueAsNumber || 0)}
              />
            </Field>
          )}
          {type !== "monthly" && (
            <Field required label="Pay per lesson (LKR)" id="payee-rate" error={errors.lessonRate} hint="No-shows are paid too: the instructor turned up.">
              <input
                id="payee-rate"
                type="number"
                inputMode="numeric"
                min={0}
                step={50}
                className="input field-border h-12 tnum"
                value={form.lessonRate || ""}
                aria-invalid={!!errors.lessonRate || undefined}
                aria-describedby={describedBy("payee-rate", errors.lessonRate)}
                onChange={(e) => set("lessonRate", e.target.valueAsNumber || 0)}
              />
            </Field>
          )}
        </div>

        {type !== "lessons" && form.basic > 0 && form.basic < MINIMUM_MONTHLY_WAGE && (
          <p className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-base-content">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Below the national minimum wage of {rs(MINIMUM_MONTHLY_WAGE)} a month for full-time work{type === "basic_lessons" ? ", unless lesson pay brings the month above it" : ""}.
            </span>
          </p>
        )}

        <div className="space-y-4 border-t border-base-300 pt-4">
          {type !== "lessons" ? (
            <label className="flex items-center justify-between gap-4">
              <span className="text-sm">
                <span className="block font-medium">EPF and ETF</span>
                <span className="text-muted">
                  {EPF_EMPLOYEE_PERCENT}% deducted from pay; the school adds {EPF_EMPLOYER_PERCENT}% EPF and {ETF_PERCENT}% ETF.
                </span>
              </span>
              <input type="checkbox" className="switch switch-primary shrink-0" checked={form.epf} onChange={(e) => set("epf", e.target.checked)} />
            </label>
          ) : (
            <p className="text-sm text-muted">Freelance instructors aren&apos;t employees, so there&apos;s no EPF or ETF.</p>
          )}
          {payee && (
            <label className="flex items-center justify-between gap-4">
              <span className="text-sm">
                <span className="block font-medium">On the payroll</span>
                <span className="text-muted">Turn off when they leave. Past months stay on record.</span>
              </span>
              <input type="checkbox" className="switch switch-primary shrink-0" checked={form.active} onChange={(e) => set("active", e.target.checked)} />
            </label>
          )}
        </div>

        <p className="rounded-xl bg-base-200 px-4 py-3 text-sm">
          {type === "monthly" ? "Each month" : "A month with 40 lessons"}: gross <span className="font-semibold tnum">{rs(example.gross)}</span>, take-home <span className="font-semibold tnum">{rs(example.net)}</span>, cost to the school{" "}
          <span className="font-semibold tnum">{rs(example.cost)}</span>.
        </p>
      </div>
    </Dialog>
  );
}
