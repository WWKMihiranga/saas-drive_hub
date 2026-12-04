"use client";
import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, BookOpenText, Check, HandCoins, Landmark, TriangleAlert } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Field, describedBy } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { toast } from "@/components/ui/Toast";
import { attemptForm } from "@/lib/data/attempt";
import { MAX_FEE, OTHER_REASON, TRANSFER_LABEL, TRANSFER_REASONS, accountName, bankToBank, checkTransfer, feeApplies, feeOk, lastFee, transferFor, transferNote } from "@/lib/cashbook";
import { useDemo } from "@/lib/store";
import { isoDay } from "@/lib/dates";
import { cn, rs } from "@/lib/format";
import type { MoneyAccount, TransferInput, TransferKind } from "@/lib/types";

type Errors = Partial<Record<keyof TransferInput | "other" | "reason", string>>;

const ICON: Record<TransferKind, typeof HandCoins> = { deposit: ArrowDownToLine, withdrawal: ArrowUpFromLine, other: HandCoins };

/**
 * "Record transaction" for one account: a deposit (cash into a bank, or into this bank from another
 * account), a withdrawal (out of a bank into cash or another bank), or other money from outside. A reason
 * is chosen from a short list (an extra note is optional), or "Other" with a note typed in. Between two
 * different banks, the fee (the last one used, Rs 25 at first; editable) is logged as its own entry.
 */
export function TransactionDialog({ open, onClose, account, balances }: { open: boolean; onClose: () => void; account: MoneyAccount; balances: Record<string, number> }) {
  const accounts = useDemo((s) => s.data.accounts) ?? [];
  const record = useDemo((s) => s.recordTransfer);
  const expenses = useDemo((s) => s.data.expenses);
  const cash = account.kind === "cash";
  const open_ = accounts.filter((a) => a.active && a.id !== account.id);
  // Who is on the other side: banks for the cash book; the cash book or another bank for a bank.
  const choices = cash ? open_.filter((a) => a.kind === "bank") : [...open_.filter((a) => a.kind === "cash"), ...open_.filter((a) => a.kind === "bank")];
  const noBanks = cash && choices.length === 0;
  const today = isoDay(new Date());
  const [kind, setKind] = useState<TransferKind>(noBanks ? "other" : "deposit");
  const [otherId, setOtherId] = useState(choices[0]?.id ?? "");
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [feeAmount, setFeeAmount] = useState(() => lastFee(expenses));
  const [interbank, setInterbank] = useState<boolean | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const other = accounts.find((a) => a.id === otherId);
  const route = transferFor(kind, account, kind === "other" ? undefined : other);
  // Bank to bank shows the fee box; it can only be ticked when the two banks differ.
  const banks = kind !== "other" && bankToBank(route, accounts);
  const fee = banks && feeApplies(route, accounts);
  const from = accounts.find((a) => a.id === route.fromAccountId);
  const to = accounts.find((a) => a.id === route.toAccountId);
  // Ticked for two different banks unless changed; never for the same bank.
  const ticked = fee && (interbank ?? true);
  const after = from ? (balances[from.id] ?? 0) - amount - (ticked ? feeAmount || 0 : 0) : 0;
  // "Other" needs the note typed; a listed reason makes it optional.
  const typed = reason === OTHER_REASON;
  const clear = (k: keyof Errors) => setErrors((e) => ({ ...e, [k]: undefined }));

  const hint: Record<TransferKind, string> = cash
    ? { deposit: "Cash into a bank", withdrawal: "From a bank into cash", other: "Money from outside" }
    : { deposit: "Into this account", withdrawal: "Out of this account", other: "Money from outside" };

  const save = async () => {
    if (!reason) return setErrors({ reason: "Choose a reason, or Other to type one." });
    if (ticked && !feeOk(feeAmount)) return setErrors({ fee: `Enter the fee: more than Rs 0, up to ${rs(MAX_FEE)}.` });
    const input: TransferInput = { kind, ...route, amount, date, note: transferNote(reason, note), interbank: !!ticked, fee: ticked ? feeAmount : undefined };
    const problem = checkTransfer(input, accounts, today);
    if (problem) return setErrors({ [problem.field === "fromAccountId" || problem.field === "toAccountId" ? "other" : problem.field]: problem.message });
    setBusy(true);
    const ok = await attemptForm(() => record(input), (f, m) => setErrors({ [f === "fromAccountId" || f === "toAccountId" ? "other" : f]: m }), "Couldn't record the transaction");
    setBusy(false);
    if (!ok) return;
    onClose();
    const where = kind === "other" ? `into ${accountName(account)}` : `${from ? accountName(from) : ""} → ${to ? accountName(to) : ""}`;
    toast(`${TRANSFER_LABEL[kind]} recorded`, `${rs(amount)} ${where}${ticked ? `. ${rs(feeAmount)} fee logged separately` : ""}`);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      title="Record transaction"
      description={accountName(account)}
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={save} disabled={busy}>
            {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <Check className="size-4" aria-hidden />}
            Record {TRANSFER_LABEL[kind].toLowerCase()}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Type">
          {(["deposit", "withdrawal", "other"] as TransferKind[]).map((k) => {
            const Icon = ICON[k];
            const on = kind === k;
            const off = noBanks && k !== "other";
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                disabled={off}
                onClick={() => (setKind(k), setReason(""), setErrors({}))}
                className={cn("flex min-h-[4.75rem] flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left transition-colors disabled:opacity-45", on ? "border-[#161a2b] bg-base-200 dark:border-primary" : "border-base-300 hover:bg-base-200/60")}
              >
                <span className={cn("flex size-8 items-center justify-center rounded-lg transition-colors", on ? "bg-[#161a2b] text-primary dark:bg-primary dark:text-[#0e111b]" : "bg-base-200 text-base-content")}>
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="text-sm font-semibold leading-tight">{TRANSFER_LABEL[k]}</span>
                <span className="hidden text-xs leading-tight text-muted sm:block">{hint[k]}</span>
              </button>
            );
          })}
        </div>
        {noBanks && <p className="rounded-xl bg-base-200 px-4 py-3 text-sm">Add a bank account to record deposits and withdrawals.</p>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {kind !== "other" && (
            <Field required label={cash ? (kind === "deposit" ? "Into bank account" : "From bank account") : kind === "deposit" ? "From" : "To"} id="trf-other" error={errors.other} className="sm:col-span-2">
              <Select
                id="trf-other"
                label="Account"
                placeholder="Choose the account"
                value={otherId}
                onChange={(v) => (setOtherId(v), setInterbank(null), clear("other"))}
                invalid={!!errors.other}
                describedBy={describedBy("trf-other", errors.other)}
                options={choices.map((a) => ({ value: a.id, label: accountName(a), hint: a.kind === "bank" ? a.branch : undefined, icon: a.kind === "cash" ? <BookOpenText className="size-4" /> : <Landmark className="size-4" /> }))}
              />
            </Field>
          )}
          <Field required label="Amount (LKR)" id="trf-amount" error={errors.amount}>
            <input
              id="trf-amount"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              data-autofocus
              className="input field-border h-12 text-lg tnum"
              placeholder="0"
              value={amount || ""}
              aria-invalid={!!errors.amount || undefined}
              aria-describedby={describedBy("trf-amount", errors.amount)}
              onChange={(e) => (setAmount(e.target.valueAsNumber || 0), clear("amount"))}
            />
          </Field>
          <Field required label="Date" id="trf-date" error={errors.date}>
            <input id="trf-date" type="date" className="input field-border h-12" max={today} value={date} aria-invalid={!!errors.date || undefined} aria-describedby={describedBy("trf-date", errors.date)} onChange={(e) => (setDate(e.target.value), clear("date"))} />
          </Field>
          <Field required label="Reason" id="trf-reason" error={errors.reason} className="sm:col-span-2">
            <Select
              id="trf-reason"
              label="Reason"
              placeholder="Choose a reason"
              value={reason}
              onChange={(v) => (setReason(v), clear("reason"), clear("note"))}
              invalid={!!errors.reason}
              describedBy={describedBy("trf-reason", errors.reason)}
              options={[...TRANSFER_REASONS[kind].map((r) => ({ value: r, label: r })), { value: OTHER_REASON, label: "Other", hint: "Type the reason" }]}
            />
          </Field>
          <Field required={typed} label={typed ? "Note" : "Note (optional)"} id="trf-note" error={errors.note} className="sm:col-span-2" hint={typed ? "What this money is for." : reason ? "Any detail to keep with the reason, e.g. a slip number." : undefined}>
            <textarea
              id="trf-note"
              className="textarea field-border min-h-20 w-full rounded-xl text-sm"
              maxLength={typed || !reason ? 300 : 298 - reason.length}
              placeholder={typed ? (kind === "other" ? "e.g. Sale of an old vehicle" : "e.g. Paid the vehicle insurance") : "e.g. Slip no. 20431"}
              value={note}
              aria-invalid={!!errors.note || undefined}
              aria-describedby={describedBy("trf-note", errors.note)}
              onChange={(e) => (setNote(e.target.value), clear("note"))}
            />
          </Field>
        </div>

        {banks && from && (
          <div className="space-y-3 rounded-xl bg-base-200 px-4 py-3 text-sm">
            <label className={cn("flex items-start gap-3", !fee && "cursor-not-allowed")}>
              <input type="checkbox" className="checkbox checkbox-primary mt-0.5 size-5" checked={!!ticked} disabled={!fee} onChange={(e) => (setInterbank(e.target.checked), clear("fee"))} />
              <span>
                <span className={cn("block font-medium", !fee && "text-muted")}>Between different banks</span>
                <span className="text-muted">{fee ? `Logs the bank's fee as a separate entry from ${accountName(from)}. Same bank: no fee.` : `Both accounts are with ${from.bank}, so there's no fee.`}</span>
              </span>
            </label>
            {ticked && (
              <Field required label="Fee (LKR)" id="trf-fee" error={errors.fee} className="pl-8" hint="Change it if your bank charged a different amount.">
                <input
                  id="trf-fee"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={MAX_FEE}
                  step="0.01"
                  className="input field-border h-11 w-36 bg-base-100 tnum"
                  value={Number.isNaN(feeAmount) ? "" : feeAmount}
                  aria-invalid={!!errors.fee || undefined}
                  aria-describedby={describedBy("trf-fee", errors.fee)}
                  onChange={(e) => (setFeeAmount(e.target.valueAsNumber), clear("fee"))}
                />
              </Field>
            )}
          </div>
        )}
        {from && amount > 0 && after < 0 && (
          <p className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              This takes {accountName(from)} below zero ({rs(balances[from.id] ?? 0)} now). Check the amount, or record the money coming in first.
            </span>
          </p>
        )}
      </div>
    </Dialog>
  );
}
