/**
 * Cash book: each account's ledger (money in and out, running balance), built from student payments
 * (into the main cash book), expenses (out of the account that paid them) and transactions between
 * accounts. Also the checks for "Record transaction" and the exported ledger. Pure, unit tested.
 */
import { isoDay } from "./dates";
import { CATEGORY_LABEL, describe } from "./expenses";
import type { ExportTable } from "./export";
import type { Expense, MoneyAccount, MoneyTransfer, Payment, TransferInput, TransferKind, Vehicle } from "./types";

/** The usual inter-bank (CEFTS) fee. The school can enter its bank's actual charge on each transfer. */
export const INTERBANK_FEE = 25;
/** The most a fee can be (the API's limit). */
export const MAX_FEE = 10_000;

/** The fee to suggest: the school's most recent inter-bank fee, so a bank's new charge carries forward. */
export function lastFee(expenses: Pick<Expense, "date" | "amount" | "transferId" | "parentExpenseId">[] | undefined): number {
  const fees = (expenses ?? []).filter((e) => e.transferId || e.parentExpenseId);
  return fees.length ? fees.reduce((a, b) => (b.date > a.date ? b : a)).amount : INTERBANK_FEE;
}

/** A fee amount the API accepts: more than 0, up to Rs 10,000, in cents. */
export const feeOk = (fee: number) => fee > 0 && fee <= MAX_FEE && Math.round(fee * 100) === fee * 100;

/** Common reasons for each kind of transaction ("Record transaction" note); "Other" lets the user type their own. */
export const TRANSFER_REASONS: Record<TransferKind, string[]> = {
  deposit: ["Day's cash collections banked", "Cash float returned to the bank", "Moved between our own accounts", "Cheque deposited"],
  withdrawal: ["Petty cash for the office", "Cash for fuel", "Cash for vehicle repairs", "Cash for salaries", "Moved between our own accounts"],
  other: ["Owner's capital", "Loan received", "Refund from a supplier", "Bank interest", "Grant or subsidy"],
};
export const OTHER_REASON = "other";

/** The note saved with a transaction: the chosen reason, with any extra detail after it; "Other": what was typed. */
export function transferNote(reason: string, text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (!reason || reason === OTHER_REASON) return t;
  return t ? `${reason}: ${t}` : reason;
}

/** Banks a Sri Lankan school is likely to use (the account dialog's list; any name can be typed too). */
export const SL_BANKS = [
  "Bank of Ceylon",
  "People's Bank",
  "Commercial Bank",
  "Hatton National Bank",
  "Sampath Bank",
  "Seylan Bank",
  "National Savings Bank",
  "NDB Bank",
  "DFCC Bank",
  "Nations Trust Bank",
  "Pan Asia Bank",
  "Union Bank",
  "Cargills Bank",
  "Amana Bank",
  "Regional Development Bank",
  "HSBC",
  "Standard Chartered",
];

export const TRANSFER_LABEL: Record<TransferKind, string> = { deposit: "Deposit", withdrawal: "Withdrawal", other: "Other" };

/** "Main cash book", "Bank of Ceylon ··2345". */
export function accountName(a: Pick<MoneyAccount, "kind" | "bank" | "accountNo">): string {
  if (a.kind === "cash") return "Main cash book";
  const digits = (a.accountNo ?? "").replace(/\D/g, "");
  return digits ? `${a.bank} ending ${digits.slice(-4)}` : (a.bank ?? "Bank account");
}

export const cashBook = (accounts: MoneyAccount[]) => accounts.find((a) => a.kind === "cash");

export type LedgerKind = "opening" | "payment" | "refund" | "expense" | "fee" | "transfer" | "other";

export interface LedgerRow {
  id: string;
  /** yyyy-mm-dd */
  date: string;
  kind: LedgerKind;
  title: string;
  detail?: string;
  in: number;
  out: number;
  balance: number;
  /** What the row came from, for links and "delete". */
  paymentId?: string;
  enrolmentId?: string;
  expenseId?: string;
  transferId?: string;
}

export interface LedgerSources {
  accounts: MoneyAccount[];
  payments: Pick<Payment, "id" | "enrolmentId" | "studentId" | "amount" | "method" | "date" | "status" | "ref" | "label">[];
  expenses: Expense[];
  transfers: MoneyTransfer[];
  nameOf: (studentId: string) => string;
  vehicles?: Pick<Vehicle, "id" | "reg">[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const ORDER: Record<LedgerKind, number> = { opening: 0, payment: 1, other: 2, transfer: 3, refund: 4, expense: 5, fee: 6 };

/** Every entry of one account, oldest first, with the running balance. */
export function ledger(account: MoneyAccount, s: LedgerSources): LedgerRow[] {
  const isCash = account.kind === "cash";
  const name = (id?: string) => {
    const a = s.accounts.find((x) => x.id === id);
    return a ? accountName(a) : "another account";
  };
  const rows: Omit<LedgerRow, "balance">[] = [];
  if (account.openingBalance || account.openingDate)
    rows.push({ id: `open-${account.id}`, date: account.openingDate ?? "0000-00-00", kind: "opening", title: "Opening balance", in: account.openingBalance, out: 0 });

  // Student payments come into the main cash book; a refund goes back out.
  if (isCash)
    for (const p of s.payments) {
      if (p.status !== "paid" && p.status !== "refunded") continue;
      const day = isoDay(p.date);
      const who = s.nameOf(p.studentId);
      rows.push({ id: `pay-${p.id}`, date: day, kind: "payment", title: `${who}, ${p.label}`, detail: p.ref, in: p.amount, out: 0, paymentId: p.id, enrolmentId: p.enrolmentId });
      if (p.status === "refunded") rows.push({ id: `ref-${p.id}`, date: day, kind: "refund", title: `Refund to ${who}`, detail: p.ref, in: 0, out: p.amount, paymentId: p.id, enrolmentId: p.enrolmentId });
    }

  for (const e of s.expenses) {
    if ((e.accountId ?? cashBook(s.accounts)?.id) !== account.id) continue;
    const fee = e.category === "bank_charges" && !!(e.transferId || e.parentExpenseId);
    const what = describe(e, s.vehicles ?? []);
    rows.push({
      id: `exp-${e.id}`,
      date: e.date,
      kind: fee ? "fee" : "expense",
      title: fee ? "Inter-bank transfer fee" : [CATEGORY_LABEL[e.category], e.vendor].filter(Boolean).join(", "),
      detail: fee ? e.note?.replace(/^Inter-bank transfer fee(: | · )/, "") : what || e.note,
      in: 0,
      out: e.amount,
      expenseId: e.id,
      transferId: e.transferId,
    });
  }

  for (const t of s.transfers) {
    if (t.toAccountId === account.id) {
      const title = t.kind === "other" ? "Money in from outside" : t.kind === "deposit" ? `Deposit from ${name(t.fromAccountId)}` : `Withdrawal from ${name(t.fromAccountId)}`;
      rows.push({ id: `tin-${t.id}`, date: t.date, kind: t.kind === "other" ? "other" : "transfer", title, detail: t.note, in: t.amount, out: 0, transferId: t.id });
    }
    if (t.fromAccountId === account.id) {
      const title = t.kind === "deposit" ? `Deposit to ${name(t.toAccountId)}` : `Withdrawal to ${name(t.toAccountId)}`;
      rows.push({ id: `tout-${t.id}`, date: t.date, kind: "transfer", title, detail: t.note, in: 0, out: t.amount, transferId: t.id });
    }
  }

  rows.sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.kind] - ORDER[b.kind] || a.id.localeCompare(b.id));
  let balance = 0;
  return rows.map((r) => ({ ...r, balance: (balance = round2(balance + r.in - r.out)) }));
}

/** The account's balance after everything recorded. */
export const balanceOf = (account: MoneyAccount, s: LedgerSources) => ledger(account, s).at(-1)?.balance ?? 0;

/** A period of the ledger: what was there before it, the rows in it, money in and out, and the balance at its end. */
export function ledgerFor(rows: LedgerRow[], from: string | null, to: string | null) {
  const before = from ? rows.filter((r) => r.date < from) : [];
  const shown = rows.filter((r) => (!from || r.date >= from) && (!to || r.date <= to));
  const broughtForward = before.at(-1)?.balance ?? 0;
  const moneyIn = round2(shown.reduce((s, r) => s + r.in, 0));
  const moneyOut = round2(shown.reduce((s, r) => s + r.out, 0));
  return { broughtForward, rows: shown, moneyIn, moneyOut, closing: shown.at(-1)?.balance ?? broughtForward };
}

/* ------------------------------ Record transaction ------------------------------ */

/**
 * Where the money moves for a kind, seen from `account`: a deposit goes into a bank (from the cash book
 * or another bank), a withdrawal comes out of a bank (into the cash book or another bank), "other" is
 * money from outside into `account`. `other` is the second account chosen (if any).
 */
export function transferFor(kind: TransferKind, account: MoneyAccount, other: MoneyAccount | undefined): Pick<TransferInput, "fromAccountId" | "toAccountId"> {
  if (kind === "other") return { fromAccountId: undefined, toAccountId: account.id };
  if (account.kind === "cash") return kind === "deposit" ? { fromAccountId: account.id, toAccountId: other?.id ?? "" } : { fromAccountId: other?.id, toAccountId: account.id };
  return kind === "deposit" ? { fromAccountId: other?.id, toAccountId: account.id } : { fromAccountId: account.id, toAccountId: other?.id ?? "" };
}

/** Bank names are typed freely, so "Sampath Bank" and " sampath  bank" are the same bank. */
const bankKey = (a?: MoneyAccount) => (a?.bank ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** Money goes from one bank account to another (the dialog shows the fee box). */
export function bankToBank(t: Pick<TransferInput, "fromAccountId" | "toAccountId">, accounts: MoneyAccount[]): boolean {
  const kind = (id?: string) => accounts.find((a) => a.id === id)?.kind;
  return kind(t.fromAccountId) === "bank" && kind(t.toAccountId) === "bank";
}

/** Both sides are accounts with the same bank: a transfer between them has no fee. */
export function sameBank(t: Pick<TransferInput, "fromAccountId" | "toAccountId">, accounts: MoneyAccount[]): boolean {
  const get = (id?: string) => accounts.find((a) => a.id === id);
  return bankToBank(t, accounts) && bankKey(get(t.fromAccountId)) === bankKey(get(t.toAccountId));
}

/** The Rs 25 fee can apply: from one bank account to an account with a different bank. */
export function feeApplies(t: Pick<TransferInput, "fromAccountId" | "toAccountId">, accounts: MoneyAccount[]): boolean {
  return bankToBank(t, accounts) && !sameBank(t, accounts);
}

/** The same checks as the API. */
export function checkTransfer(t: TransferInput, accounts: MoneyAccount[], today = isoDay(new Date())): { field: keyof TransferInput; message: string } | null {
  const get = (id?: string) => accounts.find((a) => a.id === id);
  const to = get(t.toAccountId);
  const from = get(t.fromAccountId);
  if (t.kind !== "other" && (!from || !to)) return { field: t.kind === "deposit" && from ? "toAccountId" : t.kind === "withdrawal" && to ? "fromAccountId" : "toAccountId", message: "Choose the bank account." };
  if (!to) return { field: "toAccountId", message: "Choose the account." };
  if (from && from.id === to.id) return { field: "toAccountId", message: "Choose two different accounts." };
  if (t.kind === "deposit" && to.kind !== "bank") return { field: "toAccountId", message: "A deposit goes into a bank account." };
  if (t.kind === "withdrawal" && from?.kind !== "bank") return { field: "fromAccountId", message: "A withdrawal comes out of a bank account." };
  if (!(t.amount > 0)) return { field: "amount", message: "Enter the amount." };
  if (Math.round(t.amount * 100) !== t.amount * 100 || t.amount >= 100_000_000) return { field: "amount", message: "Check the amount." };
  if (!t.date) return { field: "date", message: "Enter the date." };
  if (t.date > today) return { field: "date", message: "The date can't be in the future." };
  if (!t.note.trim()) return { field: "note", message: "Add a note: what this money is for." };
  return null;
}

/** The transfer and, between two different banks, its separate fee expense (as the API stores them). */
export function transferOf(input: TransferInput, accounts: MoneyAccount[], id: string, feeId: string): { transfer: MoneyTransfer; fee?: Expense } {
  const { fee: amount, ...move } = input;
  const interbank = move.interbank && feeApplies(move, accounts);
  const transfer: MoneyTransfer = { ...move, id, note: move.note.replace(/\s+/g, " ").trim(), fromAccountId: move.kind === "other" ? undefined : move.fromAccountId, interbank };
  if (!interbank) return { transfer };
  return { transfer, fee: { id: feeId, category: "bank_charges", amount: amount ?? INTERBANK_FEE, date: input.date, method: "bank", accountId: input.fromAccountId, transferId: id, note: `Inter-bank transfer fee: ${transfer.note}` } };
}

/* ------------------------------ Export ------------------------------ */

export function ledgerTable(account: MoneyAccount, period: ReturnType<typeof ledgerFor>, o: { school: string; scope: string; generated: Date }): ExportTable {
  return {
    title: `${accountName(account)} ledger`,
    meta: [o.school, [account.branch, account.accountNo && `A/C ${account.accountNo}`, o.scope].filter(Boolean).join(", "), `Generated ${o.generated.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}`],
    columns: [
      { label: "Date", kind: "date", width: 12 },
      { label: "Details", width: 34 },
      { label: "Note / reference", width: 26 },
      { label: "In (LKR)", kind: "money", width: 14 },
      { label: "Out (LKR)", kind: "money", width: 14 },
      { label: "Balance (LKR)", kind: "money", width: 15 },
    ],
    summary: [
      { label: "Brought forward", value: period.broughtForward, tone: "neutral" },
      { label: "Money in", value: period.moneyIn, tone: "paid" },
      { label: "Money out", value: period.moneyOut, tone: "overdue" },
      { label: "Balance", value: period.closing, tone: "due" },
    ],
    rows: period.rows.map((r) => [{ date: r.kind === "opening" && r.date.startsWith("0000") ? "" : r.date }, r.title, r.detail ?? "", r.in || "", r.out || "", r.balance]),
    totals: [
      ["Brought forward", period.broughtForward],
      ["Money in", period.moneyIn],
      ["Money out", period.moneyOut],
      ["Balance", period.closing],
    ],
  };
}
