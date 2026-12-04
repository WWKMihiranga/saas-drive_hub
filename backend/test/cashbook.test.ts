/** Cash book: bank accounts, deposits, withdrawals, other money in, and the Rs 25 inter-bank fee as its own entry. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalDate, ZoneId } from '@js-joda/core';
import '@js-joda/timezone';
import { FRONT_DESK, id, OWNER, startApp, type TestApp } from './support/app.js';
import { cashBookId } from '../src/expenses/internal/expenses.service.js';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

const LDA = id('sch-01');
const base = `/api/v1/schools/${LDA}`;
const today = () => LocalDate.now(ZoneId.of('Asia/Colombo')).toString();
const as = async (phone: string) => (await t.signIn(phone)).auth;
const portal = async () => (await t.http.get(`${base}/portal`).set(await as(OWNER)).expect(200)).body;
const addBank = async (bank: string, accountNo: string) => (await t.http.post(`${base}/accounts`).set(await as(OWNER)).send({ bank, branch: 'Nugegoda', accountNo, openingBalance: 100000, openingDate: '2026-01-01' }).expect(201)).body;
const move = async (body: object) => t.http.post(`${base}/transfers`).set(await as(OWNER)).send({ amount: 10000, date: today(), note: 'Banking the week', ...body });
const fees = async () => ((await portal()).expenses as { category: string; amount: number; transferId?: string; parentExpenseId?: string; accountId?: string }[]).filter((e) => e.category === 'bank_charges');

describe('cash book', () => {
  it('every school has a main cash book, shown before anything is recorded', async () => {
    const accounts = (await portal()).accounts;
    expect(accounts[0]).toMatchObject({ id: cashBookId(LDA), kind: 'cash', active: true });
  });

  it('bank accounts are added with their opening balance; front desk sees none', async () => {
    const boc = await addBank('Bank of Ceylon', '7001 2345');
    expect(boc).toMatchObject({ kind: 'bank', bank: 'Bank of Ceylon', accountNo: '7001 2345', openingBalance: 100000, openingDate: '2026-01-01' });
    expect((await t.http.post(`${base}/accounts`).set(await as(OWNER)).send({ bank: 'Sampath Bank' })).body.parameter).toBe('accountNo');
    expect((await t.http.post(`${base}/accounts`).set(await as(FRONT_DESK)).send({ bank: 'Sampath Bank', accountNo: '1234 5678' })).status).toBe(403);
    expect((await t.http.get(`${base}/portal`).set(await as(FRONT_DESK)).expect(200)).body.accounts).toBeUndefined();
  });

  it('deposit, withdrawal and other: the right accounts, and a note is required', async () => {
    const boc = await addBank('Bank of Ceylon', '7002 0001');
    const cash = cashBookId(LDA);
    expect((await move({ kind: 'deposit', fromAccountId: cash, toAccountId: boc.id, note: '  ' })).body.parameter).toBe('note');
    const dep = await move({ kind: 'deposit', fromAccountId: cash, toAccountId: boc.id });
    expect(dep.status).toBe(201);
    expect(dep.body).toMatchObject({ kind: 'deposit', fromAccountId: cash, toAccountId: boc.id, amount: 10000, interbank: false });
    expect((await move({ kind: 'withdrawal', fromAccountId: boc.id, toAccountId: cash })).status).toBe(201);
    expect((await move({ kind: 'other', toAccountId: boc.id, note: 'Owner capital' })).body.fromAccountId).toBeUndefined();
    // A deposit goes into a bank; a withdrawal comes out of one.
    expect((await move({ kind: 'deposit', fromAccountId: boc.id, toAccountId: cash })).body.parameter).toBe('toAccountId');
    expect((await move({ kind: 'withdrawal', fromAccountId: cash, toAccountId: boc.id })).body.parameter).toBe('fromAccountId');
    expect((await move({ kind: 'deposit', fromAccountId: boc.id, toAccountId: boc.id })).body.parameter).toBe('toAccountId');
    expect((await portal()).transfers.filter((x: { toAccountId: string; fromAccountId?: string }) => x.toAccountId === boc.id || x.fromAccountId === boc.id)).toHaveLength(3);
  });

  it('between two different banks, the Rs 25 fee is its own entry from the sending bank, and goes when the transfer is deleted', async () => {
    const boc = await addBank('Bank of Ceylon', '7003 0001');
    const sampath = await addBank('Sampath Bank', '1003 0001');
    const before = (await fees()).length;
    const tr = await move({ kind: 'withdrawal', fromAccountId: boc.id, toAccountId: sampath.id, amount: 50000, interbank: true });
    expect(tr.body).toMatchObject({ amount: 50000, interbank: true });
    const fee = (await fees()).find((e) => e.transferId === tr.body.id);
    expect(fee).toMatchObject({ amount: 25, accountId: boc.id });
    expect((await fees()).length).toBe(before + 1);
    // Deposit from the cash book: no fee, even if ticked.
    const cash = await move({ kind: 'deposit', fromAccountId: cashBookId(LDA), toAccountId: boc.id, interbank: true });
    expect(cash.body.interbank).toBe(false);
    // Two accounts with the same bank: no fee, even if ticked.
    const sampath2 = await addBank(' sampath  bank ', '1003 0002');
    const same = await move({ kind: 'withdrawal', fromAccountId: sampath.id, toAccountId: sampath2.id, interbank: true });
    expect(same.body.interbank).toBe(false);
    expect((await fees()).some((e) => e.transferId === same.body.id)).toBe(false);
    // The bank's actual charge can be entered; a nonsense amount is refused.
    const priced = await move({ kind: 'withdrawal', fromAccountId: boc.id, toAccountId: sampath.id, amount: 1000, interbank: true, fee: 30 });
    expect((await fees()).find((e) => e.transferId === priced.body.id)).toMatchObject({ amount: 30 });
    expect((await move({ kind: 'withdrawal', fromAccountId: boc.id, toAccountId: sampath.id, interbank: true, fee: -5 })).body.parameter).toBe('fee');
    // The fee can't be edited on its own; deleting the transfer removes it.
    expect((await t.http.delete(`${base}/expenses/${(fee as unknown as { id: string }).id}`).set(await as(OWNER))).body.code).toBe('linked-fee');
    expect((await t.http.delete(`${base}/transfers/${tr.body.id}`).set(await as(OWNER))).status).toBe(204);
    expect((await fees()).some((e) => e.transferId === tr.body.id)).toBe(false);
  });

  it('expenses say which account paid them; a bank transfer to another bank adds the fee separately', async () => {
    const boc = await addBank('Bank of Ceylon', '7004 0001');
    const o = await as(OWNER);
    const rent = await t.http.post(`${base}/expenses`).set(o).send({ category: 'rent', amount: 85000, date: today(), method: 'bank', accountId: boc.id, interbank: true, vendor: 'Perera Holdings' }).expect(201);
    expect(rent.body).toMatchObject({ accountId: boc.id, interbank: true, amount: 85000 });
    expect((await fees()).filter((e) => e.parentExpenseId === rent.body.id)).toHaveLength(1);
    // A different fee amount; an edit that doesn't send one keeps it.
    await t.http.put(`${base}/expenses/${rent.body.id}`).set(o).send({ category: 'rent', amount: 85000, date: today(), method: 'bank', accountId: boc.id, interbank: true, fee: 40 }).expect(200);
    await t.http.put(`${base}/expenses/${rent.body.id}`).set(o).send({ category: 'rent', amount: 86000, date: today(), method: 'bank', accountId: boc.id, interbank: true }).expect(200);
    expect((await fees()).filter((e) => e.parentExpenseId === rent.body.id).map((e) => e.amount)).toEqual([40]);
    // Untick: the fee goes. Cash book: no account, no fee.
    await t.http.put(`${base}/expenses/${rent.body.id}`).set(o).send({ category: 'rent', amount: 85000, date: today(), method: 'bank', accountId: boc.id, interbank: false }).expect(200);
    expect((await fees()).filter((e) => e.parentExpenseId === rent.body.id)).toHaveLength(0);
    expect((await t.http.post(`${base}/expenses`).set(o).send({ category: 'rent', amount: 100, date: today(), method: 'bank', interbank: true })).body.parameter).toBe('interbank');
    const cashRent = await t.http.post(`${base}/expenses`).set(o).send({ category: 'rent', amount: 100, date: today(), method: 'cash', accountId: cashBookId(LDA) }).expect(201);
    expect(cashRent.body.accountId).toBeUndefined();
  });

  it('a closed bank account takes no new transactions', async () => {
    const acc = await addBank('People’s Bank', '2005 0001');
    await t.http.put(`${base}/accounts/${acc.id}`).set(await as(OWNER)).send({ bank: acc.bank, accountNo: acc.accountNo, openingBalance: 100000, openingDate: '2026-01-01', active: false }).expect(200);
    expect((await move({ kind: 'other', toAccountId: acc.id })).body.parameter).toBe('toAccountId');
  });
});
