/** Ports of AdminPlatformTests and AdminToolsTests. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { id, OWNER, startApp, type Session, type TestApp } from './support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

const LDA = id('sch-01');
const PENDING = id('sch-08');
const scalar = async (sql: string, params: unknown[] = []) => Object.values((await t.db.query(sql, params)).rows[0])[0];
const plans = (growth: number) => [
  { code: 'starter', name: 'Starter', price: 4900, students: 60, sms: 300, branches: 1 },
  { code: 'growth', name: 'Growth', price: growth, students: 250, sms: 1500, branches: 2 },
  { code: 'multi', name: 'Multi-branch', price: 19900, students: 0, sms: 6000, branches: 0 },
];
const putPlans = (s: Session, growth: number) => t.http.put('/api/v1/admin/plans').set(s.auth).send(plans(growth));
const putRules = (s: Session, body: object) => t.http.put('/api/v1/admin/licence-rules').set(s.auth).send(body);

describe('admin platform', () => {
  it('overview figures come from real data', async () => {
    const p = (await t.http.get('/api/v1/admin/portal').set((await t.admin()).auth).expect(200)).body;
    expect(p.platform.growth).toHaveLength(6);
    expect(p.platform.growth[5].value).toBe(7);
    expect(p.platform.growth[0].value).toBe(1);
    expect(p.platform.liveDelta).toBe(17);
    expect(p.platform.smsAllowance).toBe(300 * 3 + 1500 * 3 + 6000);
    expect(p.licenceRules.maxWrittenAttempts).toBe(3);
    expect(p.plans).toHaveLength(3);
  });

  it('the admin edits plans and the change is audited', async () => {
    const admin = await t.admin();
    try {
      const r = await putPlans(admin, 10900).expect(200);
      expect(r.body[1].price).toBe(10900);
      expect(r.body[2].students).toBe(0);
      expect((await t.http.get('/api/v1/admin/portal').set(admin.auth)).body.plans[1].price).toBe(10900);
      expect(await scalar("SELECT max_students IS NULL FROM plan WHERE code = 'multi'")).toBe(true);
      const audit = (await t.http.get('/api/v1/admin/audit').set(admin.auth).expect(200)).body;
      expect(audit[0].action).toBe('plan.update');
      expect(audit[0].actorName).toBe('Nadia (DriveHub)');
      await putPlans(admin, -1).expect(400);
    } finally {
      await putPlans(admin, 9900).expect(200);
    }
  });

  it('only admins see platform screens', async () => {
    const owner = await t.signIn(OWNER);
    await t.http.get('/api/v1/admin/plans').set(owner.auth).expect(403);
    await putRules(owner, { noviceMonthlyCap: 1 }).expect(403);
    await t.http.get('/api/v1/admin/audit').set(owner.auth).expect(403);
  });

  it('rule library changes apply at once and keep history', async () => {
    const admin = await t.admin();
    const owner = await t.signIn(OWNER);
    // One new learner this month first, so a cap of 1 is reached on any day (the seed's enrolments
    // are back-dated, so early in a month there may be none yet).
    await t.http.post(`/api/v1/schools/${LDA}/enrolments`).set(owner.auth).send({ name: 'This Month', phone: '077 000 0200', packageId: id('pkg-01-1'), deposit: 0, method: 'cash' }).expect(201);
    try {
      expect((await putRules(admin, { noviceMonthlyCap: 1 }).expect(200)).body.noviceMonthlyCap).toBe(1);
      expect((await t.http.get(`/api/v1/schools/${LDA}/portal`).set(owner.auth)).body.licenceRules.noviceMonthlyCap).toBe(1);
      await t.http.post(`/api/v1/schools/${LDA}/enrolments`).set(owner.auth).send({ name: 'Capped Learner', phone: '077 000 0201', packageId: id('pkg-01-1'), deposit: 0, method: 'cash' }).expect(422);
      expect(Number(await scalar("SELECT COUNT(*) FROM licence_rule WHERE rule_key = 'noviceMonthlyCap' AND school_id IS NULL"))).toBe(2);
      expect((await putRules(admin, { minAgeTrial: 12 }).expect(400)).body.parameter).toBe('minAgeTrial');
    } finally {
      await putRules(admin, { noviceMonthlyCap: 40 }).expect(200);
    }
  });

  it('applications are approved or rejected and the owner is told', async () => {
    const admin = await t.admin();
    const since = new Date(Date.now() - 1);
    const setStatus = (status: string) => t.http.post(`/api/v1/admin/schools/${PENDING}/status`).set(admin.auth).send({ status });
    try {
      await setStatus('rejected').expect(204);
      expect((await setStatus('suspended').expect(409)).body.code).toBe('invalid-transition');
      await setStatus('active').expect(204);
      expect(
        Number(
          await scalar(
            `SELECT COUNT(*) FROM notification_outbox WHERE school_id = $1 AND phone = '+94771000008'
             AND template_key IN ('school.rejected', 'school.approved') AND created_at >= $2`,
            [PENDING, since],
          ),
        ),
      ).toBe(2);
      expect(Number(await scalar("SELECT COUNT(*) FROM audit_log WHERE action = 'school.status' AND target_id = $1 AND at >= $2", [PENDING, since]))).toBe(2);
      await t.http.get(`/api/v1/schools/${PENDING}/portal`).set((await t.signInFresh('077 100 0008')).auth).expect(200);
    } finally {
      await t.db.query('DELETE FROM membership WHERE school_id = $1', [PENDING]);
      await t.db.query("UPDATE school SET status = 'pending', verified = FALSE, approved_at = NULL WHERE id = $1", [PENDING]);
    }
  });
});

describe('admin tools', () => {
  it('admins add another admin who signs in and changes their password', async () => {
    const nadia = await t.admin();
    try {
      const r = await t.http.post('/api/v1/admin/admins').set(nadia.auth).send({ name: 'Ravi', email: 'Ravi@DriveHub.lk', password: 'first-password-1' }).expect(201);
      expect(r.body.email).toBe('ravi@drivehub.lk');
      const ravi = r.body.id;
      const login = await t.http.post('/api/v1/auth/password').send({ email: 'ravi@drivehub.lk', password: 'first-password-1' }).expect(200);
      const auth = { Authorization: `Bearer ${login.body.accessToken}` };
      const wrong = await t.http.post('/api/v1/auth/password/change').set(auth).send({ current: 'wrong', next: 'second-password-2' }).expect(400);
      expect(wrong.body.parameter).toBe('current');
      await t.http.post('/api/v1/auth/password/change').set(auth).send({ current: 'first-password-1', next: 'second-password-2' }).expect(204);
      await t.http.delete(`/api/v1/admin/admins/${ravi}`).set(auth).expect(409);
      expect((await t.http.get('/api/v1/admin/admins').set(nadia.auth)).body.map((a: { email: string }) => a.email)).toContain('ravi@drivehub.lk');
      await t.http.delete(`/api/v1/admin/admins/${ravi}`).set(nadia.auth).expect(204);
      await t.http.get('/api/v1/admin/admins').set((await t.signIn(OWNER)).auth).expect(403);
    } finally {
      await t.db.query("DELETE FROM membership WHERE user_id = (SELECT id FROM user_account WHERE email = 'ravi@drivehub.lk')");
      await t.db.query("DELETE FROM refresh_token WHERE user_id = (SELECT id FROM user_account WHERE email = 'ravi@drivehub.lk')");
      await t.db.query("DELETE FROM user_account WHERE email = 'ravi@drivehub.lk'");
    }
  });

  it('leads are followed up', async () => {
    await t.http.post('/api/v1/public/leads').send({ name: 'Lead Test', school: 'Test Driving', phone: '077 666 1101', town: 'Galle' }).expect(201);
    const lead = await scalar("SELECT id FROM sales_lead WHERE name = 'Lead Test'");
    try {
      const r = await t.http.patch(`/api/v1/admin/leads/${lead}`).set((await t.admin()).auth).send({ status: 'contacted', note: 'Called, demo on Friday' }).expect(200);
      expect(r.body.status).toBe('contacted');
      expect(r.body.note).toBe('Called, demo on Friday');
      await t.http.patch(`/api/v1/admin/leads/${lead}`).set((await t.admin()).auth).send({ status: 'maybe' }).expect(400);
    } finally {
      await t.db.query("DELETE FROM sales_lead WHERE name = 'Lead Test'");
    }
  });

  it('a school can have its own intake cap', async () => {
    const admin = await t.admin();
    const rules = (body: object) => t.http.put(`/api/v1/admin/schools/${LDA}/licence-rules`).set(admin.auth).send(body);
    try {
      const r = await rules({ noviceMonthlyCap: 60 }).expect(200);
      expect(r.body.filter((x: { key: string }) => x.key === 'noviceMonthlyCap').map((x: { override: number }) => x.override)).toContain(60);
      await rules({ noviceMonthlyCap: null }).expect(200);
      const now = (await t.http.get(`/api/v1/admin/schools/${LDA}/licence-rules`).set(admin.auth).expect(200)).body;
      expect(now.filter((x: { override?: number }) => x.override)).toEqual([]);
    } finally {
      await t.db.query('DELETE FROM licence_rule WHERE school_id = $1', [LDA]);
    }
  });

  it('a new school registers and is set up while pending', async () => {
    const applicant = await t.signInFresh('077 666 1201');
    try {
      const r = await t.http
        .post('/api/v1/me/school-application')
        .set(applicant.auth)
        .send({
          name: 'Galle Fort Driving School', town: 'Galle', district: 'Galle', dmtReg: 'dmt/sp/ds/0999', phone: '091 223 4455',
          languages: ['si', 'en'], ownerName: 'Kumari Jayasinghe', address: '12 Church St, Galle', location: '6.0270, 80.2170',
        })
        .expect(201);
      expect(r.body.slug).toBe('galle-fort-driving-school');
      expect(r.body.status).toBe('pending');
      const school = r.body.schoolId;
      const owner = await t.signInFresh('077 666 1201');
      const p = (await t.http.get(`/api/v1/schools/${school}/portal`).set(owner.auth).expect(200)).body;
      expect(p.branches[0].town).toBe('Galle');
      expect(p.schools[0].status).toBe('pending');
      await t.http.get('/api/v1/public/schools/galle-fort-driving-school').expect(404);
      expect((await t.http.get('/api/v1/admin/portal').set((await t.admin()).auth)).body.schools.map((s: { name: string }) => s.name)).toContain('Galle Fort Driving School');
      expect((await t.http.post('/api/v1/me/school-application').set(owner.auth).send({ name: 'Second' }).expect(409)).body.code).toBe('already-owner');
    } finally {
      const sid = (await t.db.query("SELECT id FROM school WHERE slug = 'galle-fort-driving-school'")).rows[0]?.id;
      if (sid) {
        for (const table of ['membership', 'staff_member', 'branch', 'school_settings', 'school_language', 'audit_log']) await t.db.query(`DELETE FROM ${table} WHERE school_id = $1`, [sid]);
        await t.db.query('DELETE FROM school WHERE id = $1', [sid]);
      }
    }
  });
});
