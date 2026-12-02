/**
 * Monthly pay for one person, Sri Lankan practice:
 *   gross        = basic + lessons taught x lesson rate (no-shows are paid: the instructor turned up)
 *   EPF employee = 8% of gross, deducted from pay
 *   EPF employer = 12% of gross, ETF = 3% of gross: the school's cost on top of gross
 * EPF/ETF are on total monthly earnings and don't apply to freelance (per-lesson only) instructors.
 */
import { Decimal } from 'decimal.js';

export const EPF_EMPLOYEE_PERCENT = 8;
export const EPF_EMPLOYER_PERCENT = 12;
export const ETF_PERCENT = 3;
/** National minimum monthly wage from 1 January 2026 (Act No. 3 of 2016, as amended). */
export const MINIMUM_MONTHLY_WAGE = 30_000;

export const PAY_TYPES = ['basic_lessons', 'lessons', 'monthly'] as const;
export type PayType = (typeof PAY_TYPES)[number];

export interface PayTerms {
  payType: PayType;
  basic: Decimal;
  lessonRate: Decimal;
  epf: boolean;
}

export interface Pay {
  basic: Decimal;
  lessons: number;
  noShows: number;
  lessonPay: Decimal;
  gross: Decimal;
  employeeEpf: Decimal;
  employerEpf: Decimal;
  etf: Decimal;
  /** What the person takes home. */
  net: Decimal;
  /** What the month costs the school: gross + employer EPF + ETF. */
  cost: Decimal;
}

const pct = (amount: Decimal, percent: number) => amount.times(percent).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** `completed` lessons and `noShows` (both paid) in the month. */
export function payFor(terms: PayTerms, completed: number, noShows: number): Pay {
  const basic = terms.payType === 'lessons' ? new Decimal(0) : terms.basic;
  const taught = terms.payType === 'monthly' ? 0 : completed + noShows;
  const lessonPay = terms.payType === 'monthly' ? new Decimal(0) : terms.lessonRate.times(taught);
  const gross = basic.plus(lessonPay);
  const epf = terms.epf && terms.payType !== 'lessons';
  const employeeEpf = epf ? pct(gross, EPF_EMPLOYEE_PERCENT) : new Decimal(0);
  const employerEpf = epf ? pct(gross, EPF_EMPLOYER_PERCENT) : new Decimal(0);
  const etf = epf ? pct(gross, ETF_PERCENT) : new Decimal(0);
  return {
    basic,
    lessons: terms.payType === 'monthly' ? 0 : completed,
    noShows: terms.payType === 'monthly' ? 0 : noShows,
    lessonPay,
    gross,
    employeeEpf,
    employerEpf,
    etf,
    net: gross.minus(employeeEpf),
    cost: gross.plus(employerEpf).plus(etf),
  };
}
