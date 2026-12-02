/** Expenses: what the school spends, pay terms and monthly salary runs. Public API for other modules. */

export const EXPENSE_CATEGORIES = ['rent', 'utilities', 'stationery', 'fuel', 'maintenance', 'insurance', 'salary', 'other'] as const;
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
  lines: SalaryLine[];
}

/** What the school portal shows the owner and accountant. */
export interface SchoolExpenses {
  expenses: ExpenseView[];
  payees: PayeeView[];
  salaryRuns: SalaryRunView[];
}

export abstract class Expenses {
  abstract ofSchool(schoolId: string): Promise<SchoolExpenses>;
}
