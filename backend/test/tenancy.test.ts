/** Ports of OwnerToolsTests and SchoolSetupTests. Each test restores what it changes. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DayOfWeek, LocalDate, LocalTime, TemporalAdjusters, ZoneId } from '@js-joda/core';
import '@js-joda/timezone';
import { FRONT_DESK, id, INSTRUCTOR, OWNER, startApp, type Session, type TestApp } from './support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

const COLOMBO = ZoneId.of('Asia/Colombo');
const LDA = id('sch-01');
const today = () => LocalDate.now(COLOMBO);
const scalar = async (sql: string, params: unknown[] = []) => Object.values((await t.db.query(sql, params)).rows[0])[0];
const settings = (s: Session, body: object) => t.http.put(`/api/v1/schools/${LDA}/settings`).set(s.auth).send(body);
const profile = (s: Session, body: object) => t.http.patch(`/api/v1/schools/${LDA}/profile`).set(s.auth).send(body);
const portal = async (s: Session) => (await t.http.get(`/api/v1/schools/${LDA}/portal`).set(s.auth).expect(200)).body;
const publicLda = async () => (await t.http.get('/api/v1/public/schools/lanka-drive-academy').expect(200)).body;
const roles = async (s: Session) => (await t.http.get('/api/v1/auth/me').set(s.auth)).body.grants.map((g: { role: string }) => g.role);

describe('owner tools', () => {
  it('the owner changes booking rules within the slider ranges', async () => {
    const owner = await t.signIn(OWNER);
    try {
      const r = await settings(owner, { cancelCutoffHours: 24, depositPercent: 40 }).expect(200);
      expect(r.body.cancelCutoffHours).toBe(24);
      expect(r.body.depositPercent).toBe(40);
      const p = await portal(owner);
      expect(p.settings.cancelCutoffHours).toBe(24);
      expect(p.settings.bookingBalanceLimit).toBe(25000);
      expect((await settings(owner, { depositPercent: 7 }).expect(400)).body.parameter).toBe('depositPercent');
    } finally {
      await settings(owner, { cancelCutoffHours: 12, depositPercent: 30 }).expect(200);
    }
  });

  it('only the owner changes rules, not the front desk', async () => {
    await settings(await t.signIn(FRONT_DESK), { cancelCutoffHours: 24 }).expect(403);
  });

  it('the balance limit is per school and blocks bookings', async () => {
    const owner = await t.signIn(OWNER);
    const day = today().plusWeeks(11).with(TemporalAdjusters.nextOrSame(DayOfWeek.MONDAY));
    const start = day.atTime(LocalTime.of(8, 30)).atZone(COLOMBO).toInstant().toString();
    try {
      await settings(owner, { bookingBalanceLimit: 0 }).expect(200);
      const r = await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(owner.auth).send({ enrolmentId: id('enr-02'), start, vehicleId: id('veh-01') }).expect(422);
      expect(r.body.problems).toContain('balance');
    } finally {
      await settings(owner, { bookingBalanceLimit: 25000 }).expect(200);
    }
  });

  it('the tagline shows on the public profile', async () => {
    const owner = await t.signIn(OWNER);
    try {
      await profile(owner, { tagline: 'Patient instructors, real Colombo roads.' }).expect(204);
      expect((await publicLda()).school.tagline).toBe('Patient instructors, real Colombo roads.');
    } finally {
      await profile(owner, { tagline: 'Calm instructors, real Colombo roads.' }).expect(204);
    }
  });

  it("hidden packages leave the public profile and can't be enrolled in online", async () => {
    const owner = await t.signIn(OWNER);
    const bike = id('pkg-01-3');
    const visible = (v: boolean) => t.http.patch(`/api/v1/schools/${LDA}/packages/${bike}`).set(owner.auth).send({ visible: v });
    try {
      expect((await visible(false).expect(200)).body.visible).toBe(false);
      expect((await publicLda()).packages.map((p: { id: string }) => p.id)).not.toContain(bike);
      const learner = await t.signInFresh('077 888 0601');
      await t.http
        .post('/api/v1/me/enrolments')
        .set(learner.auth)
        .send({ schoolSlug: 'lanka-drive-academy', packageId: bike, name: 'Hidden Package', nic: '199812345678', dob: '1998-01-01', consent: true })
        .expect(404);
      expect((await portal(owner)).packages.map((p: { id: string }) => p.id)).toContain(bike);
    } finally {
      await visible(true).expect(200);
    }
  });

  it('the staff roster comes from the database, owner first', async () => {
    const p = await portal(await t.signIn(OWNER));
    expect(p.staff).toHaveLength(7);
    expect(p.staff[3].role).toBe('instructor');
    expect(p.staff[0].name).toBe('Pradeep Rodrigo');
    expect(p.staff[0].role).toBe('owner');
  });

  it('approved leave blocks that day and can only be decided once', async () => {
    const chandani = await t.signIn(INSTRUCTOR);
    const desk = await t.signIn(FRONT_DESK);
    const day = today().plusWeeks(12).with(TemporalAdjusters.nextOrSame(DayOfWeek.WEDNESDAY));
    const leaveId = (await t.http.post('/api/v1/instructor/me/leave').set(chandani.auth).send({ date: day.toString(), reason: 'Family wedding' }).expect(201)).body.id;
    expect((await portal(desk)).leave.filter((l: { id: string }) => l.id === leaveId).map((l: { status: string }) => l.status)).toContain('requested');
    const decide = (school: string, approve: boolean) => t.http.post(`/api/v1/schools/${school}/leave/${leaveId}/decision`).set(desk.auth).send({ approve });
    expect((await decide(LDA, true).expect(200)).body.status).toBe('approved');
    await decide(LDA, false).expect(422);
    const start = day.atTime(LocalTime.of(9, 30)).atZone(COLOMBO).toInstant().toString();
    const r = await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(desk.auth).send({ enrolmentId: id('enr-01'), start, instructorId: id('ins-02'), vehicleId: id('veh-02') });
    expect(r.body.problems).toContain('instructor_leave');
    await decide(id('sch-02'), true).expect(403);
  });

  it('reminders are sent by SMS', async () => {
    const desk = await t.signIn(FRONT_DESK);
    expect((await t.http.post(`/api/v1/schools/${LDA}/enrolments/${id('enr-05')}/reminder`).set(desk.auth).expect(200)).body.sent).toBe(1);
    const n = (await t.http.post(`/api/v1/schools/${LDA}/payments/reminders`).set(desk.auth).expect(200)).body.sent as number;
    expect(n).toBeGreaterThanOrEqual(3); // enr-05, enr-13 and enr-19 are overdue in the demo
    expect(Number(await scalar("SELECT COUNT(*) FROM notification_outbox WHERE template_key = 'payment.overdue'"))).toBeGreaterThanOrEqual(n);
  });
});

describe('school setup', () => {
  it('an added staff member signs in with their phone and loses access when removed', async () => {
    const owner = await t.signIn(OWNER);
    try {
      const created = await t.http.post(`/api/v1/schools/${LDA}/staff`).set(owner.auth).send({ name: 'Tharindu Desk', phone: '077 555 0711', role: 'front_desk' }).expect(201);
      expect(created.body.role).toBe('front_desk');
      expect(created.body.hasAccount).toBe(true);
      const sid = created.body.id;
      const desk = await t.signInFresh('077 555 0711');
      expect(await roles(desk)).toContain('FRONT_DESK');
      await t.http.get(`/api/v1/schools/${LDA}/portal`).set(desk.auth).expect(200);
      expect((await portal(owner)).staff.map((s: { name: string }) => s.name)).toContain('Tharindu Desk');
      expect((await t.http.put(`/api/v1/schools/${LDA}/staff/${sid}`).set(owner.auth).send({ name: 'Tharindu Perera', role: 'accountant' }).expect(200)).body.role).toBe('accountant');
      const after = await roles(await t.signInFresh('077 555 0711'));
      expect(after).toContain('ACCOUNTANT');
      expect(after).not.toContain('FRONT_DESK');
      const dup = await t.http.post(`/api/v1/schools/${LDA}/staff`).set(owner.auth).send({ name: 'Again', phone: '0775550711', role: 'front_desk' }).expect(409);
      expect(dup.body.code).toBe('duplicate-staff');
      await t.http.delete(`/api/v1/schools/${LDA}/staff/${sid}`).set(owner.auth).expect(204);
      await t.http.get(`/api/v1/schools/${LDA}/portal`).set((await t.signInFresh('077 555 0711')).auth).expect(403);
    } finally {
      await t.db.query("DELETE FROM membership WHERE school_id = $1 AND user_id = (SELECT id FROM user_account WHERE phone = '+94775550711')", [LDA]);
      await t.db.query("DELETE FROM staff_member WHERE school_id = $1 AND phone = '+94775550711'", [LDA]);
    }
  });

  it('the school always keeps an owner and only owners manage staff', async () => {
    const pradeep = await scalar("SELECT id FROM staff_member WHERE school_id = $1 AND role = 'owner'", [LDA]);
    expect((await t.http.delete(`/api/v1/schools/${LDA}/staff/${pradeep}`).set((await t.signIn(OWNER)).auth).expect(409)).body.code).toBe('last-owner');
    await t.http.post(`/api/v1/schools/${LDA}/staff`).set((await t.signIn(FRONT_DESK)).auth).send({ name: 'X', phone: '077 555 0712', role: 'owner' }).expect(403);
  });

  it('branches are added with a map location', async () => {
    const owner = await t.signIn(OWNER);
    try {
      const created = await t.http
        .post(`/api/v1/schools/${LDA}/branches`)
        .set(owner.auth)
        .send({ name: 'Maharagama', address: '12 High Level Road, Maharagama', town: 'Maharagama', hours: 'Mon–Sat 7 am – 6 pm', location: '6.8480, 79.9265' })
        .expect(201);
      expect(created.body.lat).toBe(6.848);
      const bid = created.body.id;
      const upd = await t.http.put(`/api/v1/schools/${LDA}/branches/${bid}`).set(owner.auth).send({ name: 'Maharagama town', address: '14 High Level Road', town: 'Maharagama', location: '6.85, 79.93' }).expect(200);
      expect(upd.body.name).toBe('Maharagama town');
      expect((await publicLda()).branches.map((b: { name: string }) => b.name)).toContain('Maharagama town');
      const london = await t.http.post(`/api/v1/schools/${LDA}/branches`).set(owner.auth).send({ name: 'London', address: '1 Strand', town: 'London', location: '51.5, -0.12' }).expect(400);
      expect(london.body.parameter).toBe('location');
    } finally {
      await t.db.query("DELETE FROM branch WHERE school_id = $1 AND town = 'Maharagama'", [LDA]);
    }
  });

  it('the owner edits the public profile', async () => {
    const owner = await t.signIn(OWNER);
    const about = await scalar('SELECT about FROM school WHERE id = $1', [LDA]);
    try {
      await profile(owner, { about: 'New about text.', languages: ['en', 'si'], yearsActive: 15 }).expect(204);
      const s = (await publicLda()).school;
      expect(s.about).toBe('New about text.');
      expect(s.languages[0]).toBe('en');
      expect(s.yearsActive).toBe(15);
      expect((await profile(owner, { languages: [] }).expect(400)).body.parameter).toBe('languages');
    } finally {
      await profile(owner, { about, languages: ['si', 'en', 'ta'], yearsActive: 14 }).expect(204);
    }
  });

  it('an added instructor can be booked and signs in to the app', async () => {
    const owner = await t.signIn(OWNER);
    const expiry = today().plusYears(2).toString();
    const body = (phone: string, exp: string) => ({ branchId: id('br-01'), name: 'Nimal Silva', gender: 'male', phone, licenceNo: 'di-wp-9001', licenceExpiry: exp, years: 3, languages: ['si', 'en'], classes: ['B'] });
    const names = async () => (await publicLda()).instructors.map((i: { name: string }) => i.name);
    try {
      const created = await t.http.post(`/api/v1/schools/${LDA}/instructors`).set(owner.auth).send(body('077 555 0721', expiry)).expect(201);
      expect(created.body.licenceNo).toBe('DI-WP-9001');
      const iid = created.body.id;
      expect(Number(await scalar('SELECT COUNT(*) FROM instructor_availability WHERE instructor_id = $1', [iid])), 'Mon-Sat, four day parts').toBe(24);
      expect(await names()).toContain('Nimal Silva');
      await t.http.get('/api/v1/instructor/me/portal').set((await t.signInFresh('077 555 0721')).auth).expect(200);
      expect((await t.http.post(`/api/v1/schools/${LDA}/instructors`).set(owner.auth).send(body('077 555 0722', expiry)).expect(409)).body.code).toBe('duplicate-licence');
      const renewed = today().plusYears(5).toString();
      expect((await t.http.put(`/api/v1/schools/${LDA}/instructors/${iid}`).set(owner.auth).send(body('077 555 0721', renewed)).expect(200)).body.licenceExpiry).toBe(renewed);
      await t.http.delete(`/api/v1/schools/${LDA}/instructors/${iid}`).set(owner.auth).expect(204);
      expect(await names()).not.toContain('Nimal Silva');
      await t.http.get('/api/v1/instructor/me/portal').set((await t.signInFresh('077 555 0721')).auth).expect(403);
    } finally {
      await t.db.query("DELETE FROM membership WHERE user_id = (SELECT id FROM user_account WHERE phone = '+94775550721')");
      await t.db.query("DELETE FROM instructor WHERE licence_no = 'DI-WP-9001'");
    }
  });

  it("an instructor with students can't be removed", async () => {
    const r = await t.http.delete(`/api/v1/schools/${LDA}/instructors/${id('ins-02')}`).set((await t.signIn(OWNER)).auth).expect(422);
    expect(r.body.code).toBe('instructor-in-use');
  });

  it('search by class follows the packages', async () => {
    const owner = await t.signIn(OWNER);
    const slugs = async () => (await t.http.get('/api/v1/public/schools?cls=C').expect(200)).body.map((s: { slug: string }) => s.slug);
    expect(await slugs()).not.toContain('lanka-drive-academy');
    try {
      await t.http
        .post(`/api/v1/schools/${LDA}/packages`)
        .set(owner.auth)
        .send({ cls: 'C', name: 'Lorry — manual', transmission: 'manual', lessons: 20, theoryHours: 10, durationWeeks: 12, price: 95000 })
        .expect(201);
      expect(await slugs()).toContain('lanka-drive-academy');
    } finally {
      await t.db.query("DELETE FROM training_package WHERE school_id = $1 AND name = 'Lorry — manual'", [LDA]);
    }
  });
});
