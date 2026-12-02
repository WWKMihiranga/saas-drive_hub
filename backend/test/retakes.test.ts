/** Failed written tests and trials: history, waiting period, attempt limit, new DMT application, student message. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalDate, LocalTime, ZoneId } from '@js-joda/core';
import '@js-joda/timezone';
import { id, OWNER, startApp, type TestApp } from './support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

const COLOMBO = ZoneId.of('Asia/Colombo');
const LDA = id('sch-01');
const today = () => LocalDate.now(COLOMBO);
const scalar = async (sql: string, params: unknown[] = []) => Object.values((await t.db.query(sql, params)).rows[0] ?? {})[0];
const owner = () => t.signIn(OWNER);
const walkIn = async (phone: string, extra: Record<string, unknown>) =>
  (
    await t.http
      .post(`/api/v1/schools/${LDA}/enrolments`)
      .set((await owner()).auth)
      .send({ name: 'Retake Learner', phone, dob: today().minusYears(30).toString(), packageId: id('pkg-01-1'), deposit: 20000, method: 'cash', ...extra })
      .expect(201)
  ).body.enrolmentId as string;
const result = async (e: string, body: object) => t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/result`).set((await owner()).auth).send(body);
const book = async (e: string, type: string, day: LocalDate) =>
  t.http.post(`/api/v1/schools/${LDA}/appointments`).set((await owner()).auth).send({ type, enrolmentId: e, start: day.atTime(LocalTime.of(9, 0)).atZone(COLOMBO).toInstant().toString() });
const history = async (e: string) => ((await t.http.get(`/api/v1/schools/${LDA}/portal`).set((await owner()).auth).expect(200)).body.enrolments as { id: string; attempts: { test: string; on: string; passed: boolean; faults: string[]; note?: string }[]; reapplied: unknown[] }[]).find((x) => x.id === e)!;

describe('failed tests', () => {
  it('a written fail is kept in the history and the student is told when to re-sit', async () => {
    const e = await walkIn('077 666 0601', { startStage: 'written', medicalDate: today().minusMonths(1).toString() });
    const failed = today().minusDays(2);
    expect((await result(e, { test: 'written', passed: false, on: failed.toString() })).status).toBe(200);
    expect((await history(e)).attempts).toEqual([{ test: 'written', on: failed.toString(), passed: false, faults: [] }]);
    // In the student's language (Sinhala here): the re-sit date (14 days on) and attempts left.
    const sent = (await t.db.query("SELECT params->'params' AS p FROM notification_outbox WHERE phone = '+94776660601' AND template_key = 'exam.failed'")).rows[0].p;
    expect(sent).toMatchObject({ left: 2, from: failed.plusDays(14).toString() });
    expect(Number(await scalar("SELECT COUNT(*) FROM notice WHERE kind = 'exam' AND tone = 'warning' AND owner_id = (SELECT student_id FROM enrolment WHERE id = $1)", [e]))).toBe(1);
  });

  it('a re-sit can only be booked after the waiting period', async () => {
    const e = await walkIn('077 666 0602', { startStage: 'written', medicalDate: today().minusMonths(1).toString() });
    await result(e, { test: 'written', passed: false, on: today().minusDays(2).toString() });
    const early = await book(e, 'written', today().plusDays(5));
    expect(early.status).toBe(422);
    expect(early.body).toMatchObject({ code: 'retake-too-soon', from: today().minusDays(2).plusDays(14).toString() });
    expect((await book(e, 'written', today().plusDays(20))).status).toBe(201);
  });

  it('after the attempt limit, a new DMT application is needed before another re-sit', async () => {
    const e = await walkIn('077 666 0603', { startStage: 'written', medicalDate: today().minusMonths(3).toString() });
    for (const d of [70, 50, 30]) expect((await result(e, { test: 'written', passed: false, on: today().minusDays(d).toString() })).status).toBe(200);
    expect(Number(await scalar("SELECT COUNT(*) FROM notification_outbox WHERE phone = '+94776660603' AND template_key = 'exam.failed.limit'"))).toBe(1);
    expect((await book(e, 'written', today().plusDays(20))).body.code).toBe('attempt-limit');
    expect((await result(e, { test: 'written', passed: true, on: today().toString() })).body.code).toBe('attempt-limit');
    const o = await owner();
    expect((await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/reapply`).set(o.auth).send({ test: 'written' })).status).toBe(200);
    expect((await history(e)).reapplied).toHaveLength(1);
    expect((await book(e, 'written', today().plusDays(20))).status).toBe(201);
    // Not again while attempts are left.
    expect((await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/reapply`).set(o.auth).send({ test: 'written' })).body.code).toBe('attempts-left');
  });

  it("a failed trial keeps what the examiner faulted, for the retraining plan", async () => {
    const e = await walkIn('077 666 0604', { startStage: 'trial', permitDate: today().minusMonths(5).toString() });
    expect((await result(e, { test: 'trial', passed: false, on: today().toString(), faults: ['speed'], note: 'x'.repeat(301) })).body.parameter).toBe('note');
    expect((await result(e, { test: 'trial', passed: false, on: today().toString(), faults: ['flying'] })).body.parameter).toBe('faults');
    expect((await result(e, { test: 'trial', passed: false, on: today().toString(), faults: ['reverseParking', 'junctions'], note: 'Rolled back on the hill start' })).status).toBe(200);
    expect((await history(e)).attempts[0]).toMatchObject({ test: 'trial', passed: false, faults: ['reverseParking', 'junctions'], note: 'Rolled back on the hill start' });
    expect(Number(await scalar('SELECT trial_attempts FROM enrolment WHERE id = $1', [e]))).toBe(1);
  });
});
