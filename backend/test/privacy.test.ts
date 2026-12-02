/** Port of PrivacyTests: per-school sharing in school views, data export and account deletion. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Duration, Instant } from '@js-joda/core';
import { JobRegistry } from '../src/shared/jobs/jobs.js';
import { DILINI, FRONT_DESK, id, OWNER, startApp, type TestApp } from './support/app.js';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

const LDA = id('sch-01');
const STU = id('stu-01');
const scalar = async (sql: string, params: unknown[] = []) => Object.values((await t.db.query(sql, params)).rows[0])[0];
const student = (portal: { students: { id: string }[] }, sid: string) => portal.students.find((s) => s.id === sid) as Record<string, unknown> | undefined;

describe('privacy', () => {
  it("withdrawing consent hides the student's details from that school", async () => {
    const dilini = await t.signIn(DILINI);
    const desk = await t.signIn(FRONT_DESK);
    try {
      await t.http.put(`/api/v1/me/consents/${LDA}`).set(dilini.auth).send({ share: false }).expect(200);
      expect((await t.http.get('/api/v1/me/portal').set(dilini.auth).expect(200)).body.privacy.sharing[LDA]).toBe(false);
      const s = student((await t.http.get(`/api/v1/schools/${LDA}/portal`).set(desk.auth).expect(200)).body, STU)!;
      expect(s.name).toBe('Dilini Fernando');
      expect(s.phone).toBe('Not shared');
      expect(s.nic).toBe('Not shared');
      const r = await t.http.post(`/api/v1/schools/${LDA}/enrolments/${id('enr-01')}/reminder`).set(desk.auth).expect(422);
      expect(r.body.code).toBe('not-shared');
    } finally {
      await t.http.put(`/api/v1/me/consents/${LDA}`).set(dilini.auth).send({ share: true }).expect(200);
    }
    expect(student((await t.http.get(`/api/v1/schools/${LDA}/portal`).set(desk.auth)).body, STU)!.phone).toBe('072 564 8768');
    expect(Number(await scalar('SELECT COUNT(*) FROM consent WHERE student_id = $1 AND school_id = $2', [STU, LDA]))).toBeGreaterThanOrEqual(2);
    await t.http.put(`/api/v1/me/consents/${id('sch-05')}`).set(dilini.auth).send({ share: true }).expect(404);
  });

  it('students download everything held about them', async () => {
    const owner = await t.signIn(OWNER);
    await t.http
      .post(`/api/v1/schools/${LDA}/enrolments`)
      .set(owner.auth)
      .send({ name: 'Export Me', phone: '077 000 0302', nic: '200066601234', packageId: id('pkg-01-1'), deposit: 5000, method: 'cash' })
      .expect(201);
    const me = await t.signInFresh('077 000 0302');
    const r = await t.http.get('/api/v1/me/data-export').set(me.auth).expect(200);
    expect(r.headers['content-disposition']).toContain('attachment; filename="drivehub-my-data-');
    expect(r.body.profile.name).toBe('Export Me');
    expect(r.body.profile.nic).toBe('200066601234');
    expect(r.body.enrolments[0].id).toBeDefined();
    expect(r.body.payments[0].amount).toBe(5000);
    expect(r.body.reminders.sms).toBe(true);
    expect(
      Number(
        await scalar(`SELECT COUNT(*) FROM data_request r JOIN student s ON s.id = r.student_id
                      WHERE s.phone = '+94770000302' AND r.request_type = 'export' AND r.status = 'completed'`),
      ),
    ).toBe(1);
    await t.http.get('/api/v1/me/data-export').set(owner.auth).expect(403);
  });

  it('deleting an account erases the details after the grace period but keeps school records', async () => {
    const owner = await t.signIn(OWNER);
    const created = await t.http
      .post(`/api/v1/schools/${LDA}/enrolments`)
      .set(owner.auth)
      .send({ name: 'Delete Me', phone: '077 000 0301', nic: '200055501234', packageId: id('pkg-01-1'), deposit: 5000, method: 'cash' })
      .expect(201);
    const { studentId, enrolmentId } = created.body as { studentId: string; enrolmentId: string };
    const me = await t.signInFresh('077 000 0301');

    const first = await t.http.post('/api/v1/me/data-requests').set(me.auth).send({ type: 'delete' }).expect(202);
    const again = await t.http.post('/api/v1/me/data-requests').set(me.auth).send({ type: 'delete' }).expect(202);
    expect(again.body.dueAt).toBe(first.body.dueAt);

    const deletion = t.app.get(JobRegistry).jobs.find((j) => j.name() === 'account-deletion')!;
    expect(await deletion.run(Instant.now())).toBe(0);
    expect(await deletion.run(Instant.now().plus(Duration.ofDays(8)))).toBe(1);

    expect(await scalar('SELECT name FROM student WHERE id = $1', [studentId])).toBe('Deleted student');
    expect(await scalar('SELECT nic_encrypted IS NULL AND anonymised_at IS NOT NULL FROM student WHERE id = $1', [studentId])).toBe(true);
    expect(Number(await scalar("SELECT COUNT(*) FROM user_account WHERE phone = '+94770000301'"))).toBe(0);
    await t.http.post('/api/v1/auth/refresh').set('Cookie', me.refresh!).expect(401);
    const portal = (await t.http.get(`/api/v1/schools/${LDA}/portal`).set(owner.auth).expect(200)).body;
    expect(portal.enrolments.some((e: { id: string }) => e.id === enrolmentId)).toBe(true);
    expect(student(portal, studentId)!.name).toBe('Deleted student');
    expect(Number(await scalar("SELECT COUNT(*) FROM notification_outbox WHERE phone = '+94770000301' AND template_key IN ('privacy.delete-received', 'privacy.deleted')"))).toBe(2);
    await t.signInFresh('077 000 0301');
  });
});
