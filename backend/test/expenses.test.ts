/** Expenses: categories, vehicle fuel and maintenance, who may see costs, pay terms and the monthly salary run. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalDate, ZoneId } from '@js-joda/core';
import '@js-joda/timezone';
import { Decimal } from 'decimal.js';
import { FRONT_DESK, id, OWNER, startApp, type TestApp } from './support/app.js';
import { payFor } from '../src/expenses/payroll.js';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

const COLOMBO = ZoneId.of('Asia/Colombo');
const LDA = id('sch-01');
const today = () => LocalDate.now(COLOMBO);
const lastMonth = () => today().minusMonths(1).withDayOfMonth(1);
const base = `/api/v1/schools/${LDA}`;
const as = async (phone: string) => (await t.signIn(phone)).auth;
const add = async (phone: string, body: object) => t.http.post(`${base}/expenses`).set(await as(phone)).send({ date: today().toString(), method: 'cash', ...body });
const portal = async (phone: string) => (await t.http.get(`${base}/portal`).set(await as(phone)).expect(200)).body;

describe('pay calculation', () => {
  it('basic + lessons, with EPF 8% deducted and employer EPF 12% + ETF 3% on top', () => {
    const p = payFor({ payType: 'basic_lessons', basic: new Decimal(25000), lessonRate: new Decimal(500), epf: true }, 40, 2);
    expect(p.gross.toNumber()).toBe(46000);
    expect(p.employeeEpf.toNumber()).toBe(3680);
    expect(p.net.toNumber()).toBe(42320);
    expect(p.employerEpf.toNumber()).toBe(5520);
    expect(p.etf.toNumber()).toBe(1380);
    expect(p.cost.toNumber()).toBe(52900);
  });

  it('freelance instructors are paid by the lesson with no EPF/ETF; fixed salaries ignore lessons', () => {
    const f = payFor({ payType: 'lessons', basic: new Decimal(9999), lessonRate: new Decimal(800), epf: true }, 30, 1);
    expect([f.gross.toNumber(), f.employeeEpf.toNumber(), f.cost.toNumber()]).toEqual([24800, 0, 24800]);
    const m = payFor({ payType: 'monthly', basic: new Decimal(35000), lessonRate: new Decimal(500), epf: true }, 30, 0);
    expect([m.gross.toNumber(), m.lessons, m.net.toNumber(), m.cost.toNumber()]).toEqual([35000, 0, 32200, 40250]);
  });
});

describe('expenses', () => {
  it('the owner records an expense and sees it; front desk sees no costs', async () => {
    const r = await add(OWNER, { category: 'rent', amount: 85000, method: 'bank', vendor: 'Perera Holdings', reference: 'INV-118' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ category: 'rent', amount: 85000, method: 'bank', vendor: 'Perera Holdings', reference: 'INV-118' });
    expect((await portal(OWNER)).expenses.map((e: { id: string }) => e.id)).toContain(r.body.id);
    const desk = await portal(FRONT_DESK);
    expect(desk.expenses).toBeUndefined();
    expect(desk.payees).toBeUndefined();
    expect((await add(FRONT_DESK, { category: 'rent', amount: 1000 })).status).toBe(403);
  });

  it('fuel and maintenance belong to a vehicle; maintenance needs a reason', async () => {
    expect((await add(OWNER, { category: 'fuel', amount: 6000 })).body).toMatchObject({ parameter: 'vehicleId' });
    expect((await add(OWNER, { category: 'maintenance', amount: 12000, vehicleId: id('veh-01') })).body).toMatchObject({ parameter: 'reason' });
    expect((await add(OWNER, { category: 'fuel', amount: 6000, vehicleId: id('veh-07') })).status).toBe(400); // another school's
    const fuel = await add(FRONT_DESK, { category: 'fuel', amount: 6150.5, vehicleId: id('veh-01'), litres: 17.5, odometer: 48210 });
    expect(fuel.status).toBe(201); // front desk may log fuel
    expect(fuel.body).toMatchObject({ amount: 6150.5, litres: 17.5, odometer: 48210, vehicleId: id('veh-01') });
    const fix = await add(OWNER, { category: 'maintenance', amount: 18500, vehicleId: id('veh-01'), reason: '  Brake pads   replaced ' });
    expect(fix.body.reason).toBe('Brake pads replaced');
    // Rent isn't a vehicle cost.
    expect((await add(OWNER, { category: 'rent', amount: 5000, vehicleId: id('veh-01') })).body.vehicleId).toBeUndefined();
  });

  it('checks the amount, date and what an "other" expense was for', async () => {
    expect((await add(OWNER, { category: 'stationery', amount: 0 })).body.parameter).toBe('amount');
    expect((await add(OWNER, { category: 'stationery', amount: 12.345 })).body.parameter).toBe('amount');
    expect((await add(OWNER, { category: 'stationery', amount: 500, date: today().plusDays(1).toString() })).body.parameter).toBe('date');
    expect((await add(OWNER, { category: 'other', amount: 500 })).body.parameter).toBe('note');
  });

  it('edits and deletes; another school cannot', async () => {
    const e = (await add(OWNER, { category: 'utilities', amount: 9200, note: 'CEB bill' })).body;
    const o = await as(OWNER);
    const put = await t.http.put(`${base}/expenses/${e.id}`).set(o).send({ category: 'utilities', amount: 9400, date: today().toString(), method: 'cash', note: 'CEB bill (corrected)' });
    expect(put.body).toMatchObject({ amount: 9400, note: 'CEB bill (corrected)' });
    expect((await t.http.delete(`${base}/expenses/${e.id}`).set(o)).status).toBe(204);
    expect((await t.http.delete(`${base}/expenses/${e.id}`).set(o)).status).toBe(404);
  });
});

describe('vehicle maintenance', () => {
  it('going into maintenance needs a reason, kept with the date; back in service clears it', async () => {
    const o = await as(OWNER);
    const url = `${base}/vehicles/${id('veh-02')}`;
    expect((await t.http.patch(url).set(o).send({ status: 'maintenance' })).body).toMatchObject({ parameter: 'reason' });
    const off = await t.http.patch(url).set(o).send({ status: 'maintenance', reason: 'Clutch repair' }).expect(200);
    expect(off.body).toMatchObject({ status: 'maintenance', maintenanceReason: 'Clutch repair', maintenanceSince: today().toString() });
    const back = await t.http.patch(url).set(o).send({ status: 'active' }).expect(200);
    expect(back.body.maintenanceReason).toBeUndefined();
  });
});

describe('salaries', () => {
  const lessons = async (instructor: string, status: string) =>
    Number(
      (
        await t.db.query(
          `SELECT COUNT(*) AS n FROM calendar_event WHERE instructor_id = $1 AND type = 'lesson' AND status = $2
             AND start_at >= ($3::date)::timestamp AT TIME ZONE 'Asia/Colombo' AND start_at < (($3::date) + interval '1 month')::timestamp AT TIME ZONE 'Asia/Colombo'`,
          [instructor, status, lastMonth().toString()],
        )
      ).rows[0].n,
    );

  it('builds the sheet from pay terms and the calendar, records it as paid, and undoes it', async () => {
    const o = await as(OWNER);
    const payee = (body: object) => t.http.post(`${base}/payees`).set(o).send(body);
    expect((await payee({ instructorId: id('ins-01'), payType: 'basic_lessons', basic: 25000, lessonRate: 500 })).status).toBe(201);
    const free = await payee({ instructorId: id('ins-02'), payType: 'lessons', basic: 20000, lessonRate: 800, epf: true });
    expect(free.body).toMatchObject({ payType: 'lessons', basic: 0, epf: false });
    expect((await payee({ name: 'Nimal Silva', role: 'Front desk', payType: 'monthly', basic: 35000 })).status).toBe(201);
    // Only instructors are paid by the lesson; one set of pay terms each.
    expect((await payee({ name: 'Kamal', role: 'Cleaner', payType: 'lessons', lessonRate: 500 })).body.parameter).toBe('payType');
    expect((await payee({ instructorId: id('ins-01'), payType: 'monthly', basic: 40000 })).status).toBe(409);
    // Front desk doesn't see pay.
    expect((await t.http.get(`${base}/salaries?month=${lastMonth().toString().slice(0, 7)}`).set(await as(FRONT_DESK))).status).toBe(403);

    const month = lastMonth().toString().slice(0, 7);
    const sheet = (await t.http.get(`${base}/salaries?month=${month}`).set(o).expect(200)).body;
    const done = await lessons(id('ins-01'), 'completed');
    const noShows = await lessons(id('ins-01'), 'no_show');
    const ins = sheet.lines.find((l: { instructorId?: string }) => l.instructorId === id('ins-01'));
    expect(ins).toMatchObject({ lessons: done, noShows, gross: 25000 + (done + noShows) * 500 });
    expect(ins.employeeEpf).toBeCloseTo(ins.gross * 0.08, 2);
    const desk = sheet.lines.find((l: { name: string }) => l.name === 'Nimal Silva');
    expect(desk).toMatchObject({ gross: 35000, employeeEpf: 2800, net: 32200, employerEpf: 4200, etf: 1050, cost: 40250 });
    expect(sheet.run).toBeUndefined();

    const paidOn = today().toString();
    const run = await t.http.post(`${base}/salaries`).set(o).send({ month, paidOn, method: 'bank' });
    expect(run.status).toBe(201);
    expect(run.body.gross).toBe(sheet.totals.gross > 0 ? (sheet.lines as { gross: number }[]).filter((l) => l.gross > 0).reduce((s, l) => s + l.gross, 0) : 0);
    const paid = (await portal(OWNER)).expenses.filter((e: { salaryRunId?: string }) => e.salaryRunId === run.body.id);
    expect(paid.length).toBe(run.body.lines.length + 1); // one per person + employer EPF/ETF
    expect(paid.reduce((s: number, e: { amount: number }) => s + e.amount, 0)).toBeCloseTo(run.body.cost, 2);
    // Recorded once; its expenses change only with the run.
    expect((await t.http.post(`${base}/salaries`).set(o).send({ month, paidOn, method: 'bank' })).status).toBe(409);
    expect((await t.http.delete(`${base}/expenses/${paid[0].id}`).set(o)).body.code).toBe('salary-run-expense');
    expect((await t.http.get(`${base}/salaries?month=${month}`).set(o).expect(200)).body.run.id).toBe(run.body.id);

    expect((await t.http.delete(`${base}/salaries/${run.body.id}`).set(o)).status).toBe(204);
    expect((await portal(OWNER)).expenses.filter((e: { salaryRunId?: string }) => e.salaryRunId === run.body.id)).toEqual([]);
  });

  it("can't record a month that hasn't started, or before the month", async () => {
    const o = await as(OWNER);
    const next = today().plusMonths(1).toString().slice(0, 7);
    expect((await t.http.post(`${base}/salaries`).set(o).send({ month: next, paidOn: today().toString(), method: 'cash' })).body.parameter).toBe('month');
    const month = lastMonth().toString().slice(0, 7);
    expect((await t.http.post(`${base}/salaries`).set(o).send({ month, paidOn: lastMonth().minusDays(1).toString(), method: 'cash' })).body.parameter).toBe('paidOn');
  });
});
