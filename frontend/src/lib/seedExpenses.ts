/**
 * Demo expenses for Lanka Drive Academy (sch-01): pay terms, two recorded salary months and the last
 * four months of rent, utilities, fuel per vehicle, maintenance with reasons, insurance and others.
 * Dated from `today`, so the demo always looks current.
 */
import { isoDay } from "./dates";
import { payFor, salaryRunOf, salaryTotals } from "./expenses";
import { INTERBANK_FEE } from "./cashbook";
import type { Expense, MoneyAccount, MoneyTransfer, Payee, SalaryLine, SalaryRun } from "./types";

/** Same small PRNG as the main seed (deterministic per day). */
function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export const SEED_PAYEES: Payee[] = [
  { id: "pay-ins-01", instructorId: "ins-01", name: "Sunil Wickramaratne", role: "Instructor", payType: "basic_lessons", basic: 25000, lessonRate: 500, epf: true, active: true },
  { id: "pay-ins-02", instructorId: "ins-02", name: "Chandani Perera", role: "Instructor", payType: "basic_lessons", basic: 25000, lessonRate: 500, epf: true, active: true },
  { id: "pay-ins-03", instructorId: "ins-03", name: "Ayesha Fernando", role: "Instructor", payType: "basic_lessons", basic: 22000, lessonRate: 450, epf: true, active: true },
  { id: "pay-ins-04", instructorId: "ins-04", name: "Mohamed Imran", role: "Instructor (freelance)", payType: "lessons", basic: 0, lessonRate: 800, epf: false, active: true },
  { id: "pay-staff-01", name: "Nimali Jayawardena", role: "Front desk", payType: "monthly", basic: 38000, lessonRate: 0, epf: true, active: true },
  { id: "pay-staff-02", name: "Somapala Bandara", role: "Yard helper", payType: "monthly", basic: 32000, lessonRate: 0, epf: true, active: true },
];

/** Lessons each instructor taught in the recorded months (the demo calendar only goes back three weeks). */
const PAST_LESSONS: Record<string, [number, number]> = { "ins-01": [38, 2], "ins-02": [44, 3], "ins-03": [31, 1], "ins-04": [27, 2] };

const PETROL = 299; // Rs per litre (92 octane)

export const SEED_CASH = "acc-cash";
const BOC = "acc-boc";
const SAMPATH = "acc-sampath";

export function seedExpenses(today: Date): { expenses: Expense[]; payees: Payee[]; salaryRuns: SalaryRun[]; accounts: MoneyAccount[]; transfers: MoneyTransfer[] } {
  const r = prng(20261202);
  const todayIso = isoDay(today);
  let n = 0;
  const id = () => `exp-${String(++n).padStart(3, "0")}`;
  const expenses: Expense[] = [];
  const day = (monthsBack: number, d: number) => {
    const first = new Date(today.getFullYear(), today.getMonth() - monthsBack, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return isoDay(new Date(first.getFullYear(), first.getMonth(), Math.min(d, last)));
  };
  // Paid by bank or card: from the Bank of Ceylon account unless said otherwise.
  const add = (e: Omit<Expense, "id">) => {
    if (e.date > todayIso) return;
    const x: Expense = { id: id(), ...e, accountId: e.accountId ?? (e.method === "bank" || e.method === "card" ? BOC : undefined) };
    expenses.push(x);
    if (x.interbank) expenses.push({ id: id(), category: "bank_charges", amount: INTERBANK_FEE, date: x.date, method: "bank", accountId: x.accountId, parentExpenseId: x.id, note: `Inter-bank transfer fee · ${x.vendor}` });
  };
  const transfers: MoneyTransfer[] = [];
  const move = (t: Omit<MoneyTransfer, "id" | "interbank"> & { interbank?: boolean }) => {
    if (t.date > todayIso) return;
    const x: MoneyTransfer = { id: `trf-${String(transfers.length + 1).padStart(3, "0")}`, interbank: false, ...t };
    transfers.push(x);
    if (x.interbank) expenses.push({ id: id(), category: "bank_charges", amount: INTERBANK_FEE, date: x.date, method: "bank", accountId: x.fromAccountId, transferId: x.id, note: `Inter-bank transfer fee · ${x.note}` });
  };

  for (let m = 3; m >= 0; m--) {
    const ym = day(m, 1).slice(0, 7).replace("-", "");
    add({ category: "rent", amount: 85000, date: day(m, 1), method: "bank", vendor: "Perera Holdings", reference: `RENT-${ym}`, note: "Nugegoda office and yard" });
    add({ category: "rent", amount: 45000, date: day(m, 2), method: "bank", accountId: SAMPATH, interbank: true, vendor: "Wijesinghe Stores", reference: `KTW-${ym}`, note: "Kottawa branch" });
    // Cash banked twice a month; petty cash drawn once; the Kottawa account topped up from BOC (another bank).
    move({ kind: "deposit", fromAccountId: SEED_CASH, toAccountId: BOC, amount: 75000, date: day(m, 12), note: "Cash collections banked" });
    move({ kind: "deposit", fromAccountId: SEED_CASH, toAccountId: BOC, amount: 40000, date: day(m, 26), note: "Cash collections banked" });
    move({ kind: "withdrawal", fromAccountId: BOC, toAccountId: SEED_CASH, amount: 20000, date: day(m, 16), note: "Petty cash for fuel" });
    move({ kind: "withdrawal", fromAccountId: BOC, toAccountId: SAMPATH, amount: 60000, date: day(m, 1), note: "Kottawa branch rent and bills", interbank: true });
    add({ category: "utilities", amount: 8600 + Math.round(r() * 2400), date: day(m, 10), method: "bank", vendor: "CEB", note: "Electricity" });
    add({ category: "utilities", amount: 1900 + Math.round(r() * 600), date: day(m, 12), method: "cash", vendor: "NWSDB", note: "Water" });
    add({ category: "utilities", amount: 6490, date: day(m, 15), method: "card", vendor: "SLT-Mobitel", note: "Fibre internet and office phone" });
    add({ category: "stationery", amount: 2800 + Math.round(r() * 3700), date: day(m, 18), method: "cash", vendor: "Vijitha Yapa", note: "Learner record books and printing" });
    // Fuel: cars about every five days, the three-wheeler and motorcycle less.
    const fleet: [string, number, number, number][] = [
      ["veh-01", 5, 14, 48000],
      ["veh-02", 5, 16, 31200],
      ["veh-03", 6, 15, 22600],
      ["veh-04", 8, 7, 18400],
      ["veh-05", 9, 4, 9800],
    ];
    for (const [veh, every, litres, odo] of fleet) {
      for (let d = 2 + Math.floor(r() * 3); d <= 28; d += every) {
        const l = Math.round((litres * (0.8 + r() * 0.4)) * 10) / 10;
        const odometer = odo + (3 - m) * 1400 + d * 45;
        add({ category: "fuel", amount: Math.round(l * PETROL), date: day(m, d), method: r() < 0.7 ? "cash" : "card", vehicleId: veh, litres: l, odometer, vendor: "Ceypetco Nugegoda" });
      }
    }
  }

  // Maintenance history, each with its reason.
  add({ category: "maintenance", amount: 18500, date: day(2, 14), method: "cash", vehicleId: "veh-01", reason: "Brake pads replaced", vendor: "AutoMiraj Nugegoda", reference: "AM-55120" });
  add({ category: "maintenance", amount: 7800, date: day(2, 22), method: "cash", vehicleId: "veh-04", reason: "Rear tyre replaced" });
  add({ category: "maintenance", amount: 14500, date: day(1, 6), method: "card", vehicleId: "veh-02", reason: "Full service and oil change (40,000 km)", vendor: "Toyota Lanka Service", reference: "TLS-80431" });
  add({ category: "maintenance", amount: 3200, date: day(1, 19), method: "cash", vehicleId: "veh-05", reason: "Chain and sprocket adjusted" });
  add({ category: "maintenance", amount: 25000, date: isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 3)), method: "cash", vehicleId: "veh-06", reason: "Gearbox repair (advance to garage)", vendor: "Kottawa Auto Engineers" });

  add({ category: "insurance", amount: 18000, date: day(3, 5), method: "bank", vendor: "Sri Lanka Insurance", reference: "FIRE-2231", note: "Office fire and theft cover (annual)" });
  add({ category: "insurance", amount: 52400, date: day(1, 24), method: "bank", vendor: "Ceylinco General", reference: "MV-778104", note: "WP CBK-7720 comprehensive renewal" });
  add({ category: "other", amount: 7500, date: day(1, 3), method: "card", vendor: "Meta", note: "Facebook ads for the new batch" });
  add({ category: "other", amount: 4500, date: day(0, 1), method: "cash", note: "Trial-day tea and refreshments for students" });

  // The two months before last are recorded as paid; last month is left for the demo.
  const salaryRuns: SalaryRun[] = [];
  for (const m of [3, 2]) {
    const month = day(m, 1).slice(0, 7);
    const lines: SalaryLine[] = SEED_PAYEES.map((p) => {
      const [done, noShows] = p.instructorId ? PAST_LESSONS[p.instructorId].map((x) => x - (m === 3 ? 3 : 0)) : [0, 0];
      return { payeeId: p.id, instructorId: p.instructorId, name: p.name, role: p.role, payType: p.payType, lessonRate: p.lessonRate, ...payFor(p, done, noShows) };
    });
    const sheet = { month, lines, totals: salaryTotals(lines) };
    const { run, expenses: paid } = salaryRunOf(sheet, day(m, 31), "bank", `run-${month}`, id, BOC);
    salaryRuns.push(run);
    expenses.push(...paid);
  }

  move({ kind: "other", toAccountId: BOC, amount: 300000, date: day(3, 4), note: "Owner's capital for the new car" });
  const opened = day(3, 1);
  const accounts: MoneyAccount[] = [
    { id: SEED_CASH, kind: "cash", openingBalance: 85000, openingDate: opened, active: true },
    { id: BOC, kind: "bank", bank: "Bank of Ceylon", branch: "Nugegoda", accountNo: "0081 2345 6781", openingBalance: 760000, openingDate: opened, active: true },
    { id: SAMPATH, kind: "bank", bank: "Sampath Bank", branch: "Kottawa", accountNo: "1023 5560 4471", openingBalance: 65000, openingDate: opened, active: true },
  ];
  return { expenses: expenses.sort((a, b) => b.date.localeCompare(a.date)), payees: SEED_PAYEES, salaryRuns: salaryRuns.reverse(), accounts, transfers: transfers.sort((a, b) => b.date.localeCompare(a.date)) };
}
