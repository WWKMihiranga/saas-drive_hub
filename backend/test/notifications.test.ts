/**
 * NotificationsTests: the outbox, its rules (dedupe, reminder opt-out, plan allowance), the
 * dispatcher and the reminder / alert jobs. Each test uses its own records or restores what it changes.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import '@js-joda/timezone';
import { Duration, Instant, LocalDate, LocalTime, ZoneId } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { DILINI, id, OWNER, startApp, type TestApp } from './support/app.js';
import { Notifier, Sms } from '../src/notifications/api.js';
import { OutboxDispatcher } from '../src/notifications/internal/outbox.js';

const COLOMBO = ZoneId.of('Asia/Colombo');
const LDA = id('sch-01');

let t: TestApp;
let notifier: Notifier;
let dispatcher: OutboxDispatcher;
beforeAll(async () => {
  t = await startApp();
  notifier = t.app.get(Notifier, { strict: false });
  dispatcher = t.app.get(OutboxDispatcher, { strict: false });
});
afterAll(async () => t?.close());

const scalar = async (sql: string, params: unknown[] = []) => Object.values((await t.db.query(sql, params)).rows[0] ?? {})[0];
const count = async (dedupeKey: string) => Number(await scalar('SELECT COUNT(*) FROM notification_outbox WHERE dedupe_key = $1', [dedupeKey]));
const runJob = (name: string) => t.http.post(`/api/v1/dev/jobs/${name}`).expect(200);
const notices = async (dedupeKey: string) => Number(await scalar('SELECT COUNT(*) FROM notice WHERE dedupe_key = $1', [dedupeKey]));

async function insertLesson(start: Instant, createdAt: Instant): Promise<string> {
  const ev = randomUUID();
  await t.db.query(
    `INSERT INTO calendar_event (id, school_id, type, title, start_at, end_at, status, student_id, enrolment_id, instructor_id, created_at, updated_at)
     VALUES ($1, $2, 'lesson', 'Car lesson', $3, $4, 'scheduled', $5, $6, $7, $8, $8)`,
    [ev, LDA, start.toString(), start.plusSeconds(3600).toString(), id('stu-01'), id('enr-01'), id('ins-02'), createdAt.toString()],
  );
  return ev;
}

describe('notifications', () => {
  it('queued messages are sent once and duplicates are ignored', async () => {
    const m = Sms.to('+94770000101', 'payment.receipt').param('ref', 'T-1').param('amount', new Decimal('1500')).param('school', 'Test School').dedupe('test:receipt:1');
    expect(await notifier.sms(m)).toBe('QUEUED');
    expect(await notifier.sms(m)).toBe('DUPLICATE');
    await dispatcher.dispatch(Instant.now().plusSeconds(1));
    expect(await scalar("SELECT status FROM notification_outbox WHERE dedupe_key = 'test:receipt:1'")).toBe('sent');
    expect(await scalar("SELECT params->>'text' FROM notification_outbox WHERE dedupe_key = 'test:receipt:1'")).toBe('Receipt T-1: Rs 1,500 received by Test School. Thank you.');
  });

  it('sign-in codes are not kept in the stored parameters', async () => {
    await t.signInFresh('077 000 0102');
    const params = String(await scalar("SELECT (params->'params')::text FROM notification_outbox WHERE phone = '+94770000102' AND template_key = 'auth.otp' ORDER BY created_at DESC LIMIT 1"));
    expect(params).toContain('minutes');
    expect(params).not.toContain('246810');
  });

  it('students can turn off SMS reminders, but not receipts', async () => {
    const dilini = await t.signIn(DILINI);
    const userId = String(await scalar('SELECT user_id FROM student WHERE id = $1', [id('stu-01')]));
    try {
      expect((await t.http.put('/api/v1/me/notification-prefs').set(dilini.auth).send({ sms: false }).expect(200)).body.sms).toBe(false);
      expect((await t.http.get('/api/v1/me/portal').set(dilini.auth)).body.privacy.smsReminders).toBe(false);
      expect((await t.http.put('/api/v1/me/notification-prefs').set(dilini.auth).send({ sms: true, whatsapp: true }).expect(422)).body.code).toBe('whatsapp-unavailable');
      const reminder = Sms.to('+94725648768', 'lesson.reminder.2h').param('school', 'LDA').param('time', LocalTime.of(8, 0)).param('instructor', 'Chandani').user(userId).school(LDA);
      expect(await notifier.sms(reminder.withKind('REMINDER').dedupe('test:optout:1'))).toBe('OPTED_OUT');
      expect(await notifier.sms(reminder.withKind('TRANSACTIONAL').dedupe('test:optout:2'))).toBe('QUEUED');
      expect(await scalar("SELECT status || '/' || last_error FROM notification_outbox WHERE dedupe_key = 'test:optout:1'")).toBe('skipped/opted-out');
    } finally {
      await t.http.put('/api/v1/me/notification-prefs').set(dilini.auth).send({ sms: true }).expect(200);
    }
  });

  it("reminders stop when the school's plan allowance is used", async () => {
    const planCode = String(await scalar('SELECT p.code FROM school s JOIN plan p ON p.id = s.plan_id WHERE s.id = $1', [LDA]));
    const before = Number(await scalar('SELECT sms_per_month FROM plan WHERE code = $1', [planCode]));
    try {
      await t.db.query('UPDATE plan SET sms_per_month = 1 WHERE code = $1', [planCode]); // LDA has sent more than one this month
      const m = Sms.to('+94770000103', 'lesson.reminder.2h').param('school', 'LDA').param('time', LocalTime.NOON).param('instructor', 'Sunil').school(LDA);
      expect(await notifier.sms(m.withKind('REMINDER').dedupe('test:quota:1'))).toBe('OVER_ALLOWANCE');
      expect(await notifier.sms(m.withKind('STAFF').dedupe('test:quota:2'))).toBe('QUEUED');
      expect(await notifier.sms(m.withKind('TRANSACTIONAL').dedupe('test:quota:3'))).toBe('QUEUED');
    } finally {
      await t.db.query('UPDATE plan SET sms_per_month = $1 WHERE code = $2', [before, planCode]);
    }
  });

  it('lesson reminders go 24 and 2 hours before, once', async () => {
    const now = Instant.now();
    const tomorrow = await insertLesson(now.plus(Duration.ofHours(23)), now.minus(Duration.ofHours(5)));
    const soon = await insertLesson(now.plus(Duration.ofMinutes(100)), now.minus(Duration.ofHours(5)));
    const justBooked = await insertLesson(now.plus(Duration.ofHours(20)), now.minus(Duration.ofMinutes(10)));
    try {
      await runJob('lesson-reminders');
      await runJob('lesson-reminders');
      expect(await count(`event:${tomorrow}:24h`)).toBe(1);
      expect(await count(`event:${soon}:2h`)).toBe(1);
      expect(await count(`event:${soon}:24h`)).toBe(0);
      expect(await count(`event:${justBooked}:24h`)).toBe(0);
      const text = String(await scalar("SELECT params->>'text' FROM notification_outbox WHERE dedupe_key = $1", [`event:${tomorrow}:24h`]));
      expect(text.startsWith('Lanka Drive Academy: ')).toBe(true);
      expect(text).not.toContain('{');
    } finally {
      await t.db.query('DELETE FROM calendar_event WHERE id IN ($1, $2, $3)', [tomorrow, soon, justBooked]);
    }
  });

  it('licence deadline and overdue reminders follow the rules and go once', async () => {
    const owner = await t.signIn(OWNER);
    const r = await t.http.post(`/api/v1/schools/${LDA}/enrolments`).set(owner.auth).send({ name: 'Deadline Learner', phone: '077 000 0104', packageId: id('pkg-01-1'), deposit: 5000, method: 'cash' }).expect(201);
    const enrolmentId = r.body.enrolmentId as string;
    const today = LocalDate.now(COLOMBO);
    // Medical valid 6 months (rule library): expiring in 10 days is in the 14-day step.
    await t.db.query('UPDATE enrolment SET medical_date = $1, permit_date = NULL WHERE id = $2', [today.minusMonths(6).plusDays(10).toString(), enrolmentId]);
    await t.db.query("UPDATE instalment SET due_date = $1 WHERE enrolment_id = $2 AND label = 'Balance'", [today.minusDays(2).toString(), enrolmentId]);
    await runJob('deadline-reminders');
    await runJob('deadline-reminders');
    await runJob('overdue-reminders');
    await runJob('overdue-reminders');
    expect(await count(`deadline:${enrolmentId}:medical:${today.plusDays(10).toString()}:14`)).toBe(1);
    expect(Number(await scalar("SELECT COUNT(*) FROM notification_outbox WHERE phone = '+94770000104' AND template_key = 'payment.overdue.auto'"))).toBe(1);
    // Each reminder is also in the student's in-app notifications, once.
    const studentId = String(await scalar('SELECT student_id FROM enrolment WHERE id = $1', [enrolmentId]));
    expect(await notices(`sms:deadline:${enrolmentId}:medical:${today.plusDays(10).toString()}:14`)).toBe(1);
    expect(Number(await scalar("SELECT COUNT(*) FROM notice WHERE audience = 'student' AND owner_id = $1 AND kind = 'payment' AND tone = 'error'", [studentId]))).toBe(1);
  });

  it('owners are alerted before vehicle documents and instructor licences expire', async () => {
    const today = LocalDate.now(COLOMBO);
    const vitz = id('veh-01');
    const sunil = id('ins-01');
    const insurance = String(await scalar("SELECT expiry::text FROM vehicle_document WHERE vehicle_id = $1 AND doc_type = 'insurance'", [vitz]));
    const licence = String(await scalar('SELECT licence_expiry::text FROM instructor WHERE id = $1', [sunil]));
    try {
      await t.db.query("UPDATE vehicle_document SET expiry = $1 WHERE vehicle_id = $2 AND doc_type = 'insurance'", [today.plusDays(3).toString(), vitz]);
      await t.db.query('UPDATE instructor SET licence_expiry = $1 WHERE id = $2', [today.minusDays(1).toString(), sunil]);
      await runJob('vehicle-document-alerts');
      await runJob('instructor-licence-alerts');
      await runJob('vehicle-document-alerts');
      expect(Number(await scalar("SELECT COUNT(*) FROM notification_outbox WHERE phone = '+94771000001' AND kind = 'staff' AND dedupe_key = $1", [`doc:${vitz}:insurance:${today.plusDays(3).toString()}:3:+94771000001`]))).toBe(1);
      const text = String(await scalar("SELECT params->>'text' FROM notification_outbox WHERE dedupe_key = $1", [`licence:${sunil}:${today.minusDays(1).toString()}:expired:+94771000001`]));
      expect(text).toContain("Sunil Wickramaratne's instructor licence expired on");
      // The school's in-app notifications get each alert once, not once per owner.
      expect(await notices(`notice:doc:${vitz}:insurance:${today.plusDays(3).toString()}:3`)).toBe(1);
      expect(await scalar('SELECT title FROM notice WHERE dedupe_key = $1', [`notice:licence:${sunil}:${today.minusDays(1).toString()}:expired`])).toBe('Instructor licence expired');
    } finally {
      await t.db.query("UPDATE vehicle_document SET expiry = $1 WHERE vehicle_id = $2 AND doc_type = 'insurance'", [insurance, vitz]);
      await t.db.query('UPDATE instructor SET licence_expiry = $1 WHERE id = $2', [licence, sunil]);
    }
  });

  it('the local inbox shows what would have been sent', async () => {
    await notifier.sms(Sms.to('+94770000105', 'school.approved').param('school', 'Inbox Test School').dedupe('test:inbox'));
    const page = await t.http.get('/api/v1/dev/inbox').query({ phone: '077 000 0105' }).expect(200);
    expect(page.text).toContain('Inbox Test School is approved');
    expect((await t.http.get('/api/v1/dev/jobs')).body).toEqual(expect.arrayContaining(['lesson-reminders', 'deadline-reminders', 'overdue-reminders', 'vehicle-document-alerts', 'instructor-licence-alerts', 'account-deletion']));
  });

  it('a failed send is retried after 1, 5 and 25 minutes, then marked failed', async () => {
    const gateway = (dispatcher as unknown as { gateway: { deliver: (p: string, t: string) => Promise<void> } }).gateway;
    const real = gateway.deliver.bind(gateway);
    gateway.deliver = async () => {
      throw new Error('provider down');
    };
    try {
      await notifier.sms(Sms.to('+94770000106', 'school.approved').param('school', 'Retry School').dedupe('test:retry'));
      await dispatcher.idle();
      // The first attempt already ran after commit (real clock); later ones are driven with a moved clock.
      const row = async () => (await t.db.query("SELECT status, attempts, send_after FROM notification_outbox WHERE dedupe_key = 'test:retry'")).rows[0];
      const first = await row();
      expect(first.attempts).toBe(1);
      let after = Instant.parse(new Date(first.send_after).toISOString());
      const waits = [Math.round(Duration.between(Instant.now(), after).seconds() / 60)];
      for (let i = 0; i < 3; i++) {
        const now = after.plusSeconds(1);
        await dispatcher.dispatch(now);
        const r = await row();
        if (r.status === 'failed') break;
        after = Instant.parse(new Date(r.send_after).toISOString());
        waits.push(Math.round(Duration.between(now, after).seconds() / 60));
      }
      expect(waits.slice(-3)).toEqual([1, 5, 25]);
      expect(await scalar("SELECT status || '/' || attempts || '/' || last_error FROM notification_outbox WHERE dedupe_key = 'test:retry'")).toBe('failed/4/provider down');
    } finally {
      gateway.deliver = real;
    }
  });
});

describe('in-app notifications', () => {
  async function insertExam(type: string, start: Instant): Promise<string> {
    const ev = randomUUID();
    await t.db.query(
      `INSERT INTO calendar_event (id, school_id, type, title, start_at, end_at, status, student_id, enrolment_id, created_at, updated_at)
       VALUES ($1, $2, $3, 'Exam', $4, $5, 'scheduled', $6, $7, now() - interval '2 days', now() - interval '2 days')`,
      [ev, LDA, type, start.toString(), start.plusSeconds(3600).toString(), id('stu-01'), id('enr-01')],
    );
    return ev;
  }

  it('exams and medicals reach the app 3 days and 1 day before, once', async () => {
    const now = Instant.now();
    const inThreeDays = await insertExam('written', now.plus(Duration.ofHours(60)));
    const tomorrow = await insertExam('medical', now.plus(Duration.ofHours(20)));
    try {
      await runJob('lesson-reminders');
      await runJob('lesson-reminders');
      expect(await notices(`notice:event:${inThreeDays}:3d`)).toBe(1);
      expect(await count(`event:${inThreeDays}:24h`)).toBe(0); // no SMS 3 days out
      expect(await notices(`sms:event:${tomorrow}:24h`)).toBe(1);
      const row = (await t.db.query('SELECT audience, owner_id, kind, tone, body FROM notice WHERE dedupe_key = $1', [`notice:event:${inThreeDays}:3d`])).rows[0];
      expect(row).toMatchObject({ audience: 'student', owner_id: id('stu-01'), kind: 'exam', tone: 'info' });
      expect(row.body).not.toContain('{');
    } finally {
      await t.db.query('DELETE FROM calendar_event WHERE id IN ($1, $2)', [inThreeDays, tomorrow]);
    }
  });

  it('a week before the earliest trial date the student is told, once', async () => {
    const owner = await t.signIn(OWNER);
    const today = LocalDate.now(COLOMBO);
    const permit = today.minusMonths(3).plusDays(5); // eligible in 5 days: the 7-day step
    const r = await t.http
      .post(`/api/v1/schools/${LDA}/enrolments`)
      .set(owner.auth)
      .send({ name: 'Trial Soon', phone: '077 000 0105', dob: today.minusYears(25).toString(), packageId: id('pkg-01-1'), deposit: 5000, method: 'cash', startStage: 'training', permitDate: permit.toString() })
      .expect(201);
    await runJob('deadline-reminders');
    await runJob('deadline-reminders');
    expect(await notices(`notice:trial:${r.body.enrolmentId}:${permit.plusMonths(3).toString()}:7`)).toBe(1);
    expect(await scalar('SELECT kind FROM notice WHERE owner_id = $1', [r.body.studentId])).toBe('trial');
  });

  it('reminders still reach the app when SMS reminders are off', async () => {
    const userId = String(await scalar('SELECT user_id FROM student WHERE id = $1', [id('stu-01')]));
    await t.db.query("INSERT INTO notification_pref (user_id, channel, enabled, updated_at) VALUES ($1, 'sms', false, now()) ON CONFLICT (user_id, channel) DO UPDATE SET enabled = false", [userId]);
    try {
      const m = Sms.to('+94725648768', 'exam.reminder')
        .param('school', 'LDA')
        .param('exam', 'DMT written test')
        .param('when', Instant.now())
        .user(userId)
        .school(LDA)
        .withKind('REMINDER')
        .dedupe('test:inapp:optout')
        .notice({ audience: 'student', ownerId: id('stu-01'), kind: 'exam', tone: 'warning', title: 'notice.exam.tomorrow' });
      expect(await notifier.sms(m)).toBe('OPTED_OUT');
      expect(await notices('sms:test:inapp:optout')).toBe(1);
    } finally {
      await t.db.query("UPDATE notification_pref SET enabled = true WHERE user_id = $1 AND channel = 'sms'", [userId]);
    }
  });

  it('the portal shows notifications, and opening the bell marks them read', async () => {
    const add = (audience: 'student' | 'school', ownerId: string, key: string) =>
      notifier.notice({ audience, ownerId, kind: 'general', tone: 'info', title: 'notice.exam.booked', template: 'trial.eligible', params: new Map<string, unknown>([['school', 'LDA'], ['date', LocalDate.now(COLOMBO)]]), locale: 'en', dedupeKey: key });
    expect(await add('student', id('stu-01'), 'test:bell:student')).toBe(true);
    expect(await add('student', id('stu-01'), 'test:bell:student')).toBe(false);
    await add('school', LDA, 'test:bell:school');
    const dilini = await t.signIn(DILINI);
    const mine = () => t.http.get('/api/v1/me/portal').set(dilini.auth).expect(200).then((r) => r.body.notices as { title: string; read: boolean; kind: string; date: string }[]);
    const first = (await mine()).find((n) => n.title === 'Exam booked')!;
    expect(first).toMatchObject({ read: false, kind: 'general' });
    expect(first.date).toBeDefined();
    expect((await t.http.post('/api/v1/me/notices/read').set(dilini.auth).expect(200)).body.read).toBeGreaterThan(0);
    expect((await mine()).every((n) => n.read)).toBe(true);
    const owner = await t.signIn(OWNER);
    const school = (await t.http.get(`/api/v1/schools/${LDA}/portal`).set(owner.auth).expect(200)).body.notices as { read: boolean }[];
    expect(school.some((n) => !n.read)).toBe(true);
    await t.http.post(`/api/v1/schools/${LDA}/notices/read`).set(owner.auth).expect(200);
    expect(((await t.http.get(`/api/v1/schools/${LDA}/portal`).set(owner.auth)).body.notices as { read: boolean }[]).every((n) => n.read)).toBe(true);
    // A student can't mark a school's notifications.
    await t.http.post(`/api/v1/schools/${LDA}/notices/read`).set(dilini.auth).expect(403);
  });
});
