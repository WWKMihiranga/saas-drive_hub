/** Packages by DMT licence category, heavy vehicle eligibility, and lessons across a package's vehicles. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DayOfWeek, LocalDate, LocalTime, TemporalAdjusters, ZoneId } from '@js-joda/core';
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
const PKG = { name: 'Category test', transmission: 'manual', lessons: 12, theoryHours: 4, durationWeeks: 10, price: 40000 };
const save = async (body: object, status = 201) => t.http.post(`/api/v1/schools/${LDA}/packages`).set((await t.signIn(OWNER)).auth).send({ ...PKG, ...body }).expect(status);

describe('packages by licence category', () => {
  it('a car + motorcycle package is a car course covering B, A1 and A', async () => {
    const r = await save({ categories: ['A', 'B', 'A1'] });
    expect(r.body).toMatchObject({ cls: 'B', categories: ['A1', 'A', 'B'] });
  });

  it('heavy categories make a heavy course; old clients sending only a class still work', async () => {
    expect((await save({ categories: ['D1', 'C1'] })).body).toMatchObject({ cls: 'C', categories: ['C1', 'D1'] });
    expect((await save({ cls: 'A' })).body).toMatchObject({ cls: 'A', categories: ['A1', 'A'] });
  });

  it('refuses unknown categories and courses with nothing taught on the road', async () => {
    expect((await save({ categories: ['Z9'] }, 400)).body.parameter).toBe('categories');
    expect((await save({ categories: ['G1', 'J'] }, 400)).body.parameter).toBe('categories');
    expect((await save({ categories: [] }, 400)).body.parameter).toBe('categories');
  });

  it("packages saved before categories show their class's categories, publicly too", async () => {
    const profile = (await t.http.get('/api/v1/public/schools/kelani-motor-training').expect(200)).body;
    const heavy = profile.packages.find((p: { id: string }) => p.id === id('pkg-03-3'));
    expect(heavy.categories).toEqual(['C1']);
    expect(profile.packages.find((p: { id: string }) => p.id === id('pkg-03-4')).categories).toEqual(['A1', 'A']);
  });
});

describe('heavy vehicle eligibility', () => {
  const enrol = async (phone: string, extra: Record<string, unknown>) => {
    const s = await t.signInFresh(phone);
    const nic = `1995${phone.replace(/\D/g, '').slice(-8)}`;
    return t.http
      .post('/api/v1/me/enrolments')
      .set(s.auth)
      .send({ schoolSlug: 'kelani-motor-training', packageId: id('pkg-03-3'), name: 'Heavy Learner', nic, dob: today().minusYears(30).toString(), consent: true, ...extra });
  };

  it('needs a car or three-wheeler licence', async () => {
    expect((await enrol('077 666 0501', {})).body.parameter).toBe('priorCategory');
    expect((await enrol('077 666 0501', { priorCategory: 'A' })).body.parameter).toBe('priorCategory');
    expect((await enrol('077 666 0501', { priorCategory: 'B' })).body.parameter).toBe('priorLicenceDate');
  });

  it('held for 2 years, saying when they can join', async () => {
    const issued = today().minusYears(1);
    const r = await enrol('077 666 0502', { priorCategory: 'B', priorLicenceDate: issued.toString() });
    expect(r.status).toBe(400);
    expect(r.body.parameter).toBe('priorLicenceDate');
    expect(r.body.detail).toContain('held for 2 years');
  });

  it('from age 20 (the licence at 21)', async () => {
    const r = await enrol('077 666 0503', { dob: today().minusYears(19).toString(), priorCategory: 'B1', priorLicenceDate: today().minusYears(2).minusDays(1).toString() });
    expect(r.body.parameter).toBe('dob');
  });

  it('an eligible applicant enrols, and their licence is on record', async () => {
    const r = await enrol('077 666 0504', { priorCategory: 'B', priorLicenceDate: today().minusYears(3).toString() }).then((x) => x.status === 201 ? x : Promise.reject(new Error(JSON.stringify(x.body))));
    const row = (await t.db.query('SELECT prior_category, prior_licence_date::text FROM enrolment WHERE id = $1', [r.body.enrolmentId])).rows[0];
    expect(row).toEqual({ prior_category: 'B', prior_licence_date: today().minusYears(3).toString() });
  });

  it('the trial waits for age 21 on a heavy course', async () => {
    const owner = await t.signIn(OWNER);
    const sunil = id('ins-01');
    await t.db.query("INSERT INTO instructor_class (instructor_id, cls) VALUES ($1, 'C') ON CONFLICT DO NOTHING", [sunil]);
    try {
      const pkg = (await save({ categories: ['C1'], name: 'Light lorry' })).body;
      const dob = today().minusYears(20).minusMonths(6); // 20½: past the 3-month wait, not yet 21
      const e = (
        await t.http
          .post(`/api/v1/schools/${LDA}/enrolments`)
          .set(owner.auth)
          .send({ name: 'Young Heavy', phone: '077 666 0507', dob: dob.toString(), packageId: pkg.id, deposit: 30000, method: 'cash', startStage: 'training', permitDate: today().minusMonths(4).toString(), priorCategory: 'B', priorLicenceDate: today().minusYears(2).minusMonths(1).toString() })
          .expect(201)
      ).body.enrolmentId;
      const r = await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/stage`).set(owner.auth).send({ to: 'trial' }).expect(422);
      expect(r.body).toMatchObject({ code: 'trial-not-yet', from: dob.plusYears(21).toString() });
    } finally {
      await t.db.query("DELETE FROM instructor_class WHERE instructor_id = $1 AND cls = 'C'", [sunil]);
    }
  });
});

describe('lessons across a package\'s vehicles', () => {
  it('a car + motorcycle student can be booked on a motorcycle', async () => {
    const owner = await t.signIn(OWNER);
    const pkg = (await save({ categories: ['B', 'A1', 'A'], name: 'Car and bike' })).body;
    const e = (
      await t.http
        .post(`/api/v1/schools/${LDA}/enrolments`)
        .set(owner.auth)
        .send({ name: 'Combo Learner', phone: '077 666 0506', packageId: pkg.id, deposit: 30000, method: 'cash', startStage: 'training', permitDate: today().minusMonths(1).toString() })
        .expect(201)
    ).body.enrolmentId;
    const instructorId = await t.db.query('SELECT instructor_id FROM enrolment WHERE id = $1', [e]).then((r) => r.rows[0].instructor_id);
    const start = today().plusWeeks(10).with(TemporalAdjusters.nextOrSame(DayOfWeek.WEDNESDAY)).atTime(LocalTime.of(9, 30)).atZone(COLOMBO).toInstant().toString();
    const bike = await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(owner.auth).send({ enrolmentId: e, start, instructorId, vehicleId: id('veh-05') });
    expect(bike.body.problems ?? []).not.toContain('vehicle_class');
    // A three-wheeler isn't part of this package.
    const tuk = (await t.db.query("SELECT id FROM vehicle WHERE school_id = $1 AND cls = 'B1' LIMIT 1", [LDA])).rows[0]?.id;
    if (tuk) expect((await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(owner.auth).send({ enrolmentId: e, start, instructorId, vehicleId: tuk })).body.problems).toContain('vehicle_class');
  });
});
