import { Injectable } from '@nestjs/common';
import { LocalDate, YearMonth } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { Db } from '../../shared/persistence/db.js';
import { decimalFromDb, localDateFromDb } from '../../shared/persistence/types.js';
import { uuidv7 } from '../../shared/persistence/uuid.js';
import { AppClock, BusinessZone } from '../../shared/time/time.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { BusinessRuleException, ConflictException, InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { Roles, type CurrentUser } from '../../shared/security/current-user.js';
import { Money, squash } from '../../shared/domain/domain.js';
import { Fleet } from '../../fleet/api.js';
import { InstructorDirectory } from '../../instructors/api.js';
import { Calendar } from '../../scheduling/api.js';
import { EXPENSE_CATEGORIES, EXPENSE_METHODS, Expenses, type ExpenseCategory, type ExpenseMethod, type ExpenseView, type PayeeView, type SalaryLine, type SalaryRunView, type SalaryTotals, type SchoolExpenses } from '../api.js';
import { PAY_TYPES, payFor, type PayType } from '../payroll.js';

/** An expense as the office enters it, checked by ExpensesService before it is stored. */
export interface ExpenseInput {
  category: ExpenseCategory | null;
  amount: Decimal | null;
  date: LocalDate | null;
  method: ExpenseMethod | null;
  vehicleId: string | null;
  reason: string | null;
  litres: Decimal | null;
  odometer: number | null;
  vendor: string | null;
  reference: string | null;
  note: string | null;
}

export interface PayeeInput {
  instructorId: string | null;
  name: string | null;
  role: string | null;
  payType: PayType | null;
  basic: Decimal | null;
  lessonRate: Decimal | null;
  epf: boolean | null;
  active: boolean | null;
}

/** A salary sheet: the month's lines, worked out from pay terms and the calendar, or as recorded. */
export interface SalarySheet {
  month: string;
  lines: SalaryLine[];
  totals: SalaryTotals;
  run: SalaryRunView | null;
}

type Row = Record<string, unknown>;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MAX_AMOUNT = new Decimal('100000000');
const EXPENSE_COLUMNS = 'id, category, amount, spent_on, method, vehicle_id, reason, litres, odometer, vendor, reference, note, salary_run_id, payee_id';
const PAYEE_COLUMNS = 'id, instructor_id, name, role, pay_type, basic, lesson_rate, epf, active';
const RUN_COLUMNS = 'id, month, paid_on, method, gross, employee_epf, employer_epf, etf, net, lines';

const str = (v: unknown) => (v == null ? null : String(v));
const money = (v: unknown) => Money.forJson(decimalFromDb(v)) ?? 0;
const n = (d: Decimal) => Money.forJson(d) ?? 0;

function expenseJson(r: Row): ExpenseView {
  return {
    id: String(r.id),
    category: r.category as ExpenseCategory,
    amount: money(r.amount),
    date: localDateFromDb(r.spent_on)!.toString(),
    method: r.method as ExpenseMethod,
    vehicleId: str(r.vehicle_id),
    reason: str(r.reason),
    litres: r.litres == null ? null : money(r.litres),
    odometer: r.odometer == null ? null : Number(r.odometer),
    vendor: str(r.vendor),
    reference: str(r.reference),
    note: str(r.note),
    salaryRunId: str(r.salary_run_id),
    payeeId: str(r.payee_id),
  };
}

function payeeJson(r: Row): PayeeView {
  return { id: String(r.id), instructorId: str(r.instructor_id), name: String(r.name), role: String(r.role), payType: String(r.pay_type), basic: money(r.basic), lessonRate: money(r.lesson_rate), epf: r.epf === true, active: r.active === true };
}

function runJson(r: Row): SalaryRunView {
  const lines = (typeof r.lines === 'string' ? JSON.parse(r.lines) : r.lines) as SalaryLine[];
  return {
    id: String(r.id),
    month: localDateFromDb(r.month)!.toString().slice(0, 7),
    paidOn: localDateFromDb(r.paid_on)!.toString(),
    method: r.method as ExpenseMethod,
    gross: money(r.gross),
    employeeEpf: money(r.employee_epf),
    employerEpf: money(r.employer_epf),
    etf: money(r.etf),
    net: money(r.net),
    cost: lines.reduce((s, l) => s.plus(l.cost), new Decimal(0)).toNumber(),
    lines,
  };
}

function totalsOf(lines: SalaryLine[]): SalaryTotals {
  const sum = (k: keyof SalaryTotals) => n(lines.reduce((s, l) => s.plus(l[k]), new Decimal(0)));
  return { gross: sum('gross'), employeeEpf: sum('employeeEpf'), employerEpf: sum('employerEpf'), etf: sum('etf'), net: sum('net'), cost: sum('cost') };
}

/** Free text: squashed, null when blank, `field` error when longer than `max`. */
function text(field: string, v: string | null, max: number, label: string): string | null {
  const t = v == null ? '' : squash(v);
  if (t.length > max) throw new InvalidParameterException(field, `Keep the ${label} to ${max} characters.`);
  return t === '' ? null : t;
}

@Injectable()
export class ExpensesService extends Expenses {
  constructor(
    private readonly db: Db,
    private readonly fleet: Fleet,
    private readonly instructors: InstructorDirectory,
    private readonly calendar: Calendar,
    private readonly audit: AuditTrail,
    private readonly clock: AppClock,
    private readonly zone: BusinessZone,
  ) {
    super();
  }

  async ofSchool(schoolId: string): Promise<SchoolExpenses> {
    return this.db.tx(
      async () => ({
        expenses: (await this.db.query<Row>(`SELECT ${EXPENSE_COLUMNS} FROM expense WHERE school_id = ?::uuid ORDER BY spent_on DESC, created_at DESC`, [schoolId])).map(expenseJson),
        payees: (await this.db.query<Row>(`SELECT ${PAYEE_COLUMNS} FROM payee WHERE school_id = ?::uuid ORDER BY active DESC, created_at, id`, [schoolId])).map(payeeJson),
        salaryRuns: (await this.db.query<Row>(`SELECT ${RUN_COLUMNS} FROM salary_run WHERE school_id = ?::uuid ORDER BY month DESC`, [schoolId])).map(runJson),
      }),
      { readOnly: true },
    );
  }

  private today() {
    return this.zone.dateOf(this.clock.instant());
  }

  // ---- Expenses ----

  /** Expenses page "Add expense"; front desk may log fuel only (they don't see the school's costs). */
  async create(user: CurrentUser, schoolId: string, input: ExpenseInput): Promise<ExpenseView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, input.category === 'fuel' ? Roles.OFFICE : Roles.MONEY);
      const e = await this.checked(schoolId, input);
      const id = uuidv7();
      const now = this.clock.instant();
      await this.db.update(
        `INSERT INTO expense (id, school_id, category, amount, spent_on, method, vehicle_id, reason, litres, odometer, vendor, reference, note, created_by, created_at, updated_at)
         VALUES (?::uuid, ?::uuid, ?, ?, ?, ?, ?::uuid, ?, ?, ?, ?, ?, ?, ?::uuid, ?, ?)`,
        [id, schoolId, e.category, e.amount, e.date, e.method, e.vehicleId, e.reason, e.litres, e.odometer, e.vendor, e.reference, e.note, user.userId, now, now],
      );
      await this.audit.record('expense.create', 'expense', id, schoolId, { category: e.category, amount: e.amount!.toFixed() });
      return this.expense(schoolId, id);
    });
  }

  async update(user: CurrentUser, schoolId: string, expenseId: string, input: ExpenseInput): Promise<ExpenseView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.MONEY);
      await this.editable(schoolId, expenseId);
      const e = await this.checked(schoolId, input);
      await this.db.update(
        `UPDATE expense SET category = ?, amount = ?, spent_on = ?, method = ?, vehicle_id = ?::uuid, reason = ?, litres = ?, odometer = ?, vendor = ?, reference = ?, note = ?, updated_at = ?, version = version + 1
         WHERE id = ?::uuid`,
        [e.category, e.amount, e.date, e.method, e.vehicleId, e.reason, e.litres, e.odometer, e.vendor, e.reference, e.note, this.clock.instant(), expenseId],
      );
      await this.audit.record('expense.update', 'expense', expenseId, schoolId, { category: e.category, amount: e.amount!.toFixed() });
      return this.expense(schoolId, expenseId);
    });
  }

  async remove(user: CurrentUser, schoolId: string, expenseId: string): Promise<void> {
    await this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.MONEY);
      const e = await this.editable(schoolId, expenseId);
      await this.db.update('DELETE FROM expense WHERE id = ?::uuid', [expenseId]);
      await this.audit.record('expense.delete', 'expense', expenseId, schoolId, { category: e.category, amount: String(e.amount) });
    });
  }

  private async expense(schoolId: string, id: string): Promise<ExpenseView> {
    const [r] = await this.db.query<Row>(`SELECT ${EXPENSE_COLUMNS} FROM expense WHERE id = ?::uuid AND school_id = ?::uuid`, [id, schoolId]);
    if (!r) throw new NotFoundException('expense', id);
    return expenseJson(r);
  }

  /** Salary-run lines change only with their run (undo the run and record it again). */
  private async editable(schoolId: string, id: string): Promise<ExpenseView> {
    const e = await this.expense(schoolId, id);
    if (e.salaryRunId != null) throw new ConflictException('salary-run-expense', 'This is part of a salary run. Undo the run on the Salaries tab to change it.');
    return e;
  }

  private async checked(schoolId: string, d: ExpenseInput): Promise<ExpenseInput> {
    if (d.category == null) throw new InvalidParameterException('category', 'Choose a category.');
    if (d.amount == null || d.amount.lte(0)) throw new InvalidParameterException('amount', 'Enter the amount paid.');
    if (d.amount.gte(MAX_AMOUNT) || d.amount.decimalPlaces() > 2) throw new InvalidParameterException('amount', 'Check the amount.');
    const today = this.today();
    if (d.date == null) throw new InvalidParameterException('date', 'Enter the date it was paid.');
    if (d.date.isAfter(today)) throw new InvalidParameterException('date', "The date can't be in the future.");
    if (d.date.isBefore(today.minusYears(3))) throw new InvalidParameterException('date', 'Check the date.');
    if (d.method == null) throw new InvalidParameterException('method', 'Choose how it was paid.');
    const vehicular = d.category === 'fuel' || d.category === 'maintenance';
    let vehicleId: string | null = null;
    if (vehicular) {
      const v = d.vehicleId == null ? null : await this.fleet.byId(d.vehicleId);
      if (v == null || v.schoolId !== schoolId) throw new InvalidParameterException('vehicleId', 'Choose the vehicle.');
      vehicleId = v.id;
    }
    const reason = text('reason', d.reason, 200, 'reason');
    if (d.category === 'maintenance' && (reason == null || reason.length < 3)) throw new InvalidParameterException('reason', 'Say what the maintenance was for, e.g. "Brake pads replaced".');
    let litres: Decimal | null = null;
    let odometer: number | null = null;
    if (d.category === 'fuel') {
      if (d.litres != null && (d.litres.lte(0) || d.litres.gte(1000) || d.litres.decimalPlaces() > 2)) throw new InvalidParameterException('litres', 'Check the litres.');
      if (d.odometer != null && (d.odometer < 0 || d.odometer > 9_999_999)) throw new InvalidParameterException('odometer', 'Check the odometer reading.');
      litres = d.litres;
      odometer = d.odometer;
    }
    const note = text('note', d.note, 300, 'note');
    if (d.category === 'other' && note == null) throw new InvalidParameterException('note', 'Say what it was for.');
    return {
      category: d.category,
      amount: d.amount,
      date: d.date,
      method: d.method,
      vehicleId,
      reason,
      litres,
      odometer,
      vendor: text('vendor', d.vendor, 80, 'paid to name'),
      reference: text('reference', d.reference, 60, 'receipt number'),
      note,
    };
  }

  // ---- Pay terms ----

  async createPayee(user: CurrentUser, schoolId: string, input: PayeeInput): Promise<PayeeView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.MONEY);
      const p = await this.checkedPayee(schoolId, input, null);
      const id = uuidv7();
      const now = this.clock.instant();
      await this.db.update(
        `INSERT INTO payee (id, school_id, instructor_id, name, role, pay_type, basic, lesson_rate, epf, active, created_at, updated_at)
         VALUES (?::uuid, ?::uuid, ?::uuid, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, schoolId, p.instructorId, p.name, p.role, p.payType, p.basic, p.lessonRate, p.epf, p.active, now, now],
      );
      await this.audit.record('payee.create', 'payee', id, schoolId, { payType: p.payType });
      return this.payee(schoolId, id);
    });
  }

  async updatePayee(user: CurrentUser, schoolId: string, payeeId: string, input: PayeeInput): Promise<PayeeView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.MONEY);
      const current = await this.payee(schoolId, payeeId);
      // The person stays the same; only how they're paid changes.
      const p = await this.checkedPayee(schoolId, { ...input, instructorId: current.instructorId }, payeeId);
      await this.db.update(
        `UPDATE payee SET name = ?, role = ?, pay_type = ?, basic = ?, lesson_rate = ?, epf = ?, active = ?, updated_at = ?, version = version + 1 WHERE id = ?::uuid`,
        [p.name, p.role, p.payType, p.basic, p.lessonRate, p.epf, p.active, this.clock.instant(), payeeId],
      );
      await this.audit.record('payee.update', 'payee', payeeId, schoolId, { payType: p.payType });
      return this.payee(schoolId, payeeId);
    });
  }

  private async payee(schoolId: string, id: string): Promise<PayeeView> {
    const [r] = await this.db.query<Row>(`SELECT ${PAYEE_COLUMNS} FROM payee WHERE id = ?::uuid AND school_id = ?::uuid`, [id, schoolId]);
    if (!r) throw new NotFoundException('payee', id);
    return payeeJson(r);
  }

  private async checkedPayee(schoolId: string, d: PayeeInput, payeeId: string | null) {
    let name = text('name', d.name, 80, 'name');
    let role = text('role', d.role, 40, 'role');
    if (d.instructorId != null) {
      const i = await this.instructors.byId(d.instructorId);
      if (i == null || i.schoolId !== schoolId) throw new InvalidParameterException('instructorId', 'Choose one of your instructors.');
      const taken = await this.db.query<Row>('SELECT id FROM payee WHERE school_id = ?::uuid AND instructor_id = ?::uuid AND id <> ?::uuid', [schoolId, i.id, payeeId ?? '00000000-0000-0000-0000-000000000000']);
      if (taken.length > 0) throw new ConflictException('duplicate-payee', `${i.name} already has pay terms. Edit those instead.`);
      name = i.name;
      role = role ?? 'Instructor';
    }
    if (name == null) throw new InvalidParameterException('name', "Enter the person's name.");
    if (role == null) throw new InvalidParameterException('role', 'Enter their job, e.g. Front desk.');
    if (d.payType == null) throw new InvalidParameterException('payType', 'Choose how they are paid.');
    if (d.payType !== 'monthly' && d.instructorId == null) throw new InvalidParameterException('payType', 'Only instructors can be paid by the lesson.');
    const basic = d.payType === 'lessons' ? new Decimal(0) : (d.basic ?? new Decimal(0));
    const lessonRate = d.payType === 'monthly' ? new Decimal(0) : (d.lessonRate ?? new Decimal(0));
    if (d.payType !== 'lessons' && (basic.lte(0) || basic.gte(MAX_AMOUNT) || basic.decimalPlaces() > 2)) throw new InvalidParameterException('basic', d.payType === 'monthly' ? 'Enter the monthly salary.' : 'Enter the basic salary.');
    if (d.payType !== 'monthly' && (lessonRate.lte(0) || lessonRate.gte(new Decimal(100000)) || lessonRate.decimalPlaces() > 2)) throw new InvalidParameterException('lessonRate', 'Enter the pay for each lesson.');
    return { instructorId: d.instructorId, name, role, payType: d.payType, basic, lessonRate, epf: d.payType === 'lessons' ? false : d.epf !== false, active: d.active !== false };
  }

  // ---- Salaries ----

  private month(text: string | null): LocalDate {
    let ym: YearMonth;
    try {
      ym = YearMonth.parse(String(text));
    } catch {
      throw new InvalidParameterException('month', 'Choose the month, e.g. 2026-11.');
    }
    const first = ym.atDay(1);
    const today = this.today();
    if (first.isAfter(today)) throw new InvalidParameterException('month', "That month hasn't started yet.");
    if (first.isBefore(today.minusYears(3))) throw new InvalidParameterException('month', 'Check the month.');
    return first;
  }

  /** Salaries tab: the month's sheet; once recorded, what was paid. */
  async sheet(user: CurrentUser, schoolId: string, monthText: string | null): Promise<SalarySheet> {
    user.requireSchool(schoolId, Roles.MONEY);
    const first = this.month(monthText);
    return this.db.tx(async () => {
      const run = await this.run(schoolId, first);
      const lines = run ? run.lines : await this.lines(schoolId, first);
      return { month: first.toString().slice(0, 7), lines, totals: run ?? totalsOf(lines), run };
    }, { readOnly: true });
  }

  private async run(schoolId: string, first: LocalDate): Promise<SalaryRunView | null> {
    const [r] = await this.db.query<Row>(`SELECT ${RUN_COLUMNS} FROM salary_run WHERE school_id = ?::uuid AND month = ?`, [schoolId, first]);
    return r ? runJson(r) : null;
  }

  /** Active pay terms, with each instructor's completed and no-show lessons in the month. */
  private async lines(schoolId: string, first: LocalDate): Promise<SalaryLine[]> {
    const payees = (await this.db.query<Row>(`SELECT ${PAYEE_COLUMNS} FROM payee WHERE school_id = ?::uuid AND active ORDER BY created_at, id`, [schoolId])).map(payeeJson);
    const from = first.atStartOfDay(this.zone.id).toInstant();
    const to = first.plusMonths(1).atStartOfDay(this.zone.id).toInstant();
    const lessons = (await this.calendar.ofSchool(schoolId, from, to)).filter((e) => e.type === 'lesson' && e.instructorId != null);
    const names = new Map((await this.instructors.ofSchool(schoolId)).map((i) => [i.id, i.name]));
    return payees.map((p) => {
      const mine = p.instructorId == null ? [] : lessons.filter((e) => e.instructorId === p.instructorId);
      const pay = payFor({ payType: p.payType as PayType, basic: new Decimal(p.basic), lessonRate: new Decimal(p.lessonRate), epf: p.epf }, mine.filter((e) => e.status === 'completed').length, mine.filter((e) => e.status === 'no_show').length);
      return {
        payeeId: p.id,
        instructorId: p.instructorId,
        name: (p.instructorId && names.get(p.instructorId)) || p.name,
        role: p.role,
        payType: p.payType,
        basic: n(pay.basic),
        lessonRate: p.payType === 'monthly' ? 0 : p.lessonRate,
        lessons: pay.lessons,
        noShows: pay.noShows,
        lessonPay: n(pay.lessonPay),
        gross: n(pay.gross),
        employeeEpf: n(pay.employeeEpf),
        employerEpf: n(pay.employerEpf),
        etf: n(pay.etf),
        net: n(pay.net),
        cost: n(pay.cost),
      };
    });
  }

  /**
   * "Record as paid": stores the month's sheet and adds the salary expenses: one per person (gross)
   * and one for the employer's EPF 12% + ETF 3%.
   */
  async record(user: CurrentUser, schoolId: string, monthText: string | null, paidOn: LocalDate | null, method: ExpenseMethod | null): Promise<SalaryRunView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.MONEY);
      const first = this.month(monthText);
      const today = this.today();
      if (paidOn == null) throw new InvalidParameterException('paidOn', 'Enter the date salaries were paid.');
      if (paidOn.isBefore(first) || paidOn.isAfter(today)) throw new InvalidParameterException('paidOn', `Choose a date from ${first.toString()} to today.`);
      if (method == null) throw new InvalidParameterException('method', 'Choose how salaries were paid.');
      await this.db.query('SELECT id FROM school WHERE id = ?::uuid FOR UPDATE', [schoolId]);
      if (await this.run(schoolId, first)) throw new ConflictException('already-recorded', 'Salaries for this month are already recorded. Undo that run to record it again.');
      const lines = (await this.lines(schoolId, first)).filter((l) => l.gross > 0);
      if (lines.length === 0) throw new BusinessRuleException('nothing-to-pay', 'No one has pay for this month. Add pay terms first.');
      const t = totalsOf(lines);
      const id = uuidv7();
      const now = this.clock.instant();
      await this.db.update(
        `INSERT INTO salary_run (id, school_id, month, paid_on, method, gross, employee_epf, employer_epf, etf, net, lines, created_by, created_at)
         VALUES (?::uuid, ?::uuid, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::uuid, ?)`,
        [id, schoolId, first, paidOn, method, t.gross, t.employeeEpf, t.employerEpf, t.etf, t.net, JSON.stringify(lines), user.userId, now],
      );
      const label = `${MONTHS[first.monthValue() - 1]} ${first.year()}`;
      const insert = (amount: number, vendor: string, note: string, payeeId: string | null) =>
        this.db.update(
          `INSERT INTO expense (id, school_id, category, amount, spent_on, method, vendor, note, salary_run_id, payee_id, created_by, created_at, updated_at)
           VALUES (?::uuid, ?::uuid, 'salary', ?, ?, ?, ?, ?, ?::uuid, ?::uuid, ?::uuid, ?, ?)`,
          [uuidv7(), schoolId, amount, paidOn, method, vendor.slice(0, 80), note.slice(0, 300), id, payeeId, user.userId, now, now],
        );
      for (const l of lines) await insert(l.gross, l.name, `${label} salary (${l.role})`, l.payeeId);
      const employer = n(new Decimal(t.employerEpf).plus(t.etf));
      if (employer > 0) await insert(employer, 'EPF / ETF', `${label} employer EPF 12% and ETF 3%`, null);
      await this.audit.record('salary.record', 'salary_run', id, schoolId, { month: first.toString(), gross: t.gross });
      return (await this.run(schoolId, first))!;
    });
  }

  /** Undo a recorded month (a mistake): the run and its salary expenses go. */
  async undo(user: CurrentUser, schoolId: string, runId: string): Promise<void> {
    await this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.MONEY);
      const deleted = await this.db.update('DELETE FROM salary_run WHERE id = ?::uuid AND school_id = ?::uuid', [runId, schoolId]);
      if (deleted === 0) throw new NotFoundException('salary run', runId);
      await this.audit.record('salary.undo', 'salary_run', runId, schoolId, {});
    });
  }
}
