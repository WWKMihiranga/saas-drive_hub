import { describe, expect, it } from "vitest";
import { filterPayments, paymentTotals, paymentsTable, periodRange, sortPayments } from "./payments";
import { crc32, toCsv, toPdf, toXlsx, zip } from "./export";
import type { Payment } from "./types";

const now = new Date("2026-11-16T09:00:00");
const pay = (id: string, over: Partial<Payment>): Payment => ({ id, enrolmentId: "e", schoolId: "s", studentId: "s1", amount: 1000, method: "cash", date: "2026-11-10T10:00:00", status: "paid", ref: "PH-1", label: "Deposit", ...over });
const rows = [
  pay("a", { studentId: "s1", amount: 5000, method: "cash", date: "2026-11-02T10:00:00" }),
  pay("b", { studentId: "s2", amount: 12000, method: "bank", date: "2026-10-20T10:00:00" }),
  pay("c", { studentId: "s3", amount: 8000, status: "due", method: "card", date: "2026-11-30T00:00:00", ref: "—", label: "Balance" }),
  pay("d", { studentId: "s2", amount: 3000, status: "overdue", date: "2026-11-01T00:00:00", ref: "—", label: "Instalment 2" }),
];
const names: Record<string, string> = { s1: "Dilini Fernando", s2: "Arun Selvaraj", s3: "Chamodi Herath" };
const nameOf = (id: string) => names[id];
const method = (p: Payment) => (p.status === "paid" ? p.method : "");
const base = { status: "all" as const, period: "all" as const, method: "" as const, query: "" };

describe("payments page", () => {
  it("periods are whole months, or the next 30 days of what's still to pay", () => {
    expect(periodRange("thisMonth", now)).toEqual(["2026-11-01", "2026-11-30"]);
    expect(periodRange("lastMonth", now)).toEqual(["2026-10-01", "2026-10-31"]);
    expect(filterPayments(rows, { ...base, period: "next30" }, nameOf, now).map((p) => p.id)).toEqual(["c"]);
    expect(filterPayments(rows, { ...base, period: "custom", from: "2026-11-01", to: "2026-11-15" }, nameOf, now).map((p) => p.id)).toEqual(["a", "d"]);
  });

  it("filters by method (paid only), status and student", () => {
    expect(filterPayments(rows, { ...base, method: "bank" }, nameOf, now).map((p) => p.id)).toEqual(["b"]);
    expect(filterPayments(rows, { ...base, method: "card" }, nameOf, now)).toEqual([]); // the due row's method isn't a payment yet
    expect(filterPayments(rows, { ...base, status: "overdue" }, nameOf, now).map((p) => p.id)).toEqual(["d"]);
    expect(filterPayments(rows, { ...base, query: "arun" }, nameOf, now).map((p) => p.id)).toEqual(["b", "d"]);
  });

  it("sorts either way, ties newest first", () => {
    expect(sortPayments(rows, { key: "amount", dir: "desc" }, nameOf, method).map((p) => p.id)).toEqual(["b", "c", "a", "d"]);
    expect(sortPayments(rows, { key: "amount", dir: "asc" }, nameOf, method).map((p) => p.id)).toEqual(["d", "a", "c", "b"]);
    expect(sortPayments(rows, { key: "student", dir: "asc" }, nameOf, method).map((p) => p.id)).toEqual(["d", "b", "c", "a"]);
    expect(sortPayments(rows, { key: "status", dir: "asc" }, nameOf, method)[0].id).toBe("d");
    expect(sortPayments(rows, { key: "date", dir: "asc" }, nameOf, method).map((p) => p.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("totals paid, due and overdue", () => {
    expect(paymentTotals(rows)).toMatchObject({ count: 4, paid: 17000, due: 8000, overdue: 3000 });
  });
});

describe("exports", () => {
  const table = paymentsTable(rows, { school: "Lanka Drive Academy", scope: "All time", nameOf, methodLabel: (p) => (p.status === "paid" ? (p.method === "cash" ? "Cash" : "Bank transfer") : ""), statusLabel: (p) => p.status, generated: now });
  const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

  it("CSV has a header, every row and the totals", async () => {
    const text = new TextDecoder().decode((await bytes(toCsv(table))).slice(3));
    const lines = text.split("\r\n");
    expect(lines[0]).toBe("Student,Item,Date,Method,Reference,Amount (LKR),Status");
    expect(lines[1]).toBe("Dilini Fernando,Deposit,2026-11-02,Cash,PH-1,5000,paid");
    expect(text).toContain("Paid,17000");
  });

  it("Excel is a valid zip with the sheet", async () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const z = await bytes(toXlsx(table));
    expect([...z.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const end = new DataView(z.buffer).getUint16(z.length - 22 + 10, true);
    expect(end).toBe(6); // six parts
    const raw = new TextDecoder().decode(z);
    expect(raw).toContain("Dilini Fernando");
    expect(raw).toContain('numFmtId="164" formatCode="dd mmm yyyy"'); // real dates
    expect(zip([["a.txt", "hi"]]).length).toBe(30 + 5 + 2 + 46 + 5 + 22);
  });

  it("PDF has a correct cross-reference table", async () => {
    const pdf = await bytes(toPdf(table, (n) => `Rs ${n}`));
    const s = Array.from(pdf, (b) => String.fromCharCode(b)).join("");
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    const xrefAt = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(xrefAt, xrefAt + 4)).toBe("xref");
    const offsets = [...s.slice(xrefAt).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(s.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    expect(s).toContain("(Arun Selvaraj)");
  });
});
