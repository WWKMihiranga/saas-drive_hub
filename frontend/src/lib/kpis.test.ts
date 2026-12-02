import { describe, expect, it } from "vitest";
import { activeAt, activeStudentsDelta, collectedDelta, licensedThisQuarter, pctChange } from "./kpis";
import type { Enrolment, Payment } from "./types";

const e = (over: Partial<Enrolment>): Enrolment =>
  ({ id: Math.random().toString(), status: "active", stage: "training", createdAt: "2026-09-01T00:00:00", ...over }) as Enrolment;
const pay = (date: string, amount: number, status: Payment["status"] = "paid"): Payment => ({ id: date + amount, date, amount, status }) as Payment;

describe("kpis", () => {
  const now = new Date("2026-11-17T10:00:00");

  it("percent change, none without a baseline", () => {
    expect(pctChange(12, 10)).toBe(20);
    expect(pctChange(9, 10)).toBe(-10);
    expect(pctChange(5, 0)).toBeUndefined();
  });

  it("counts who was active at a date", () => {
    const list = [
      e({}),
      e({ createdAt: "2026-11-05T00:00:00" }), // joined this month
      e({ status: "completed", stage: "licensed", licensedDate: "2026-11-10" }), // licensed after the 1st: still active then
      e({ status: "completed", stage: "licensed", licensedDate: "2026-10-20" }), // licensed before
    ];
    expect(activeAt(list, new Date("2026-11-01T00:00:00"))).toBe(2);
    expect(activeStudentsDelta(list, now)).toBe(0); // 2 active now vs 2 at the start of the month
  });

  it("compares month-to-date collections with the same days last month", () => {
    const list = [pay("2026-11-03T09:00:00", 12000), pay("2026-10-05T09:00:00", 10000), pay("2026-10-25T09:00:00", 99000), pay("2026-11-04T00:00:00", 5000, "due")];
    expect(collectedDelta(list, now)).toBe(20);
  });

  it("licensed this quarter", () => {
    expect(licensedThisQuarter([e({ stage: "licensed", licensedDate: "2026-10-02" }), e({ stage: "licensed", licensedDate: "2026-09-30" })], now)).toBe(1);
  });
});
