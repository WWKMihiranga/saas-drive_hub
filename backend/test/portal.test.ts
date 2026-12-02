/** Ports of PortalAccessTests, LearnerAccountTests and AppointmentTests. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DayOfWeek, LocalDate, LocalTime, TemporalAdjusters, ZoneId } from '@js-joda/core';
import '@js-joda/timezone';
import { DILINI, id, INSTRUCTOR, OWNER, startApp, type TestApp } from './support/app.js';
import { uuid4 } from '../src/shared/persistence/uuid.js';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(() => t.close());

const COLOMBO = ZoneId.of('Asia/Colombo');
const LDA = id('sch-01');
const scalar = async (sql: string, params: unknown[] = []) => Object.values((await t.db.query(sql, params)).rows[0])[0];
const walkIn = async (name: string, phone: string, deposit = 20000) =>
  (await t.http.post(`/api/v1/schools/${LDA}/enrolments`).set((await t.signIn(OWNER)).auth).send({ name, phone, packageId: id('pkg-01-1'), deposit, method: 'cash' }).expect(201)).body as {
    enrolmentId: string;
    studentId: string;
  };
const pluck = <T>(list: Record<string, unknown>[], key: string) => list.map((x) => x[key] as T);

describe('portal access', () => {
  it('the owner sees their school only, with licence details', async () => {
    const r = (await t.http.get(`/api/v1/schools/${LDA}/portal`).set((await t.signIn(OWNER)).auth).expect(200)).body;
    expect(r.schools).toHaveLength(1);
    expect(r.schools[0].name).toBe('Lanka Drive Academy');
    for (const k of ['enrolments', 'events', 'payments']) expect(new Set(pluck(r[k], 'schoolId')), k).toEqual(new Set([LDA]));
    expect(r.instructors[0].licenceNo).toBeTruthy();
    expect(r.vehicles[0].insuranceExpiry).toBeTruthy();
    expect([...pluck<string>(r.students, 'id')].sort()).toEqual([...new Set(pluck<string>(r.enrolments, 'studentId'))].sort());
    const statuses = pluck<string>(r.payments, 'status');
    for (const s of ['paid', 'due', 'overdue']) expect(statuses).toContain(s);
  });

  it("the owner can't open another school", async () => {
    const r = await t.http.get(`/api/v1/schools/${id('sch-02')}/portal`).set((await t.signIn(OWNER)).auth).expect(403);
    expect(r.body.code).toBe('forbidden');
  });

  it("students and instructors can't open the school portal", async () => {
    await t.http.get(`/api/v1/schools/${LDA}/portal`).set((await t.signIn(DILINI)).auth).expect(403);
    await t.http.get(`/api/v1/schools/${LDA}/portal`).set((await t.signIn(INSTRUCTOR)).auth).expect(403);
  });

  it('a student sees both schools but no instructor licences', async () => {
    const r = (await t.http.get('/api/v1/me/portal').set((await t.signIn(DILINI)).auth).expect(200)).body;
    expect(r.students).toHaveLength(1);
    expect(r.students[0].name).toBe('Dilini Fernando');
    expect(r.schools).toHaveLength(2);
    expect(r.instructors[0].licenceNo).toBeUndefined();
    expect(r.enrolments[0].skills.mirrors).toBe(5);
  });

  it('an instructor sees their own lessons', async () => {
    const r = (await t.http.get('/api/v1/instructor/me/portal').set((await t.signIn(INSTRUCTOR)).auth).expect(200)).body;
    expect(new Set(pluck(r.events, 'instructorId'))).toEqual(new Set([id('ins-02')]));
    expect(r.payments).toHaveLength(0);
  });

  it('the admin sees every school and can approve the pending one', async () => {
    const admin = await t.admin();
    const p = (await t.http.get('/api/v1/admin/portal').set(admin.auth).expect(200)).body;
    expect(p.schools).toHaveLength(8);
    expect(p.students).toHaveLength(0);
    const pending = id('sch-08');
    await t.http.post(`/api/v1/admin/schools/${pending}/status`).set(admin.auth).send({ status: 'active' }).expect(204);
    expect((await t.http.get('/api/v1/public/schools/pearl-city-heavy-vehicles').expect(200)).body.school.verified).toBe(true);
    await t.http.post(`/api/v1/admin/schools/${pending}/status`).set(admin.auth).send({ status: 'pending' }).expect(409);
    await t.db.query("UPDATE school SET status = 'pending', verified = FALSE, approved_at = NULL WHERE id = $1", [pending]);
    await t.http.get('/api/v1/admin/portal').set((await t.signIn(OWNER)).auth).expect(403);
  });
});

describe('learner account', () => {
  it('the office corrects details and adds a guardian who can follow progress', async () => {
    const owner = await t.signIn(OWNER);
    const { studentId } = await walkIn('Kasuni Perrera', '077 666 1001');
    const edit = (body: object) => t.http.put(`/api/v1/schools/${LDA}/students/${studentId}`).set(owner.auth).send(body);
    const r = await edit({ name: 'Kasuni Perera', nic: '200512345678', dob: '2005-03-04', phone: '077 666 1002', guardianName: 'Sunil Perera', guardianPhone: '077 666 1003', guardianRelation: 'Father' }).expect(200);
    expect(r.body.name).toBe('Kasuni Perera');
    expect(r.body.guardian.relation).toBe('Father');
    expect((await edit({ nic: '12' }).expect(400)).body.parameter).toBe('nic');
    const father = await t.signInFresh('077 666 1003');
    expect((await t.http.get('/api/v1/me/portal').set(father.auth).expect(200)).body.students[0].name).toBe('Kasuni Perera');
    await t.http.post('/api/v1/me/lessons').set(father.auth).send({ enrolmentId: uuid4(), start: '2030-01-01T04:30:00Z' }).expect(403);
    await t.signInFresh('077 666 1002');
    expect((await edit({ phone: '077 666 1004' }).expect(409)).body.code).toBe('phone-linked');
  });

  it("another school can't edit a student who stopped sharing", async () => {
    const dilini = await t.signIn(DILINI);
    const studentId = await scalar('SELECT student_id FROM enrolment WHERE id = $1', [id('enr-01')]);
    try {
      await t.http.put(`/api/v1/me/consents/${LDA}`).set(dilini.auth).send({ share: false }).expect(200);
      await t.http.put(`/api/v1/schools/${LDA}/students/${studentId}`).set((await t.signIn(OWNER)).auth).send({ town: 'Nugegoda' }).expect(403);
    } finally {
      await t.http.put(`/api/v1/me/consents/${LDA}`).set(dilini.auth).send({ share: true }).expect(200);
    }
  });

  it('a student changes their own language for the app and SMS', async () => {
    await walkIn('Language Test', '077 666 1011');
    const me = await t.signInFresh('077 666 1011');
    const r = await t.http.patch('/api/v1/me/profile').set(me.auth).send({ language: 'ta', town: 'Jaffna' }).expect(200);
    expect(r.body.language).toBe('ta');
    expect(r.body.town).toBe('Jaffna');
    expect(await scalar("SELECT locale FROM user_account WHERE phone = '+94776661011'")).toBe('ta');
  });

  it('a learner reviews their school once after a lesson', async () => {
    const dilini = await t.signIn(DILINI);
    const enrolment = id('enr-01');
    const before = (await t.db.query('SELECT rating, review_count FROM school WHERE id = $1', [LDA])).rows[0];
    const review = (body: object) => t.http.post(`/api/v1/me/enrolments/${enrolment}/review`).set(dilini.auth).send(body);
    try {
      expect((await review({ rating: 5, text: 'Patient instructors and easy booking.' }).expect(201)).body.author).toBe('Dilini F.');
      expect(Number(await scalar('SELECT review_count FROM school WHERE id = $1', [LDA]))).toBe(Number(before.review_count) + 1);
      expect(pluck((await t.http.get('/api/v1/public/schools/lanka-drive-academy/reviews').expect(200)).body, 'text')).toContain('Patient instructors and easy booking.');
      expect((await review({ rating: 4, text: 'Trying to review twice.' }).expect(409)).body.code).toBe('already-reviewed');
      expect(pluck((await t.http.get('/api/v1/me/portal').set(dilini.auth)).body.reviews, 'enrolmentId')).toContain(enrolment);
    } finally {
      await t.db.query('DELETE FROM review WHERE enrolment_id = $1', [enrolment]);
      await t.db.query('UPDATE school SET rating = $1, review_count = $2 WHERE id = $3', [before.rating, before.review_count, LDA]);
    }
  });
});

describe('appointments', () => {
  const at = (weeks: number, day: DayOfWeek, hour: number) =>
    LocalDate.now(COLOMBO).plusWeeks(weeks).with(TemporalAdjusters.nextOrSame(day)).atTime(LocalTime.of(hour, 0)).atZone(COLOMBO).toInstant().toString();
  const stage = (e: string) => scalar('SELECT stage FROM enrolment WHERE id = $1', [e]);
  const toStage = async (e: string, to: string) => t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/stage`).set((await t.signIn(OWNER)).auth).send({ to }).expect(200);
  const appointment = async (body: object) => {
    const owner = await t.signIn(OWNER);
    return t.http.post(`/api/v1/schools/${LDA}/appointments`).set(owner.auth).send(body);
  };
  const expectStatus = async (res: Promise<{ status: number; body: any }>, status: number) => {
    const r = await res;
    expect(r.status).toBe(status);
    return r;
  };

  it('a written test is booked and its result moves the student on', async () => {
    const owner = await t.signIn(OWNER);
    const { enrolmentId: e } = await walkIn('Appointment Test', '077 666 0901');
    await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/stage`).set(owner.auth).send({ to: 'written', on: LocalDate.now(COLOMBO).minusDays(40).toString() }).expect(200);
    const r = await expectStatus(appointment({ type: 'written', enrolmentId: e, start: at(20, DayOfWeek.WEDNESDAY, 9), note: 'DMT Werahera, gate 2' }), 201);
    expect(r.body.type).toBe('written');
    expect(r.body.title).toBe('DMT written test');
    expect(Number(await scalar("SELECT COUNT(*) FROM notification_outbox WHERE phone = '+94776660901' AND template_key = 'exam.booked'"))).toBe(1);
    const clash = await expectStatus(appointment({ type: 'medical', enrolmentId: e, start: at(20, DayOfWeek.WEDNESDAY, 9) }), 422);
    expect(clash.body.problems).toContain('student_busy');
    // No result before the exam day.
    expect((await t.http.post(`/api/v1/events/${r.body.id}/result`).set(owner.auth).send({ passed: false }).expect(422)).body.code).toBe('exam-not-yet');
    // Sat (and failed) 20 days ago: the re-sit waiting period (14 days) is over today.
    await t.db.query("UPDATE calendar_event SET start_at = now() - interval '20 days', end_at = now() - interval '20 days' + interval '1 hour' WHERE id = $1", [r.body.id]);
    expect((await t.http.post(`/api/v1/events/${r.body.id}/result`).set(owner.auth).send({ passed: false }).expect(200)).body.status).toBe('completed');
    expect(await stage(e)).toBe('written');
    expect((await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/result`).set(owner.auth).send({ test: 'written', passed: true }).expect(200)).body.writtenAttempts).toBe(2);
    expect(await stage(e)).toBe('permit');
  });

  it('theory classes list their students and check the instructor', async () => {
    const a = (await walkIn('Appointment Test', '077 666 0902')).enrolmentId;
    const b = (await walkIn('Appointment Test', '077 666 0903')).enrolmentId;
    const when = at(21, DayOfWeek.SATURDAY, 9);
    const r = await expectStatus(appointment({ type: 'theory', start: when, minutes: 120, branchId: id('br-01'), instructorId: id('ins-04'), capacity: 12, enrolmentIds: [a, b] }), 201);
    expect(r.body.capacity).toBe(12);
    expect(r.body.attendees).toHaveLength(2);
    const clash = await expectStatus(appointment({ type: 'theory', start: when, branchId: id('br-01'), instructorId: id('ins-04') }), 422);
    expect(clash.body.problems).toContain('instructor_busy');
  });

  it('lessons are moved with the same checks as a new booking', async () => {
    const owner = await t.signIn(OWNER);
    const { enrolmentId: e } = await walkIn('Appointment Test', '077 666 0904');
    await toStage(e, 'written');
    await t.http.post(`/api/v1/schools/${LDA}/enrolments/${e}/result`).set(owner.auth).send({ test: 'written', passed: true }).expect(200);
    const lesson = (await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(owner.auth).send({ enrolmentId: e, start: at(7, DayOfWeek.THURSDAY, 8), vehicleId: id('veh-01') }).expect(201)).body.id;
    const later = at(7, DayOfWeek.THURSDAY, 10);
    expect((await t.http.post(`/api/v1/events/${lesson}/reschedule`).set(owner.auth).send({ start: later }).expect(200)).body.start).toBe(later);
    const sunday = await t.http.post(`/api/v1/events/${lesson}/reschedule`).set(owner.auth).send({ start: at(7, DayOfWeek.SUNDAY, 10) }).expect(422);
    expect(sunday.body.code).toBe('slot-unavailable');
    expect(Number(await scalar("SELECT COUNT(*) FROM notification_outbox WHERE phone = '+94776660904' AND template_key = 'lesson.moved'"))).toBe(1);
  });
});
