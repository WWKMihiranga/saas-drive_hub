"use client";
import { useState } from "react";
import { BookOpenText, Car, Check, Landmark } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Required, describedBy } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { toast } from "@/components/ui/Toast";
import { CATEGORY_ICON, EXPENSE_METHOD_ICON } from "@/components/domain/ExpenseBits";
import { attemptForm } from "@/lib/data/attempt";
import { CATEGORIES, CATEGORY_HINT, CATEGORY_LABEL, EXPENSE_METHOD_LABEL, checkExpense, cleanExpense, isVehicleCost } from "@/lib/expenses";
import { useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { isoDay } from "@/lib/dates";
import { MAX_FEE, accountName, feeOk, lastFee } from "@/lib/cashbook";
import { cn, rs } from "@/lib/format";
import type { Expense, ExpenseCategory, ExpenseInput, ExpenseMethod } from "@/lib/types";

type Errors = Partial<Record<keyof ExpenseInput, string>>;

/**
 * Add or edit an expense: pick the category, then only the fields it needs (vehicle for fuel and
 * maintenance, a required reason for maintenance, litres and odometer for fuel). `fuelOnly`: front
 * desk, who log fuel but don't see the school's other costs.
 */
export function ExpenseDialog({
  open,
  onClose,
  expense,
  preset,
  fuelOnly = false,
}: {
  open: boolean;
  onClose: () => void;
  expense?: Expense;
  /** New expense starting values, e.g. { category: "fuel", vehicleId }. */
  preset?: Partial<ExpenseInput>;
  fuelOnly?: boolean;
}) {
  const { vehicles } = useSchoolView();
  const save = useDemo((s) => s.saveExpense);
  const today = isoDay(new Date());
  const [form, setForm] = useState<ExpenseInput>(() =>
    expense ? cleanExpense(expense) : { category: fuelOnly ? "fuel" : (preset?.category ?? ("" as ExpenseCategory)), amount: 0, date: today, method: "cash", ...preset },
  );
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const fleet = vehicles.filter((v) => v.status !== "retired" || v.id === form.vehicleId);
  // "Paid from": the main cash book or one of the school's bank accounts (owner and accountant only).
  const accounts = useDemo((s) => s.data.accounts);
  const banks = (accounts ?? []).filter((a) => a.kind === "bank" && (a.active || a.id === form.accountId));
  const fromBank = banks.find((a) => a.id === form.accountId);
  // The inter-bank fee: this expense's own when editing, else the school's last one (Rs 25 at first).
  const expenses = useDemo((s) => s.data.expenses);
  const [fee, setFee] = useState(() => (expense && expenses?.find((x) => x.parentExpenseId === expense.id)?.amount) || lastFee(expenses));
  const feeOn = !!fromBank && form.method === "bank" && form.category !== "bank_charges" && !!form.interbank;

  const set = <K extends keyof ExpenseInput>(k: K, v: ExpenseInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const num = (v: string) => (v === "" ? undefined : Number(v));

  const submit = async () => {
    const problem = checkExpense(form, today);
    if (problem) return setErrors({ [problem.field]: problem.message });
    if (feeOn && !feeOk(fee)) return setErrors({ fee: `Enter the fee: more than Rs 0, up to ${rs(MAX_FEE)}.` });
    setBusy(true);
    const ok = await attemptForm(() => save({ ...form, fee: feeOn ? fee : undefined }, expense?.id), (field, message) => setErrors((e) => ({ ...e, [field]: message })), "Couldn't save the expense");
    setBusy(false);
    if (!ok) return;
    onClose();
    const reg = vehicles.find((v) => v.id === form.vehicleId)?.reg;
    toast(expense ? "Expense updated" : `${CATEGORY_LABEL[form.category]} recorded`, `${rs(form.amount)}${reg ? `, ${reg}` : ""}`);
  };

  const c = form.category;
  const vehicle = c && isVehicleCost(c);
  // Opened from a vehicle ("Log fuel", "Log repair"): the category is already known.
  const focused = !expense && (fuelOnly || !!preset?.category);
  const title = expense ? "Edit expense" : focused ? (c === "fuel" ? "Log fuel" : `Log ${CATEGORY_LABEL[c].toLowerCase()}`) : "Add expense";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      title={title}
      description={focused && c === "fuel" ? "Fill-ups are tracked by vehicle number." : focused && c === "maintenance" ? "Repairs and services, with the reason, make up the vehicle's history." : "What the school paid, when and how."}
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={submit} disabled={busy || !c}>
            {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <Check className="size-4" aria-hidden />}
            {expense ? "Save changes" : "Save expense"}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {!focused && (
          <fieldset className="min-w-0" aria-describedby={errors.category ? "exp-category-err" : undefined}>
            <legend className="text-sm font-medium">
              Category
              <Required />
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CATEGORIES.map((k) => {
                const Icon = CATEGORY_ICON[k];
                const on = c === k;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    data-autofocus={(!expense && !c && k === "rent") || undefined}
                    onClick={() => set("category", k)}
                    className={cn("flex min-h-12 items-center gap-2.5 rounded-xl border p-2 text-left transition-colors sm:min-h-[4.25rem] sm:flex-col sm:items-start sm:gap-1.5 sm:p-2.5", on ? "border-[#161a2b] bg-base-200 dark:border-primary" : "border-base-300 hover:bg-base-200/60")}
                  >
                    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors", on ? "bg-[#161a2b] text-primary dark:bg-primary dark:text-[#0e111b]" : "bg-base-200 text-base-content")}>
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="text-sm font-semibold leading-tight">{CATEGORY_LABEL[k]}</span>
                  </button>
                );
              })}
            </div>
            {c ? <p className="mt-2 text-xs text-muted">{CATEGORY_HINT[c]}</p> : null}
            {errors.category && (
              <p id="exp-category-err" className="mt-1.5 text-sm text-error">
                {errors.category}
              </p>
            )}
          </fieldset>
        )}

        {c && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {vehicle && (
              <Field required label="Vehicle" id="exp-vehicle" error={errors.vehicleId} className="sm:col-span-2">
                <Select
                  id="exp-vehicle"
                  label="Vehicle"
                  placeholder="Choose the vehicle"
                  icon={<Car className="size-4" />}
                  value={form.vehicleId ?? ""}
                  onChange={(v) => set("vehicleId", v || undefined)}
                  invalid={!!errors.vehicleId}
                  describedBy={describedBy("exp-vehicle", errors.vehicleId)}
                  options={fleet.map((v) => ({ value: v.id, label: v.reg, hint: `${v.model}${v.status === "maintenance" ? ", in maintenance" : ""}` }))}
                />
              </Field>
            )}
            {c === "maintenance" && (
              <Field required label="What was done, and why" id="exp-reason" error={errors.reason} hint="Kept in the vehicle's maintenance history." className="sm:col-span-2">
                <input
                  id="exp-reason"
                  className="input field-border h-12"
                  maxLength={200}
                  placeholder="e.g. Brake pads replaced"
                  value={form.reason ?? ""}
                  aria-invalid={!!errors.reason || undefined}
                  aria-describedby={describedBy("exp-reason", errors.reason)}
                  onChange={(e) => set("reason", e.target.value)}
                />
              </Field>
            )}
            <Field required label="Amount (LKR)" id="exp-amount" error={errors.amount}>
              <input
                id="exp-amount"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                data-autofocus={!!expense || focused || undefined}
                className="input field-border h-12 text-lg tnum"
                placeholder="0"
                value={form.amount || ""}
                aria-invalid={!!errors.amount || undefined}
                aria-describedby={describedBy("exp-amount", errors.amount)}
                onChange={(e) => set("amount", e.target.valueAsNumber || 0)}
              />
            </Field>
            <Field required label="Date paid" id="exp-date" error={errors.date}>
              <input
                id="exp-date"
                type="date"
                className="input field-border h-12"
                max={today}
                value={form.date}
                aria-invalid={!!errors.date || undefined}
                aria-describedby={describedBy("exp-date", errors.date)}
                onChange={(e) => set("date", e.target.value)}
              />
            </Field>
            {c === "fuel" && (
              <>
                <Field label="Litres (optional)" id="exp-litres" error={errors.litres}>
                  <input id="exp-litres" type="number" inputMode="decimal" min={0} step="0.1" className="input field-border h-12 tnum" value={form.litres ?? ""} onChange={(e) => set("litres", num(e.target.value))} />
                </Field>
                <Field label="Odometer, km (optional)" id="exp-odometer" error={errors.odometer}>
                  <input id="exp-odometer" type="number" inputMode="numeric" min={0} className="input field-border h-12 tnum" value={form.odometer ?? ""} onChange={(e) => set("odometer", num(e.target.value))} />
                </Field>
              </>
            )}
            <Field label="Paid by" id="exp-method">
              <Select<ExpenseMethod>
                id="exp-method"
                label="Paid by"
                value={form.method}
                onChange={(v) => set("method", v)}
                options={(Object.keys(EXPENSE_METHOD_LABEL) as ExpenseMethod[]).map((m) => {
                  const I = EXPENSE_METHOD_ICON[m];
                  return { value: m, label: EXPENSE_METHOD_LABEL[m], icon: <I className="size-4" /> };
                })}
              />
            </Field>
            {!fuelOnly && banks.length > 0 && (
              <Field label="Paid from" id="exp-account" error={errors.accountId}>
                <Select
                  id="exp-account"
                  label="Paid from"
                  value={form.accountId ?? ""}
                  onChange={(v) => setForm((f) => ({ ...f, accountId: v || undefined, interbank: v ? f.interbank : false, method: v && f.method === "cash" ? "bank" : !v && f.method === "bank" ? "cash" : f.method }))}
                  options={[
                    { value: "", label: "Main cash book", icon: <BookOpenText className="size-4" /> },
                    ...banks.map((a) => ({ value: a.id, label: accountName(a), hint: a.branch, icon: <Landmark className="size-4" /> })),
                  ]}
                />
              </Field>
            )}
            {fromBank && form.method === "bank" && c !== "bank_charges" && (
              <div className="space-y-3 rounded-xl bg-base-200 px-4 py-3 text-sm sm:col-span-2">
                <label className="flex items-start gap-3">
                  <input type="checkbox" className="checkbox checkbox-primary mt-0.5 size-5" checked={!!form.interbank} onChange={(e) => (set("interbank", e.target.checked), setErrors((x) => ({ ...x, fee: undefined })))} />
                  <span>
                    <span className="block font-medium">To an account at another bank</span>
                    <span className="text-muted">Logs the bank&apos;s inter-bank fee as a separate entry from {accountName(fromBank)}.</span>
                  </span>
                </label>
                {form.interbank && (
                  <Field required label="Fee (LKR)" id="exp-fee" error={errors.fee} className="pl-8" hint="Change it if your bank charged a different amount.">
                    <input
                      id="exp-fee"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={MAX_FEE}
                      step="0.01"
                      className="input field-border h-11 w-36 bg-base-100 tnum"
                      value={Number.isNaN(fee) ? "" : fee}
                      aria-invalid={!!errors.fee || undefined}
                      aria-describedby={describedBy("exp-fee", errors.fee)}
                      onChange={(e) => (setFee(e.target.valueAsNumber), setErrors((x) => ({ ...x, fee: undefined })))}
                    />
                  </Field>
                )}
              </div>
            )}
            <Field label="Receipt no. (optional)" id="exp-reference" error={errors.reference}>
              <input id="exp-reference" className="input field-border h-12" maxLength={60} value={form.reference ?? ""} onChange={(e) => set("reference", e.target.value)} />
            </Field>
            <Field label="Paid to (optional)" id="exp-vendor" error={errors.vendor} className="sm:col-span-2">
              <input
                id="exp-vendor"
                className="input field-border h-12"
                maxLength={80}
                placeholder={c === "fuel" ? "e.g. Ceypetco Nugegoda" : c === "utilities" ? "e.g. CEB" : c === "maintenance" ? "Garage" : "Shop, landlord or person"}
                value={form.vendor ?? ""}
                onChange={(e) => set("vendor", e.target.value)}
              />
            </Field>
            <Field required={c === "other"} label={c === "other" ? "What was it for?" : "Note (optional)"} id="exp-note" error={errors.note} className="sm:col-span-2">
              <textarea
                id="exp-note"
                className="textarea field-border min-h-20 w-full rounded-xl text-sm"
                maxLength={300}
                placeholder={c === "utilities" ? "e.g. Electricity, November" : c === "other" ? "e.g. Facebook ads for the new batch" : ""}
                value={form.note ?? ""}
                aria-invalid={!!errors.note || undefined}
                aria-describedby={describedBy("exp-note", errors.note)}
                onChange={(e) => set("note", e.target.value)}
              />
            </Field>
          </div>
        )}
      </div>
    </Dialog>
  );
}
