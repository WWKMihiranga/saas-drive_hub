"use client";
import { useState } from "react";
import { Check, Landmark } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, describedBy } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { toast } from "@/components/ui/Toast";
import { attemptForm } from "@/lib/data/attempt";
import { SL_BANKS, accountName } from "@/lib/cashbook";
import { useDemo } from "@/lib/store";
import { isoDay } from "@/lib/dates";
import type { MoneyAccount, MoneyAccountInput } from "@/lib/types";

type Errors = Partial<Record<keyof MoneyAccountInput, string>>;
const OTHER = "__other";

/** Add or edit a bank account (or close it); for the main cash book, its opening balance only. */
export function AccountDialog({ open, onClose, account }: { open: boolean; onClose: () => void; account?: MoneyAccount }) {
  const save = useDemo((s) => s.saveAccount);
  const cash = account?.kind === "cash";
  const today = isoDay(new Date());
  const [form, setForm] = useState<MoneyAccountInput>(() => ({ bank: account?.bank ?? "", branch: account?.branch ?? "", accountNo: account?.accountNo ?? "", openingBalance: account?.openingBalance ?? 0, openingDate: account?.openingDate ?? today, active: account?.active ?? true }));
  const [custom, setCustom] = useState(!!account?.bank && !SL_BANKS.includes(account.bank));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof MoneyAccountInput>(k: K, v: MoneyAccountInput[K]) => (setForm((f) => ({ ...f, [k]: v })), setErrors((e) => ({ ...e, [k]: undefined })));

  const submit = async () => {
    const found: Errors = {};
    if (!cash && !form.bank?.trim()) found.bank = "Choose the bank.";
    if (!cash && !/^[0-9 -]{4,30}$/.test(form.accountNo?.trim() ?? "")) found.accountNo = "Enter the account number (digits).";
    if (!(form.openingBalance >= 0)) found.openingBalance = "Check the opening balance.";
    if (form.openingDate && form.openingDate > today) found.openingDate = "The date can't be in the future.";
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    const ok = await attemptForm(() => save(form, account?.id), (f, m) => setErrors((e) => ({ ...e, [f]: m })), "Couldn't save the account");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast(account ? "Account updated" : "Bank account added", cash ? "Opening balance saved." : accountName({ kind: "bank", bank: form.bank, accountNo: form.accountNo }));
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={cash ? "Main cash book" : account ? `Edit ${accountName(account)}` : "Add bank account"}
      description={cash ? "Cash in hand when you started using the cash book." : "Its own ledger and balance. Deposits and withdrawals move money between it and the cash book."}
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={submit} disabled={busy}>
            {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <Check className="size-4" aria-hidden />}
            {account ? "Save changes" : "Add account"}
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!cash && (
          <>
            <Field required label="Bank" id="acc-bank" error={errors.bank} className="sm:col-span-2">
              <Select
                id="acc-bank"
                label="Bank"
                placeholder="Choose the bank"
                searchable
                icon={<Landmark className="size-4" />}
                value={custom ? OTHER : (form.bank ?? "")}
                onChange={(v) => (v === OTHER ? (setCustom(true), set("bank", "")) : (setCustom(false), set("bank", v)))}
                invalid={!!errors.bank}
                describedBy={describedBy("acc-bank", errors.bank)}
                options={[...SL_BANKS.map((b) => ({ value: b, label: b })), { value: OTHER, label: "Another bank" }]}
              />
              {custom && <input aria-label="Bank name" className="input field-border mt-2 h-12" maxLength={60} placeholder="Bank name" value={form.bank ?? ""} onChange={(e) => set("bank", e.target.value)} />}
            </Field>
            <Field label="Branch (optional)" id="acc-branch">
              <input id="acc-branch" className="input field-border h-12" maxLength={60} value={form.branch ?? ""} onChange={(e) => set("branch", e.target.value)} />
            </Field>
            <Field required label="Account number" id="acc-no" error={errors.accountNo}>
              <input id="acc-no" inputMode="numeric" className="input field-border h-12 tnum" maxLength={30} value={form.accountNo ?? ""} aria-invalid={!!errors.accountNo || undefined} aria-describedby={describedBy("acc-no", errors.accountNo)} onChange={(e) => set("accountNo", e.target.value)} />
            </Field>
          </>
        )}
        <Field label="Opening balance (LKR)" id="acc-opening" error={errors.openingBalance}>
          <input id="acc-opening" type="number" inputMode="decimal" min={0} step="0.01" className="input field-border h-12 tnum" value={Number.isNaN(form.openingBalance) ? "" : form.openingBalance} onChange={(e) => set("openingBalance", e.target.valueAsNumber || 0)} />
        </Field>
        <Field label="As on" id="acc-opening-date" error={errors.openingDate}>
          <input id="acc-opening-date" type="date" className="input field-border h-12" max={today} value={form.openingDate ?? ""} onChange={(e) => set("openingDate", e.target.value)} />
        </Field>
        {account && !cash && (
          <label className="flex items-center justify-between gap-4 border-t border-base-300 pt-4 sm:col-span-2">
            <span className="text-sm">
              <span className="block font-medium">Account open</span>
              <span className="text-muted">Turn off when it&apos;s closed. Its ledger stays on record.</span>
            </span>
            <input type="checkbox" className="switch switch-primary shrink-0" checked={form.active} onChange={(e) => set("active", e.target.checked)} />
          </label>
        )}
      </div>
    </Dialog>
  );
}
