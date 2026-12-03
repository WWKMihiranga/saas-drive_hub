/** Ports of PublicMarketplaceTests, PackageEditingTests and VehicleEditingTests. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalDate, ZoneId } from '@js-joda/core';
import '@js-joda/timezone';
import { FRONT_DESK, id, INSTRUCTOR, OWNER, startApp, type Session, type TestApp } from './support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

const COLOMBO = ZoneId.of('Asia/Colombo');
const LDA = id('sch-01');
const json = (s: Session | null, method: 'post' | 'put', path: string, body: string) => {
  const req = t.http[method](path).set('Content-Type', 'application/json');
  if (s) req.set(s.auth);
  return req.send(body);
};
const schools = async (query: Record<string, string> = {}) => (await t.http.get('/api/v1/public/schools').query(query).expect(200)).body as Record<string, any>[];
const slugs = (list: Record<string, any>[]) => list.map((s) => s.slug);
const publicLda = async () => (await t.http.get('/api/v1/public/schools/lanka-drive-academy').expect(200)).body;

describe('public marketplace', () => {
  it('lists active schools in featured order with card data', async () => {
    const r = await schools();
    expect(r).toHaveLength(7);
    expect(slugs(r)).not.toContain('pearl-city-heavy-vehicles');
    expect(r[0].id).toBe(LDA);
    expect(r[0].name).toBe('Lanka Drive Academy');
    expect(r[0].languages).toEqual(['si', 'en', 'ta']);
    expect(r[0].classes).toEqual(['B', 'A', 'B1']);
    expect(r[0].photos).toEqual(['womanAtWheel', 'whiteSedan', 'cone']);
    expect(r[0].plan).toBe('growth');
    expect(r[0].rating).toBe(4.8);
    expect(r[0].fromPrice.all).toBe(18500);
    expect(r[0].fromPrice.B).toBe(38500);
    expect(r[0].pin.lat).toBe(6.872);
    for (const town of ['Nugegoda', 'Kottawa', 'Maharagama']) expect(r[0].serviceTowns).toContain(town);
    expect(r[1].slug).toBe('green-lane-driving-school');
    expect(r[0].appliedAt).toBeDefined();
  });

  it('the town filter matches home town, branches and nearby towns', async () => {
    expect(slugs(await schools({ town: 'Kelaniya', sort: 'rating' }))).toEqual(['lagoon-side-driving-school', 'kelani-motor-training']);
    expect(slugs(await schools({ town: 'Kottawa' }))).toEqual(['lanka-drive-academy', 'green-lane-driving-school']);
  });

  it('other filters and sorts', async () => {
    expect(slugs(await schools({ cls: 'C' }))).toEqual(['kelani-motor-training']);
    const a = await schools({ cls: 'A', sort: 'price' });
    expect(a[0].slug).toBe('green-lane-driving-school');
    expect(a[0].fromPrice.A).toBe(15500);
    expect(await schools({ lang: 'ta' })).toHaveLength(4);
    const female = await schools({ female: 'true' });
    expect(female).toHaveLength(4);
    expect(female.every((s) => s.femaleInstructors === true)).toBe(true);
    expect((await schools({ sort: 'pass' }))[0].passRate).toBe(86);
  });

  it('rejects unknown filter values', async () => {
    const r = await t.http.get('/api/v1/public/schools').query({ cls: 'Z' }).expect(400);
    expect(r.body.code).toBe('invalid-parameter');
    expect(r.body.parameter).toBe('cls');
  });

  it('the profile has branches, instructors and packages but no licence details', async () => {
    const r = await publicLda();
    expect(r.school.id).toBe(LDA);
    expect(r.branches.map((b: { name: string }) => b.name)).toEqual(['Nugegoda (main)', 'Kottawa']);
    expect(r.instructors).toHaveLength(4);
    expect(r.instructors[1].name).toBe('Chandani Perera');
    expect(r.instructors[0]).not.toHaveProperty('licenceNo');
    expect(r.instructors[0]).not.toHaveProperty('licenceExpiry');
    expect(r.packages.map((p: { name: string }) => p.name)).toEqual(['Car (manual)', 'Car (automatic)', 'Motorcycle', 'Three-wheeler']);
    expect(r.packages[1].popular).toBe(true);
    expect(r.packages[1].price).toBe(44000);
  });

  it('pending and unknown schools are not found', async () => {
    await t.http.get('/api/v1/public/schools/pearl-city-heavy-vehicles').expect(404);
    expect((await t.http.get('/api/v1/public/schools/no-such-school').expect(404)).body.code).toBe('not-found');
  });

  it('reviews newest first and filterable by class', async () => {
    const all = (await t.http.get('/api/v1/public/schools/lanka-drive-academy/reviews').expect(200)).body;
    expect(all).toHaveLength(6);
    expect(all[0].author).toBe('Mohamed R.');
    expect(all[0].text).toBeDefined();
    const a = (await t.http.get('/api/v1/public/schools/lanka-drive-academy/reviews').query({ cls: 'A' }).expect(200)).body;
    expect(a.every((r: { cls: string }) => r.cls === 'A')).toBe(true);
  });

  it('featured reviews are the latest across schools', async () => {
    const r = (await t.http.get('/api/v1/public/reviews/featured').expect(200)).body;
    expect(r).toHaveLength(6);
    expect(r.every((x: { schoolName: string }) => x.schoolName === 'Lanka Drive Academy')).toBe(true);
  });

  it('home stats', async () => {
    const r = (await t.http.get('/api/v1/public/stats').expect(200)).body;
    expect(r.activeSchools).toBe(7);
    expect(r.avgPassRate).toBe(81);
    expect(r.carFrom).toBe(34500);
    expect(r.classes.A.manualFrom).toBe(16000);
    expect(r.classes.A.autoFrom).toBe(15500);
    expect(r.classes.B.autoFrom).toBe(41500);
    expect(r.classes.C.manualFrom).toBe(68000);
    expect(r.classes.C.autoFrom).toBeUndefined();
    expect(r.classes.C.avgLessons).toBe(20);
  });

  it('leads are validated and stored', async () => {
    const ok = await t.http.post('/api/v1/public/leads').send({ name: 'Kamal Perera', school: 'Kamal Driving', phone: '077 123 4567', town: 'Matara' }).expect(201);
    expect(ok.body.id).toBeDefined();
    const bad = await t.http.post('/api/v1/public/leads').send({ name: '', school: 'X', phone: 'abc', town: 'Matara' }).expect(400);
    expect(bad.body.errors).toHaveLength(2);
  });
});

describe('package editing', () => {
  const NAME = 'Car (automatic, weekend)';
  const body = (name: string, lessons: number, price: string) =>
    `{"cls":"B","name":"${name}","transmission":"auto","lessons":${lessons},"theoryHours":6,"durationWeeks":10,"price":${price},"instalments":true,"trialVehicle":true,"popular":false}`;

  it('the owner adds a package and it shows on the public profile', async () => {
    const owner = await t.signIn(OWNER);
    try {
      const created = await json(owner, 'post', `/api/v1/schools/${LDA}/packages`, body(NAME, 12, '41000')).expect(201);
      expect(created.body.name).toBe(NAME);
      expect(created.body.visible).toBe(true);
      const pid = created.body.id;
      expect((await publicLda()).packages.map((p: { name: string }) => p.name)).toContain(NAME);
      const upd = await json(owner, 'put', `/api/v1/schools/${LDA}/packages/${pid}`, body(NAME, 14, '43500')).expect(200);
      expect(upd.body.lessons).toBe(14);
      expect(upd.body.price).toBe(43500);
      expect((await publicLda()).packages.find((p: { id: string }) => p.id === pid).price).toBe(43500);
    } finally {
      await t.db.query('DELETE FROM training_package WHERE school_id = $1 AND name = $2', [LDA, NAME]);
    }
  });

  it('each field is checked', async () => {
    const owner = await t.signIn(OWNER);
    const bad = async (b: string, parameter: string) => expect((await json(owner, 'post', `/api/v1/schools/${LDA}/packages`, b).expect(400)).body.parameter).toBe(parameter);
    await bad(body(' ', 12, '41000'), 'name');
    await bad(body(NAME, 0, '41000'), 'lessons');
    await bad(body(NAME, 12, '0'), 'price');
    await bad(body(NAME, 12, '41000.50'), 'price');
    await bad(body(NAME, 12, '41000').replace('"durationWeeks":10', '"durationWeeks":0'), 'durationWeeks');
  });

  it('only the owner sets packages, not the front desk', async () => {
    await json(await t.signIn(FRONT_DESK), 'post', `/api/v1/schools/${LDA}/packages`, body(NAME, 12, '41000')).expect(403);
  });
});

describe('vehicle editing', () => {
  const BRANCH = id('br-01');
  const body = (branch: string, reg: string, insurance: string) => {
    const next = LocalDate.now(COLOMBO).plusYears(1).toString();
    return `{"branchId":"${branch}","reg":"${reg}","model":"Toyota Vitz","cls":"B","transmission":"auto","revenueExpiry":"${next}","insuranceExpiry":"${insurance}","emissionExpiry":"${next}"}`;
  };

  it('the office adds a vehicle and updates its documents', async () => {
    const owner = await t.signIn(OWNER);
    const insurance = LocalDate.now(COLOMBO).plusMonths(6).toString();
    try {
      const created = await json(owner, 'post', `/api/v1/schools/${LDA}/vehicles`, body(BRANCH, '  wp   cad-9001 ', insurance)).expect(201);
      expect(created.body.reg).toBe('WP CAD-9001');
      expect(created.body.status).toBe('active');
      expect(created.body.insuranceExpiry).toBe(insurance);
      const vid = created.body.id;
      expect((await t.http.get(`/api/v1/schools/${LDA}/portal`).set(owner.auth)).body.vehicles.map((v: { reg: string }) => v.reg)).toContain('WP CAD-9001');
      const renewed = LocalDate.now(COLOMBO).plusYears(1).plusMonths(6).toString();
      expect((await json(await t.signIn(FRONT_DESK), 'put', `/api/v1/schools/${LDA}/vehicles/${vid}`, body(BRANCH, 'WP CAD-9001', renewed)).expect(200)).body.insuranceExpiry).toBe(renewed);
      expect((await json(owner, 'post', `/api/v1/schools/${LDA}/vehicles`, body(BRANCH, 'WP CAD-9001', insurance)).expect(409)).body.code).toBe('duplicate-vehicle');
    } finally {
      await t.db.query("DELETE FROM vehicle WHERE school_id = $1 AND reg = 'WP CAD-9001'", [LDA]);
    }
  });

  it('each field is checked', async () => {
    const owner = await t.signIn(OWNER);
    const other = (await t.db.query('SELECT id FROM branch WHERE school_id = $1 LIMIT 1', [id('sch-02')])).rows[0].id;
    const ok = LocalDate.now(COLOMBO).plusYears(1).toString();
    const bad = async (b: string, parameter: string) => expect((await json(owner, 'post', `/api/v1/schools/${LDA}/vehicles`, b).expect(400)).body.parameter).toBe(parameter);
    await bad(body(other, 'WP CAD-9002', ok), 'branchId');
    await bad(body(BRANCH, '!!', ok), 'reg');
    await bad(body(BRANCH, 'WP CAD-9002', '2099-01-01'), 'insuranceExpiry');
    await bad(body(BRANCH, 'WP CAD-9002', ok).replace('"Toyota Vitz"', '" "'), 'model');
    await bad(body(BRANCH, 'WP CAD-9002', ok).replace('"auto"', '"cvt"'), 'transmission');
  });

  it('instructors cannot edit the fleet', async () => {
    await json(await t.signIn(INSTRUCTOR), 'post', `/api/v1/schools/${LDA}/vehicles`, body(BRANCH, 'WP CAD-9003', LocalDate.now(COLOMBO).plusYears(1).toString())).expect(403);
  });
});
