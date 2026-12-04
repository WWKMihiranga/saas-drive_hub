import { Controller, Delete, Get, HttpCode, Put, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Post } from '../../shared/web/routing.js';
import { currentUser, noStore } from '../../shared/web/http.js';
import { F, pathUuid, queryString, readBody } from '../../shared/web/input.js';
import { EXPENSE_CATEGORIES, EXPENSE_METHODS, TRANSFER_KINDS } from '../api.js';
import { PAY_TYPES } from '../payroll.js';
import { ExpensesService } from './expenses.service.js';

const EXPENSE_BODY = {
  category: F.enumOf(EXPENSE_CATEGORIES),
  amount: F.decimal(),
  date: F.localDate(),
  method: F.enumOf(EXPENSE_METHODS),
  vehicleId: F.uuid(),
  reason: F.string(),
  litres: F.decimal(),
  odometer: F.integer(),
  vendor: F.string(),
  reference: F.string(),
  note: F.string(),
  accountId: F.uuid(),
  interbank: F.booleanObj(),
  fee: F.decimal(),
};

const ACCOUNT_BODY = {
  bank: F.string(),
  branch: F.string(),
  accountNo: F.string(),
  openingBalance: F.decimal(),
  openingDate: F.localDate(),
  active: F.booleanObj(),
};

const TRANSFER_BODY = {
  kind: F.enumOf(TRANSFER_KINDS),
  fromAccountId: F.uuid(),
  toAccountId: F.uuid(),
  amount: F.decimal(),
  date: F.localDate(),
  note: F.string(),
  interbank: F.booleanObj(),
  fee: F.decimal(),
};

const PAYEE_BODY = {
  instructorId: F.uuid(),
  name: F.string(),
  role: F.string(),
  payType: F.enumOf(PAY_TYPES),
  basic: F.decimal(),
  lessonRate: F.decimal(),
  epf: F.booleanObj(),
  active: F.booleanObj(),
};

@Controller()
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  /** Add an expense (owner and accountant; front desk may log fuel) */
  @Post('schools/:schoolId/expenses')
  @HttpCode(201)
  async create(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, EXPENSE_BODY);
    return this.expenses.create(currentUser(), schoolId, body);
  }

  /** Edit an expense (owner and accountant) */
  @Put('schools/:schoolId/expenses/:expenseId')
  async update(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const expenseId = pathUuid(req, 'expenseId');
    const body = readBody(req, EXPENSE_BODY);
    return this.expenses.update(currentUser(), schoolId, expenseId, body);
  }

  /** Delete an expense entered by mistake (owner and accountant) */
  @Delete('schools/:schoolId/expenses/:expenseId')
  @HttpCode(204)
  async remove(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const expenseId = pathUuid(req, 'expenseId');
    await this.expenses.remove(currentUser(), schoolId, expenseId);
  }

  /** Add someone to the payroll with their pay terms (owner and accountant) */
  @Post('schools/:schoolId/payees')
  @HttpCode(201)
  async createPayee(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, PAYEE_BODY);
    return this.expenses.createPayee(currentUser(), schoolId, body);
  }

  /** Change someone's pay terms, or take them off the payroll (owner and accountant) */
  @Put('schools/:schoolId/payees/:payeeId')
  async updatePayee(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const payeeId = pathUuid(req, 'payeeId');
    const body = readBody(req, PAYEE_BODY);
    return this.expenses.updatePayee(currentUser(), schoolId, payeeId, body);
  }

  /** A month's salary sheet: lessons from the calendar, EPF and ETF (owner and accountant) */
  @Get('schools/:schoolId/salaries')
  async sheet(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const schoolId = pathUuid(req, 'schoolId');
    const sheet = await this.expenses.sheet(currentUser(), schoolId, queryString(req, 'month'));
    noStore(res);
    return sheet;
  }

  /** Record a month's salaries as paid; adds the salary expenses (owner and accountant) */
  @Post('schools/:schoolId/salaries')
  @HttpCode(201)
  async record(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, { month: F.string(), paidOn: F.localDate(), method: F.enumOf(EXPENSE_METHODS), accountId: F.uuid() });
    return this.expenses.record(currentUser(), schoolId, body.month, body.paidOn, body.method, body.accountId);
  }

  /** Undo a recorded salary month and its expenses (owner and accountant) */
  @Delete('schools/:schoolId/salaries/:runId')
  @HttpCode(204)
  async undo(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const runId = pathUuid(req, 'runId');
    await this.expenses.undo(currentUser(), schoolId, runId);
  }

  /** Add a bank account to the cash book (owner and accountant) */
  @Post('schools/:schoolId/accounts')
  @HttpCode(201)
  async createAccount(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, ACCOUNT_BODY);
    return this.expenses.createAccount(currentUser(), schoolId, body);
  }

  /** Edit or close a bank account, or set the main cash book's opening balance (owner and accountant) */
  @Put('schools/:schoolId/accounts/:accountId')
  async updateAccount(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const accountId = pathUuid(req, 'accountId');
    const body = readBody(req, ACCOUNT_BODY);
    return this.expenses.updateAccount(currentUser(), schoolId, accountId, body);
  }

  /** Record a deposit, withdrawal or other money in; logs the inter-bank fee separately (owner and accountant) */
  @Post('schools/:schoolId/transfers')
  @HttpCode(201)
  async recordTransfer(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, TRANSFER_BODY);
    return this.expenses.recordTransfer(currentUser(), schoolId, body);
  }

  /** Delete a transaction entered by mistake, with its inter-bank fee (owner and accountant) */
  @Delete('schools/:schoolId/transfers/:transferId')
  @HttpCode(204)
  async removeTransfer(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const transferId = pathUuid(req, 'transferId');
    await this.expenses.removeTransfer(currentUser(), schoolId, transferId);
  }
}
