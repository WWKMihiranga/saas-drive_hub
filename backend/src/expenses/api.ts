/** Expenses: what the school spends, pay terms and monthly salary runs. Public API for other modules. */

export const EXPENSE_CATEGORIES = ['rent', 'utilities', 'stationery', 'fuel', 'maintenance', 'insurance', 'salary', 'bank_charges', 'other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_METHODS = ['cash', 'bank', 'card', 'cheque'] as const;
export type ExpenseMethod = (typeof EXPENSE_METHODS)[number];

/** Field names match the frontend's Expense type. Amounts are JSON numbers, dates yyyy-mm-dd. */
export interface ExpenseView {
  id: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  method: ExpenseMethod;
  vehicleId: string | null;
  reason: string | null;
  litres: number | null;
  odometer: number | null;
  vendor: string | null;
  reference: string | null;
  note: string | null;
  salaryRunId: string | null;
  payeeId: string | null;
  /** The bank account it was paid from (null: the main cash book). */
  accountId: string | null;
  /** Paid by transfer to another bank: a separate Rs 25 fee expense goes with it. */
  interbank: boolean;
  /** A Rs 25 inter-bank fee: the transfer or expense that caused it. */
  transferId: string | null;
  parentExpenseId: string | null;
}

/** The usual fee for a transfer between different banks (CEFTS), logged as its own bank-charges expense. The school can enter the bank's actual charge. */
export const INTERBANK_FEE = 25;

export const TRANSFER_KINDS = ['deposit', 'withdrawal', 'other'] as const;
export type TransferKind = (typeof TRANSFER_KINDS)[number];

/** The main cash book (one per school) or a bank account. Matches the frontend's MoneyAccount. */
export interface MoneyAccountView {
  id: string;
  kind: 'cash' | 'bank';
  bank: string | null;
  branch: string | null;
  accountNo: string | null;
  openingBalance: number;
  openingDate: string | null;
  active: boolean;
}

/** Money moved between the school's accounts, or brought in from outside ("other"). */
export interface TransferView {
  id: string;
  kind: TransferKind;
  fromAccountId: string | null;
  toAccountId: string;
  amount: number;
  date: string;
  note: string;
  interbank: boolean;
}

/** Someone the school pays, and how. Matches the frontend's Payee type. */
export interface PayeeView {
  id: string;
  instructorId: string | null;
  name: string;
  role: string;
  payType: string;
  basic: number;
  lessonRate: number;
  epf: boolean;
  active: boolean;
}

/** One person's pay for a month. */
export interface SalaryLine {
  payeeId: string;
  instructorId: string | null;
  name: string;
  role: string;
  payType: string;
  basic: number;
  lessonRate: number;
  lessons: number;
  noShows: number;
  lessonPay: number;
  gross: number;
  employeeEpf: number;
  employerEpf: number;
  etf: number;
  net: number;
  cost: number;
}

export interface SalaryTotals {
  gross: number;
  employeeEpf: number;
  employerEpf: number;
  etf: number;
  net: number;
  cost: number;
}

/** A month recorded as paid. `month` is yyyy-mm. */
export interface SalaryRunView extends SalaryTotals {
  id: string;
  month: string;
  paidOn: string;
  method: ExpenseMethod;
  /** Paid from this bank account (null: the main cash book). */
  accountId: string | null;
  lines: SalaryLine[];
}

/** What the school portal shows the owner and accountant. */
export interface SchoolExpenses {
  expenses: ExpenseView[];
  payees: PayeeView[];
  salaryRuns: SalaryRunView[];
  accounts: MoneyAccountView[];
  transfers: TransferView[];
}

export abstract class Expenses {
  abstract ofSchool(schoolId: string): Promise<SchoolExpenses>;
}
