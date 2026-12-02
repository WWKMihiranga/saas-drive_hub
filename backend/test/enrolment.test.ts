/** Ports of EnrolmentFlowTests and EnrolmentChangesTests. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DayOfWeek, LocalDate, LocalTime, TemporalAdjusters, ZoneId } from '@js-joda/core';
import '@js-joda/timezone';
import { DILINI, FRONT_DESK, id, OWNER, startApp, type TestApp } from './support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

const COLOMBO = ZoneId.of('Asia/Colombo');
const LDA = id('sch-01');
const CAR_MANUAL = id('pkg-01-1'); // Rs 38,500
const CAR_AUTO = id('pkg-01-2'); // Rs 44,000, deposit 30 % = 13,000 (rounded to 500)
const BIKE = id('pkg-01-3'); // Rs 18,500, class A
const scalar = async (sql: string, params: unknown[] = []) => Object.values((await t.db.query(sql, params)).rows[0])[0];
const status = (e: string) => scalar('SELECT status FROM enrolment WHERE id = $1', [e]);
const today = () => LocalDate.now(COLOMBO);

const online = (name: string, dob: LocalDate, nic: string, guardianName: string | null, guardianPhone: string | null) => ({
  schoolSlug: 'lanka-drive-academy',
  packageId: CAR_AUTO,
  name,
  nic,
  dob: dob.toString(),
  language: 'si',
  instructorPreference: 'female',
  town: 'Maharagama',
  guardianName,
  guardianPhone,
  consent: true,
});

describe('enrolment flow', () => {
  it('an online enrolment is pending until the deposit is paid', async () => {
    const s = await t.signInFresh('077 666 0201');
    const created = await t.http.post('/api/v1/me/enrolments').set(s.auth).send(online('Ishan Wijesinghe', today().minusYears(25), '200112345678', null, null)).expect(201);
    expect(created.body.deposit).toBe(13000);
    expect(created.body.payment.amount).toBe(13000);
    expect(created.body.payment.checkout.mode).toBe('local');
    const { enrolmentId } = created.body;
    const { paymentId } = created.body.payment;
    expect(await status(enrolmentId)).toBe('pending');

    // The access token from before enrolling has no student grant yet: refresh to pick it up.
    const refreshed = await t.http.post('/api/v1/auth/refresh').set('Cookie', s.refresh!).expect(200);
    const auth = { Authorization: `Bearer ${refreshed.body.accessToken}` };
    const paid = await t.http.post(`/api/v1/me/payments/${paymentId}/complete-local`).set(auth).send({ method: 'lankaqr' }).expect(200);
    expect(paid.body.ref).toBeDefined();
    expect(await status(enrolmentId)).toBe('active');

    const portal = (await t.http.get('/api/v1/me/portal').set(auth).expect(200)).body;
    expect(portal.enrolments).toHaveLength(1);
    expect(portal.enrolments[0].paid).toBe(13000);
    expect(portal.students[0].nic).toBe('2001123••••8');
    // Instructor preference "female" picked Chandani (first female B instructor) over Sunil.
    expect(portal.enrolments[0].instructorId).toBe(id('ins-02'));
    expect(portal.payments.map((r: { label: string; status: string }) => `${r.label}:${r.status}`)).toEqual(['Deposit:paid', 'Balance:due']);
    // The NIC is stored encrypted, never in clear.
    expect(Number(await scalar("SELECT COUNT(*) FROM student WHERE position(convert_to('200112345678', 'UTF8') in nic_encrypted) > 0"))).toBe(0);
  });

  it("under-eighteens need a guardian and under-seventeens can't enrol", async () => {
    const s = await t.signInFresh('077 666 0202');
    const r = await t.http.post('/api/v1/me/enrolments').set(s.auth).send(online('Teen Learner', today().minusYears(17).minusDays(3), '200912345678', null, null)).expect(400);
    expect(r.body.parameter).toBe('guardianName');
    const young = await t.http.post('/api/v1/me/enrolments').set(s.auth).send(online('Young Learner', today().minusYears(16), '201012345678', 'Parent Name', '077 412 9930')).expect(422);
    expect(young.body.code).toBe('too-young');
  });

  it('a walk-in enrolment is active with the deposit paid at the desk', async () => {
    const owner = await t.signIn(OWNER);
    const r = await t.http.post(`/api/v1/schools/${LDA}/enrolments`).set(owner.auth).send({ name: 'Ruwani Desk', phone: '077 666 0203', packageId: CAR_AUTO, deposit: 10000, method: 'cash' }).expect(201);
    const e = r.body.enrolmentId;
    expect(await status(e)).toBe('active');
    expect(Number(await scalar("SELECT COUNT(*) FROM notification_outbox WHERE phone = '+94776660203' AND template_key = 'enrolment.invite'"))).toBe(1);
    const pay = await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/payments`).set(owner.auth).send({ amount: 5000, method: 'bank' }).expect(201);
    expect(pay.body.ref).toBeDefined();
    const over = await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/payments`).set(owner.auth).send({ amount: 50000, method: 'cash' }).expect(422);
    expect(over.body.code).toBe('amount-over-balance');
    expect(over.body.balance).toBe(29000);
  });

  it('stages move one step at a time', async () => {
    const owner = await t.signIn(OWNER);
    const e = id('enr-09'); // Chamodi, stage medical
    const stage = (to: string) => t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/stage`).set(owner.auth).send({ to });
    const skip = await stage('training');
    expect(skip.status).toBe(422);
    expect(skip.body.code).toBe('stage-out-of-order');
    expect((await stage('written')).body.stage).toBe('written');
    // The permit only comes with a written test pass (dated the exam day), never by moving the stage.
    expect((await stage('permit').expect(422)).body.code).toBe('record-exam-result');
    const permit = (await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/result`).set(owner.auth).send({ test: 'written', passed: true }).expect(200)).body;
    expect(permit.stage).toBe('permit');
    expect(permit.writtenResult).toBe('pass');
    expect(permit.writtenAttempts).toBe(1);
    expect(permit.permitDate).toBeDefined();
    expect(Number(await scalar('SELECT COUNT(*) FROM stage_transition WHERE enrolment_id = $1', [e]))).toBe(2);
  });

  it('the monthly intake cap stops new enrolments', async () => {
    await t.db.query(
      `INSERT INTO licence_rule (id, rule_key, rule_value, school_id, effective_from, created_at, updated_at)
       VALUES (gen_random_uuid(), 'noviceMonthlyCap', 0, $1, '2020-01-01', now(), now())`,
      [id('sch-07')],
    );
    try {
      const s = await t.signInFresh('077 666 0204');
      const r = await t.http
        .post('/api/v1/me/enrolments')
        .set(s.auth)
        .send({ schoolSlug: 'southern-star-drive-school', packageId: id('pkg-07-1'), name: 'Capped Learner', nic: '199912345678', dob: '1999-01-01', consent: true })
        .expect(422);
      expect(r.body.code).toBe('intake-cap-reached');
    } finally {
      await t.db.query('DELETE FROM licence_rule WHERE school_id = $1', [id('sch-07')]);
    }
  });

  it('staff can only enrol at their own school', async () => {
    const owner = await t.signIn(OWNER);
    await t.http.post(`/api/v1/schools/${id('sch-02')}/enrolments`).set(owner.auth).send({ name: 'Wrong School', phone: '077 666 0205', packageId: id('pkg-02-1'), deposit: 0 }).expect(403);
  });

  it('students see only their own payments', async () => {
    const dilini = await t.signIn(DILINI);
    const portal = (await t.http.get('/api/v1/me/portal').set(dilini.auth).expect(200)).body;
    const ids = portal.payments.map((p: { studentId: string }) => p.studentId);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids)).toEqual(new Set([id('stu-01')]));
    expect(portal.enrolments).toHaveLength(2);
    expect(portal.schools.map((s: { name: string }) => s.name)).toContain('Green Lane Driving School');
  });
});

describe('enrolment changes', () => {
  const walkIn = async (phone: string, pkg: string, deposit: number): Promise<string> => {
    const owner = await t.signIn(OWNER);
    const r = await t.http.post(`/api/v1/schools/${LDA}/enrolments`).set(owner.auth).send({ name: 'Change Test', phone, packageId: pkg, deposit, method: 'cash' }).expect(201);
    return r.body.enrolmentId;
  };
  const owed = async (e: string) =>
    Number(
      await scalar(
        `SELECT COALESCE(SUM(i.amount - COALESCE((SELECT SUM(a.amount) FROM payment_allocation a WHERE a.instalment_id = i.id), 0)), 0)
         FROM instalment i WHERE i.enrolment_id = $1 AND i.status = 'due'`,
        [e],
      ),
    );

  it('changing the package recalculates what is owed and can reassign the instructor', async () => {
    const owner = await t.signIn(OWNER);
    const e = await walkIn('077 666 0801', CAR_MANUAL, 10000);
    expect(await owed(e)).toBe(28500);
    const pkg = (packageId: string) => t.http.put(`/api/v1/schools/${LDA}/enrolments/${e}/package`).set(owner.auth).send({ packageId });
    const instructor = (instructorId: string) => t.http.put(`/api/v1/schools/${LDA}/enrolments/${e}/instructor`).set(owner.auth).send({ instructorId });
    const auto = await pkg(CAR_AUTO).expect(200);
    expect(auto.body.total).toBe(44000);
    expect(auto.body.lessonsTotal).toBe(20);
    expect(await owed(e)).toBe(34000);
    expect((await instructor(id('ins-02')).expect(200)).body.instructorId).toBe(id('ins-02'));
    // Motorcycle: Chandani (B only) can't teach it, so someone who teaches class A takes over.
    expect((await pkg(BIKE).expect(200)).body.instructorId).not.toBe(id('ins-02'));
    expect(await owed(e)).toBe(8500);
    expect((await instructor(id('ins-02')).expect(422)).body.code).toBe('instructor-class');
  });

  it('cancelling an enrolment clears the balance and upcoming lessons', async () => {
    const owner = await t.signIn(OWNER);
    const e = await walkIn('077 666 0802', CAR_MANUAL, 20000);
    await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/stage`).set(owner.auth).send({ to: 'written' }).expect(200);
    await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/result`).set(owner.auth).send({ test: 'written', passed: true }).expect(200);
    const day = today().plusWeeks(9).with(TemporalAdjusters.nextOrSame(DayOfWeek.TUESDAY));
    const start = day.atTime(LocalTime.of(15, 0)).atZone(COLOMBO).toInstant().toString();
    await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(owner.auth).send({ enrolmentId: e, start, vehicleId: id('veh-01') }).expect(201);
    expect((await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/cancel`).set(owner.auth).send({ reason: 'Moved abroad' }).expect(200)).body.status).toBe('cancelled');
    expect(await owed(e)).toBe(0);
    expect(Number(await scalar("SELECT COUNT(*) FROM calendar_event WHERE enrolment_id = $1 AND status = 'scheduled'", [e]))).toBe(0);
    expect((await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/cancel`).set(owner.auth).send({ reason: 'Again' }).expect(409)).body.code).toBe('enrolment-closed');
  });

  it('a refund is owed again unless the enrolment was cancelled', async () => {
    const owner = await t.signIn(OWNER);
    const e = await walkIn('077 666 0803', CAR_MANUAL, 10000);
    const payment = await scalar("SELECT id FROM payment WHERE enrolment_id = $1 AND status = 'paid'", [e]);
    const refund = (s: { auth: Record<string, string> }, reason: string) => t.http.post(`/api/v1/schools/${LDA}/payments/${payment}/refund`).set(s.auth).send({ reason });
    await refund(await t.signIn(FRONT_DESK), 'Recorded twice').expect(403);
    expect((await refund(owner, 'Recorded twice').expect(200)).body.status).toBe('refunded');
    expect(await owed(e)).toBe(38500);
    expect(Number(await scalar('SELECT paid FROM enrolment WHERE id = $1', [e]))).toBe(0);
    expect((await refund(owner, 'Again').expect(409)).body.code).toBe('not-refundable');
  });

  it('a vehicle is retired only without upcoming lessons', async () => {
    const owner = await t.signIn(OWNER);
    expect((await t.http.delete(`/api/v1/schools/${LDA}/vehicles/${id('veh-01')}`).set(owner.auth).expect(422)).body.code).toBe('vehicle-in-use');
    const next = today().plusYears(1).toString();
    const r = await t.http
      .post(`/api/v1/schools/${LDA}/vehicles`)
      .set(owner.auth)
      .send({ branchId: id('br-01'), reg: 'WP CAR-9100', model: 'Old Car', cls: 'B', transmission: 'manual', revenueExpiry: next, insuranceExpiry: next, emissionExpiry: next })
      .expect(201);
    const vid = r.body.id;
    try {
      await t.http.delete(`/api/v1/schools/${LDA}/vehicles/${vid}`).set(owner.auth).expect(204);
      const portal = (await t.http.get(`/api/v1/schools/${LDA}/portal`).set(owner.auth)).body;
      expect(portal.vehicles.filter((v: { id: string }) => v.id === vid).map((v: { status: string }) => v.status)).toContain('retired');
    } finally {
      await t.db.query('DELETE FROM vehicle WHERE id = $1', [vid]);
    }
  });
});

describe('stage-wise registration', () => {
  const desk = async (phone: string, extra: Record<string, unknown>, status = 201) => {
    const owner = await t.signIn(OWNER);
    return t.http.post(`/api/v1/schools/${LDA}/enrolments`).set(owner.auth).send({ name: 'Stage Learner', phone, packageId: CAR_AUTO, deposit: 20000, method: 'cash', ...extra }).expect(status);
  };
  const row = (e: string) =>
    t.db.query('SELECT stage, start_stage, medical_date::text, written_date::text, written_result, written_attempts, permit_date::text FROM enrolment WHERE id = $1', [e]).then((r) => r.rows[0]);

  it('without a starting point a learner starts from the medical, as before', async () => {
    const r = await desk('077 666 0301', {});
    expect(await row(r.body.enrolmentId)).toMatchObject({ stage: 'medical', start_stage: 'medical', medical_date: today().toString(), permit_date: null });
    expect(Number(await scalar('SELECT COUNT(*) FROM stage_transition WHERE enrolment_id = $1', [r.body.enrolmentId]))).toBe(0);
  });

  it('medical done: joins at the written test with the real medical date', async () => {
    const medical = today().minusMonths(2);
    const r = await desk('077 666 0302', { startStage: 'written', medicalDate: medical.toString() });
    expect(await row(r.body.enrolmentId)).toMatchObject({ stage: 'written', start_stage: 'written', medical_date: medical.toString(), written_date: null, permit_date: null });
    const history = (await t.db.query('SELECT from_stage, to_stage, payload FROM stage_transition WHERE enrolment_id = $1', [r.body.enrolmentId])).rows;
    expect(history).toEqual([{ from_stage: 'medical', to_stage: 'written', payload: { joinedAt: 'written', medicalDate: medical.toString(), declared: 'desk' } }]);
  });

  it('a permit holder joins at training and can be booked for lessons straight away', async () => {
    const permit = today().minusMonths(4);
    const r = await desk('077 666 0303', { startStage: 'training', permitDate: permit.toString() });
    const e = r.body.enrolmentId;
    // Without a medical date the permit date stands in for it.
    expect(await row(e)).toMatchObject({ stage: 'training', start_stage: 'training', medical_date: permit.toString(), written_date: permit.toString(), written_result: 'pass', written_attempts: 1, permit_date: permit.toString() });

    const owner = await t.signIn(OWNER);
    const book = async (enrolmentId: string) => {
      const instructorId = await scalar('SELECT instructor_id FROM enrolment WHERE id = $1', [enrolmentId]);
      const start = LocalDate.now(COLOMBO).plusWeeks(9).with(TemporalAdjusters.nextOrSame(DayOfWeek.WEDNESDAY)).atTime(LocalTime.of(9, 30)).atZone(COLOMBO).toInstant().toString();
      return t.http.post(`/api/v1/schools/${LDA}/lessons`).set(owner.auth).send({ enrolmentId, start, instructorId, vehicleId: id('veh-02') });
    };
    const holder = await book(e);
    expect(holder.body.problems ?? []).not.toContain('no_permit');
    // A learner starting from the medical can't be booked yet.
    const fresh = await desk('077 666 0304', {});
    expect((await book(fresh.body.enrolmentId)).body.problems).toContain('no_permit');
  });

  it('trial only: joins at the trial stage, online too', async () => {
    const s = await t.signInFresh('077 666 0305');
    const permit = today().minusMonths(5);
    const medical = permit.minusWeeks(3);
    const body = { ...online('Trial Only Learner', today().minusYears(24), '200012345679', null, null), startStage: 'trial', permitDate: permit.toString(), medicalDate: medical.toString() };
    const r = await t.http.post('/api/v1/me/enrolments').set(s.auth).send(body).expect(201);
    expect(await row(r.body.enrolmentId)).toMatchObject({ stage: 'trial', start_stage: 'trial', medical_date: medical.toString(), permit_date: permit.toString() });
    const payload = await scalar('SELECT payload FROM stage_transition WHERE enrolment_id = $1', [r.body.enrolmentId]);
    expect(payload).toMatchObject({ joinedAt: 'trial', declared: 'online' });
  });

  it('refuses expired, future and inconsistent dates, and an under-age trial', async () => {
    const bad = async (phone: string, extra: Record<string, unknown>, parameter: string) => {
      const r = await desk(phone, extra, 400);
      expect(r.body.parameter).toBe(parameter);
      return r.body;
    };
    await bad('077 666 0306', { startStage: 'flying' }, 'startStage');
    await bad('077 666 0306', { startStage: 'written' }, 'medicalDate');
    await bad('077 666 0306', { startStage: 'written', medicalDate: today().plusDays(1).toString() }, 'medicalDate');
    const expired = await bad('077 666 0306', { startStage: 'written', medicalDate: today().minusMonths(6).minusDays(1).toString() }, 'medicalDate');
    expect(expired.detail).toContain('valid for 6 months');
    await bad('077 666 0306', { startStage: 'training' }, 'permitDate');
    await bad('077 666 0306', { startStage: 'training', permitDate: today().plusDays(2).toString() }, 'permitDate');
    await bad('077 666 0306', { startStage: 'training', permitDate: today().minusMonths(18).minusDays(1).toString() }, 'permitDate');
    await bad('077 666 0306', { startStage: 'training', permitDate: today().minusMonths(2).toString(), medicalDate: today().minusMonths(1).toString() }, 'medicalDate');
    await bad('077 666 0306', { startStage: 'trial', permitDate: today().minusMonths(4).toString(), dob: today().minusYears(17).toString() }, 'startStage');
    // Nothing was created by the refused requests.
    expect(Number(await scalar("SELECT COUNT(*) FROM student WHERE phone = '+94776660306'"))).toBe(0);
  });

  it('the portal shows where the student joined', async () => {
    const r = await desk('077 666 0307', { startStage: 'training', permitDate: today().minusMonths(1).toString() });
    const owner = await t.signIn(OWNER);
    const portal = (await t.http.get(`/api/v1/schools/${LDA}/portal`).set(owner.auth).expect(200)).body;
    const e = portal.enrolments.find((x: { id: string }) => x.id === r.body.enrolmentId);
    expect(e).toMatchObject({ stage: 'training', startStage: 'training' });
    expect(portal.enrolments.find((x: { id: string }) => x.id === id('enr-09')).startStage).toBe('medical');
  });
});

describe('stage dates', () => {
  const desk = async (phone: string, extra: Record<string, unknown> = {}) => {
    const owner = await t.signIn(OWNER);
    const r = await t.http.post(`/api/v1/schools/${LDA}/enrolments`).set(owner.auth).send({ name: 'Dated Learner', phone, packageId: CAR_AUTO, deposit: 20000, method: 'cash', ...extra }).expect(201);
    return r.body.enrolmentId as string;
  };
  const post = async (path: string, body: object) => t.http.post(`/api/v1/schools/${LDA}/enrolments/${path}`).set((await t.signIn(OWNER)).auth).send(body);
  const col = (e: string, c: string) => scalar(`SELECT ${c}::text FROM enrolment WHERE id = $1`, [e]);

  it('the medical is recorded with the day it was done, never a future or expired one', async () => {
    const e = await desk('077 666 0401');
    expect((await post(`${e}/stage`, { to: 'written', on: today().plusDays(1).toString() })).body.parameter).toBe('on');
    expect((await post(`${e}/stage`, { to: 'written', on: today().minusMonths(7).toString() })).body.parameter).toBe('on');
    const done = today().minusDays(10);
    expect((await post(`${e}/stage`, { to: 'written', on: done.toString() })).status).toBe(200);
    expect(await col(e, 'medical_date')).toBe(done.toString());
  });

  it('a written result is dated the exam day: not before it, and not before the medical', async () => {
    const e = await desk('077 666 0402');
    await post(`${e}/stage`, { to: 'written', on: today().minusDays(20).toString() });
    const future = await post(`${e}/result`, { test: 'written', passed: true, on: today().plusDays(3).toString() });
    expect(future.status).toBe(422);
    expect(future.body.code).toBe('exam-not-yet');
    expect((await post(`${e}/result`, { test: 'written', passed: true, on: today().minusDays(30).toString() })).body.parameter).toBe('on');
    const exam = today().minusDays(2);
    expect((await post(`${e}/result`, { test: 'written', passed: true, on: exam.toString() })).body).toMatchObject({ stage: 'permit', writtenDate: exam.toString(), permitDate: exam.toString() });
    expect((await post(`${e}/stage`, { to: 'training' })).status).toBe(200);
    // Permit two days old: the trial is three months away.
    const early = await post(`${e}/stage`, { to: 'trial' });
    expect(early.status).toBe(422);
    expect(early.body).toMatchObject({ code: 'trial-not-yet', from: exam.plusMonths(3).toString() });
  });

  it('moves to the trial once eligible, and the trial result is dated the trial day', async () => {
    const permit = today().minusMonths(4);
    const e = await desk('077 666 0403', { startStage: 'training', permitDate: permit.toString(), dob: today().minusYears(30).toString() });
    expect((await post(`${e}/stage`, { to: 'trial' })).body.stage).toBe('trial');
    expect((await post(`${e}/stage`, { to: 'licensed' })).body.code).toBe('record-exam-result');
    expect((await post(`${e}/result`, { test: 'trial', passed: true, on: permit.plusMonths(2).toString() })).body.parameter).toBe('on');
    const trial = today().minusDays(1);
    expect((await post(`${e}/result`, { test: 'trial', passed: true, on: trial.toString() })).body).toMatchObject({ stage: 'licensed', licensedDate: trial.toString(), trialDate: trial.toString(), status: 'completed' });
  });

  it('a medical on the calendar is marked done from its day, with its date', async () => {
    const owner = await t.signIn(OWNER);
    const e = await desk('077 666 0404');
    const start = LocalDate.now(COLOMBO).plusWeeks(11).with(TemporalAdjusters.nextOrSame(DayOfWeek.THURSDAY)).atTime(LocalTime.of(8, 30)).atZone(COLOMBO).toInstant().toString();
    const ev = (await t.http.post(`/api/v1/schools/${LDA}/appointments`).set(owner.auth).send({ type: 'medical', enrolmentId: e, start }).expect(201)).body.id;
    expect((await t.http.post(`/api/v1/events/${ev}/result`).set(owner.auth).send({ passed: true }).expect(422)).body.code).toBe('exam-not-yet');
    expect(await col(e, 'stage')).toBe('medical');
    await t.db.query("UPDATE calendar_event SET start_at = now() - interval '1 minute', end_at = now() + interval '59 minutes' WHERE id = $1", [ev]);
    expect((await t.http.post(`/api/v1/events/${ev}/result`).set(owner.auth).send({ passed: true }).expect(200)).body.status).toBe('completed');
    expect(await col(e, 'stage')).toBe('written');
    expect(await col(e, 'medical_date')).toBe(today().toString());
  });
});

describe('one open course per class at a school', () => {
  it('online: an unpaid checkout is replaced, a paid course refuses a second one, another class is fine', async () => {
    const s = await t.signInFresh('077 666 0290');
    const body = online('Repeat Learner', today().minusYears(24), '200212345670', null, null);
    const first = (await t.http.post('/api/v1/me/enrolments').set(s.auth).send(body).expect(201)).body;
    // Left at the payment step, then tried again: the unpaid one goes, the new one stands.
    const second = (await t.http.post('/api/v1/me/enrolments').set(s.auth).send(body).expect(201)).body;
    expect(await status(first.enrolmentId)).toBe('cancelled');
    expect(await status(second.enrolmentId)).toBe('pending');
    // The old checkout can't be paid any more: nothing is owed on a replaced enrolment.
    const refreshed = await t.http.post('/api/v1/auth/refresh').set('Cookie', s.refresh!).expect(200);
    const auth = { Authorization: `Bearer ${refreshed.body.accessToken}` };
    await t.http.post(`/api/v1/me/payments/${first.payment.paymentId}/complete-local`).set(auth).send({ method: 'card' }).expect(422);
    await t.http.post(`/api/v1/me/payments/${second.payment.paymentId}/complete-local`).set(auth).send({ method: 'card' }).expect(200);

    const again = await t.http.post('/api/v1/me/enrolments').set(auth).send({ ...body, packageId: CAR_MANUAL }).expect(409);
    expect(again.body.code).toBe('already-enrolled');
    expect(again.body.detail).toContain('car course');
    expect(await status(second.enrolmentId)).toBe('active');

    await t.http.post('/api/v1/me/enrolments').set(auth).send({ ...body, packageId: BIKE }).expect(201);
  });

  it('desk: a second open course of the same class is refused', async () => {
    const owner = await t.signIn(OWNER);
    const walkIn = (packageId: string) => t.http.post(`/api/v1/schools/${LDA}/enrolments`).set(owner.auth).send({ name: 'Desk Repeat', phone: '077 666 0291', packageId, deposit: 5000, method: 'cash' });
    await walkIn(CAR_MANUAL).expect(201);
    const r = await walkIn(CAR_AUTO).expect(409);
    expect(r.body.code).toBe('already-enrolled');
    await walkIn(BIKE).expect(201);
  });

  it("a course nobody at the school teaches yet is refused, not given to another class's instructor", async () => {
    const s = await t.signInFresh('077 666 0292');
    const r = await t.http
      .post('/api/v1/me/enrolments')
      .set(s.auth)
      .send({ schoolSlug: 'hill-country-drivers', packageId: id('pkg-04-2'), name: 'Bike Learner', nic: '200312345671', dob: '2003-01-01', consent: true })
      .expect(422);
    expect(r.body.code).toBe('no-instructor');
  });
});
