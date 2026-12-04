import { describe, expect, it } from "vitest";
import { INTERBANK_FEE, OTHER_REASON, accountName, bankToBank, checkTransfer, feeApplies, feeOk, lastFee, ledger, ledgerFor, ledgerTable, sameBank, transferFor, transferNote, transferOf } from "./cashbook";
import { buildSeed } from "./seed";
import { toCsv, toPdf } from "./export";
import type { Expense, MoneyAccount, MoneyTransfer, Payment } from "./types";

const cash: MoneyAccount = { id: "cash", kind: "cash", openingBalance: 10000, openingDate: "2026-11-01", active: true };
const boc: MoneyAccount = { id: "boc", kind: "bank", bank: "Bank of Ceylon", branch: "Nugegoda", accountNo: "0081 2345 6781", openingBalance: 100000, openingDate: "2026-11-01", active: true };
const sampath: MoneyAccount = { id: "sam", kind: "bank", bank: "Sampath Bank", accountNo: "1023 5560 4471", openingBalance: 0, active: true };
const boc2: MoneyAccount = { id: "boc2", kind: "bank", bank: "Bank of Ceylon", accountNo: "0099 1111", openingBalance: 0, active: true };
const accounts = [cash, boc, sampath, boc2];

const pay = (id: string, over: Partial<Payment>): Payment => ({ id, enrolmentId: "e1", schoolId: "s", studentId: "st1", amount: 20000, method: "cash", date: "2026-11-05T10:00:00", status: "paid", ref: "PH-1", label: "Deposit", ...over });
const payments = [pay("p1", {}), pay("p2", { amount: 5000, status: "refunded", date: "2026-11-08T10:00:00" }), pay("p3", { status: "due", amount: 9999 })];
const expenses: Expense[] = [
  { id: "x1", category: "fuel", amount: 3000, date: "2026-11-06", method: "cash", vehicleId: "v1", litres: 10 },
  { id: "x2", category: "rent", amount: 50000, date: "2026-11-02", method: "bank", accountId: "boc", vendor: "Perera Holdings" },
  { id: "x3", category: "bank_charges", amount: 25, date: "2026-11-10", method: "bank", accountId: "boc", transferId: "t2", note: "Inter-bank transfer fee: Kottawa" },
];
const transfers: MoneyTransfer[] = [
  { id: "t1", kind: "deposit", fromAccountId: "cash", toAccountId: "boc", amount: 15000, date: "2026-11-09", note: "Banked", interbank: false },
  { id: "t2", kind: "withdrawal", fromAccountId: "boc", toAccountId: "sam", amount: 20000, date: "2026-11-10", note: "Kottawa", interbank: true },
  { id: "t3", kind: "other", toAccountId: "boc", amount: 100000, date: "2026-12-01", note: "Owner's capital", interbank: false },
];
const sources = { accounts, payments, expenses, transfers, nameOf: () => "Dilini Fernando", vehicles: [{ id: "v1", reg: "WP CAB-4521" }] };

describe("ledger", () => {
  it("main cash book: opening, student payments in, refunds and cash spending out, transfers, running balance", () => {
    const l = ledger(cash, sources);
    expect(l.map((r) => [r.kind, r.in, r.out, r.balance])).toEqual([
      ["opening", 10000, 0, 10000],
      ["payment", 20000, 0, 30000],
      ["expense", 0, 3000, 27000],
      ["payment", 5000, 0, 32000],
      ["refund", 0, 5000, 27000],
      ["transfer", 0, 15000, 12000],
    ]);
    expect(l[1].title).toBe("Dilini Fernando, Deposit");
    expect(l[5].title).toBe("Deposit to Bank of Ceylon ending 6781");
  });

  it("a bank: its own expenses, transfers in and out, and the Rs 25 fee as a separate entry", () => {
    const l = ledger(boc, sources);
    expect(l.map((r) => [r.kind, r.in, r.out])).toEqual([
      ["opening", 100000, 0],
      ["expense", 0, 50000],
      ["transfer", 15000, 0],
      ["transfer", 0, 20000],
      ["fee", 0, 25],
      ["other", 100000, 0],
    ]);
    expect(l.at(-1)!.balance).toBe(144975);
    expect(ledger(sampath, sources).map((r) => r.title)).toEqual(["Withdrawal from Bank of Ceylon ending 6781"]);
  });

  it("a period: brought forward, money in and out, closing balance", () => {
    const p = ledgerFor(ledger(boc, sources), "2026-11-03", "2026-11-30");
    expect([p.broughtForward, p.moneyIn, p.moneyOut, p.closing, p.rows.length]).toEqual([50000, 15000, 20025, 44975, 3]);
  });

  it("exports the ledger", () => {
    const t = ledgerTable(boc, ledgerFor(ledger(boc, sources), null, null), { school: "Lanka Drive Academy", scope: "All time", generated: new Date("2026-12-02T09:00:00") });
    expect(t.rows[4]).toEqual([{ date: "2026-11-10" }, "Inter-bank transfer fee", "Kottawa", "", 25, 44975]);
    expect(toCsv(t).size).toBeGreaterThan(100);
    expect(toPdf(t, (n) => `Rs ${n}`).size).toBeGreaterThan(1000);
  });
});

describe("record transaction", () => {
  it("deposit, withdrawal and other move money between the right accounts", () => {
    expect(transferFor("deposit", cash, boc)).toEqual({ fromAccountId: "cash", toAccountId: "boc" });
    expect(transferFor("withdrawal", cash, boc)).toEqual({ fromAccountId: "boc", toAccountId: "cash" });
    expect(transferFor("deposit", boc, sampath)).toEqual({ fromAccountId: "sam", toAccountId: "boc" });
    expect(transferFor("withdrawal", boc, cash)).toEqual({ fromAccountId: "boc", toAccountId: "cash" });
    expect(transferFor("other", boc, sampath)).toEqual({ fromAccountId: undefined, toAccountId: "boc" });
  });

  it("checks the accounts, amount, date and the required note", () => {
    const ok = { kind: "deposit" as const, fromAccountId: "cash", toAccountId: "boc", amount: 1000, date: "2026-12-01", note: "Banked", interbank: false };
    expect(checkTransfer(ok, accounts, "2026-12-02")).toBeNull();
    expect(checkTransfer({ ...ok, note: "  " }, accounts, "2026-12-02")?.field).toBe("note");
    expect(checkTransfer({ ...ok, toAccountId: "cash", fromAccountId: "boc" }, accounts, "2026-12-02")?.field).toBe("toAccountId");
    expect(checkTransfer({ ...ok, kind: "withdrawal", fromAccountId: "cash", toAccountId: "boc" }, accounts, "2026-12-02")?.field).toBe("fromAccountId");
    expect(checkTransfer({ ...ok, date: "2026-12-03" }, accounts, "2026-12-02")?.field).toBe("date");
    expect(checkTransfer({ ...ok, kind: "other", fromAccountId: undefined }, accounts, "2026-12-02")).toBeNull();
  });

  it("the fee box is for bank to bank (different banks only); ticked, the Rs 25 fee is its own expense from the sending bank", () => {
    expect(feeApplies({ fromAccountId: "cash", toAccountId: "boc" }, accounts)).toBe(false);
    expect(feeApplies({ fromAccountId: "boc", toAccountId: "sam" }, accounts)).toBe(true);
    // Two accounts with the same bank (however the name was typed): the box shows but can't be ticked.
    const boc3: MoneyAccount = { ...boc2, id: "boc3", bank: "  bank of  ceylon " };
    expect(bankToBank({ fromAccountId: "boc", toAccountId: "boc3" }, [...accounts, boc3])).toBe(true);
    expect(sameBank({ fromAccountId: "boc", toAccountId: "boc3" }, [...accounts, boc3])).toBe(true);
    expect(feeApplies({ fromAccountId: "boc", toAccountId: "boc2" }, accounts)).toBe(false);
    const same = transferOf({ kind: "withdrawal", fromAccountId: "boc", toAccountId: "boc2", amount: 1, date: "2026-12-01", note: "x", interbank: true }, accounts, "a", "b");
    expect(same.transfer.interbank).toBe(false);
    expect(same.fee).toBeUndefined();
    const { transfer, fee } = transferOf({ kind: "withdrawal", fromAccountId: "boc", toAccountId: "sam", amount: 20000, date: "2026-12-01", note: " Kottawa  float ", interbank: true }, accounts, "t9", "f9");
    expect(transfer).toMatchObject({ amount: 20000, interbank: true, note: "Kottawa float" });
    expect(fee).toMatchObject({ id: "f9", category: "bank_charges", amount: 25, accountId: "boc", transferId: "t9" });
    // Same-bank transfer unticked, and cash deposits: no fee.
    expect(transferOf({ kind: "withdrawal", fromAccountId: "boc", toAccountId: "boc2", amount: 1, date: "2026-12-01", note: "x", interbank: false }, accounts, "a", "b").fee).toBeUndefined();
    expect(transferOf({ kind: "deposit", fromAccountId: "cash", toAccountId: "boc", amount: 1, date: "2026-12-01", note: "x", interbank: true }, accounts, "a", "b").fee).toBeUndefined();
  });

  it("names accounts by bank and the last digits", () => {
    expect(accountName(cash)).toBe("Main cash book");
    expect(accountName(boc)).toBe("Bank of Ceylon ending 6781");
  });
});

describe("demo cash book", () => {
  it("no account goes below zero on any day of the month", () => {
    for (const d of [1, 9, 17, 28]) {
      const seed = buildSeed(new Date(2026, 11, d));
      const s = { accounts: seed.accounts!, payments: seed.payments.filter((p) => p.schoolId === "sch-01"), expenses: seed.expenses!, transfers: seed.transfers!, nameOf: () => "x" };
      for (const a of seed.accounts!) expect(Math.min(...ledger(a, s).map((r) => r.balance)), `${a.id} on ${d}`).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("transaction reason and fee", () => {
  it("a listed reason is the note, with any extra detail after it; Other is what was typed", () => {
    expect(transferNote("Cash for fuel", "")).toBe("Cash for fuel");
    expect(transferNote("Cheque deposited", "  slip  20431 ")).toBe("Cheque deposited: slip 20431");
    expect(transferNote(OTHER_REASON, " Sold the old van ")).toBe("Sold the old van");
    expect(transferNote(OTHER_REASON, "  ")).toBe("");
  });

  it("the fee suggested is the latest one used, Rs 25 before any", () => {
    expect(lastFee([])).toBe(INTERBANK_FEE);
    expect(lastFee([{ date: "2026-11-02", amount: 30, transferId: "t1" }, { date: "2026-11-20", amount: 35, parentExpenseId: "e1" }, { date: "2026-12-01", amount: 999 }])).toBe(35);
  });

  it("a fee must be over 0, at most Rs 10,000, in cents", () => {
    expect([25, 32.5, 10000].every(feeOk)).toBe(true);
    expect([0, -5, 10000.01, 25.555, NaN].some(feeOk)).toBe(false);
  });

  it("a ticked transfer logs the fee given, and the fee is not kept on the transfer", () => {
    const { transfer, fee } = transferOf({ kind: "withdrawal", fromAccountId: "boc", toAccountId: "sam", amount: 1000, date: "2026-11-05", note: "x", interbank: true, fee: 40 }, accounts, "t9", "f9");
    expect(fee?.amount).toBe(40);
    expect("fee" in transfer).toBe(false);
  });
});
