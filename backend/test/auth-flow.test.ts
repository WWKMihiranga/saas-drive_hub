/** Port of AuthFlowTests. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CODE, FRONT_DESK, id, OWNER, startApp, type TestApp } from './support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

const scalar = async (sql: string, params: unknown[] = []) => Object.values((await t.db.query(sql, params)).rows[0])[0];
const refreshCookie = (res: { headers: Record<string, unknown> }) => ([] as string[]).concat((res.headers['set-cookie'] as string[]) ?? []).find((c) => c.startsWith('dh_refresh='));

describe('auth flow', () => {
  it('OTP sign-in issues an access token and an HttpOnly refresh cookie', async () => {
    await t.http.post('/api/v1/auth/otp/request').send({ phone: OWNER }).expect(202);
    const r = await t.http.post('/api/v1/auth/otp/verify').send({ phone: OWNER, code: CODE }).expect(200);
    const cookie = refreshCookie(r)!;
    expect(cookie).toBeDefined();
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/v1/auth');
    const me = await t.http.get('/api/v1/auth/me').set('Authorization', `Bearer ${r.body.accessToken}`).expect(200);
    expect(me.body.name).toBe('Pradeep Rodrigo');
    expect(me.body.phone).toBe('077 100 0001');
    expect(me.body.grants[0].role).toBe('SCHOOL_OWNER');
    expect(me.body.grants[0].schoolId).toBe(id('sch-01'));
  });

  it('SMS is sent through the log gateway without the code stored in clear', async () => {
    await t.signInFresh(FRONT_DESK);
    expect(Number(await scalar("SELECT COUNT(*) FROM notification_outbox WHERE phone = '+94771000003' AND template_key = 'auth.otp'"))).toBeGreaterThan(0);
    expect(Number(await scalar("SELECT COUNT(*) FROM otp_challenge WHERE code_hash = '246810'"))).toBe(0);
  });

  it('refresh rotates, and a reused refresh token ends the whole session', async () => {
    const first = await t.signInFresh('077 555 0101');
    const r1 = await t.http.post('/api/v1/auth/refresh').set('Cookie', first.refresh!).expect(200);
    const second = refreshCookie(r1)!.split(';')[0];
    expect(second).not.toBe(first.refresh);
    const replay = await t.http.post('/api/v1/auth/refresh').set('Cookie', first.refresh!).expect(401);
    expect(refreshCookie(replay)).toContain('Max-Age=0');
    await t.http.post('/api/v1/auth/refresh').set('Cookie', second).expect(401);
  });

  it('logout revokes the refresh token', async () => {
    const s = await t.signInFresh('077 555 0102');
    const out = await t.http.post('/api/v1/auth/logout').set('Cookie', s.refresh!).expect(204);
    expect(refreshCookie(out)).toContain('Max-Age=0');
    await t.http.post('/api/v1/auth/refresh').set('Cookie', s.refresh!).expect(401);
  });

  it('wrong codes are rejected and counted', async () => {
    const phone = '077 555 0103';
    await t.http.post('/api/v1/auth/otp/request').send({ phone }).expect(202);
    for (let i = 0; i < 5; i++) {
      const r = await t.http.post('/api/v1/auth/otp/verify').send({ phone, code: '000000' }).expect(401);
      expect(JSON.parse(r.text).code).toBe('otp-invalid');
    }
    const r = await t.http.post('/api/v1/auth/otp/verify').send({ phone, code: CODE }).expect(401);
    expect(JSON.parse(r.text).code).toBe('otp-expired');
  });

  it('code requests are rate limited per phone', async () => {
    for (let i = 0; i < 3; i++) await t.http.post('/api/v1/auth/otp/request').send({ phone: '077 555 0104' }).expect(202);
    const r = await t.http.post('/api/v1/auth/otp/request').send({ phone: '077 555 0104' }).expect(429);
    expect(r.body.code).toBe('otp-rate-limited');
  });

  it('rejects numbers that are not Sri Lankan mobiles', async () => {
    const r = await t.http.post('/api/v1/auth/otp/request').send({ phone: '011 285 4412' }).expect(400);
    expect(r.body.parameter).toBe('phone');
  });

  it('the admin signs in with a password', async () => {
    const s = await t.admin();
    const me = await t.http.get('/api/v1/auth/me').set(s.auth).expect(200);
    expect(me.body.grants.map((g: { role: string }) => g.role)).toContain('PLATFORM_ADMIN');
    const r = await t.http.post('/api/v1/auth/password').send({ email: 'admin@drivehub.lk', password: 'wrong' }).expect(401);
    expect(JSON.parse(r.text).code).toBe('bad-credentials');
  });

  it('a seeded student claims their profile on first sign-in', async () => {
    const kasun = (await scalar('SELECT phone FROM student WHERE id = $1', [id('stu-02')])) as string;
    const s = await t.signInFresh(kasun);
    const me = await t.http.get('/api/v1/auth/me').set(s.auth).expect(200);
    expect(me.body.name).toBe('Kasun Jayasinghe');
    expect(me.body.grants[0].role).toBe('STUDENT');
    expect(me.body.grants[0].studentId).toBe(id('stu-02'));
  });

  it('demo accounts are hidden unless enabled', async () => {
    await t.http.get('/api/v1/auth/demo-accounts').expect(404);
  });
});
