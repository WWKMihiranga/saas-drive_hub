/**
 * BookingTests + BookingLoadTests: booking rules and the no-double-booking guarantee. Dates are
 * weeks ahead, clear of the seeded ±3 weeks.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import '@js-joda/timezone';
import { DayOfWeek, Instant, LocalDate, LocalTime, TemporalAdjusters, ZoneId } from '@js-joda/core';
import { DILINI, FRONT_DESK, id, INSTRUCTOR, startApp, type TestApp } from './support/app.js';

const COLOMBO = ZoneId.of('Asia/Colombo');
const LDA = id('sch-01');
const DILINI_LDA = id('enr-01'); // car, automatic, instructor Chandani (ins-02)
const CHANDANI = id('ins-02');
const VITZ = id('veh-02'); // car, automatic
const HONDA_CD = id('veh-05'); // motorcycle

/** A weekday n weeks ahead. */
const day = (weeksAhead: number, dow: DayOfWeek) => LocalDate.now(COLOMBO).plusWeeks(weeksAhead).with(TemporalAdjusters.nextOrSame(dow));
const at = (d: LocalDate, h: number, m: number) => d.atTime(LocalTime.of(h, m)).atZone(COLOMBO).toInstant().toString();
const schoolBooking = (start: string, vehicle: string) => ({ enrolmentId: DILINI_LDA, start, instructorId: CHANDANI, vehicleId: vehicle });

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(async () => t?.close());

/** A scheduled lesson for Dilini at LDA, written directly (bypasses booking rules on purpose). */
async function insertLessonFor(instructor: string, start: Instant): Promise<string> {
  const ev = randomUUID();
  await t.db.query(
    `INSERT INTO calendar_event (id, school_id, type, title, start_at, end_at, status, student_id, enrolment_id, instructor_id, created_at, updated_at)
     VALUES ($1, $2, 'lesson', 'Car lesson', $3, $4, 'scheduled', $5, $6, $7, now(), now())`,
    [ev, LDA, start.toString(), start.plusSeconds(3600).toString(), id('stu-01'), DILINI_LDA, id(instructor)],
  );
  return ev;
}

describe('booking', () => {
  it('front desk books a free slot, and the same slot then clashes on all three', async () => {
    const desk = await t.signIn(FRONT_DESK);
    const start = at(day(5, DayOfWeek.MONDAY), 7, 30);
    const ok = await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(desk.auth).send(schoolBooking(start, VITZ)).expect(201);
    expect(ok.body).toMatchObject({ type: 'lesson', title: 'Car lesson', status: 'scheduled' });
    const clash = await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(desk.auth).send(schoolBooking(start, VITZ)).expect(422);
    expect(clash.body.code).toBe('slot-unavailable');
    expect(clash.body.problems).toEqual(expect.arrayContaining(['instructor_busy', 'vehicle_busy', 'student_busy']));
  });

  it('refuses the wrong vehicle class', async () => {
    const desk = await t.signIn(FRONT_DESK);
    const r = await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(desk.auth).send(schoolBooking(at(day(5, DayOfWeek.TUESDAY), 9, 30), HONDA_CD)).expect(422);
    expect(r.body.problems).toContain('vehicle_class');
  });

  it('enforces instructor hours and approved leave', async () => {
    const desk = await t.signIn(FRONT_DESK);
    const book = (start: string) => t.http.post(`/api/v1/schools/${LDA}/lessons`).set(desk.auth).send(schoolBooking(start, VITZ));
    expect((await book(at(day(6, DayOfWeek.SUNDAY), 9, 0))).body.problems).toContain('instructor_unavailable');
    expect((await book(at(day(6, DayOfWeek.MONDAY), 19, 30))).body.problems).toContain('instructor_unavailable');
    // 11.30 straddles morning and afternoon, which touch: bookable.
    expect((await book(at(day(6, DayOfWeek.WEDNESDAY), 11, 30))).status).toBe(201);
    const off = day(6, DayOfWeek.THURSDAY);
    await t.db.query(
      `INSERT INTO instructor_leave (id, instructor_id, school_id, leave_date, status, created_at, updated_at) VALUES ($1, $2, $3, $4, 'approved', now(), now())`,
      [randomUUID(), CHANDANI, LDA, off.toString()],
    );
    expect((await book(at(off, 9, 30))).body.problems).toContain('instructor_leave');
  });

  it('instructor closes Saturday evening and it stops being bookable; leave is asked once per day', async () => {
    const chandani = await t.signIn(INSTRUCTOR);
    const grid = await t.http.get('/api/v1/instructor/me/availability').set(chandani.auth).expect(200);
    expect(grid.body.open).toHaveLength(6);
    expect(grid.body.open[5][3]).toBe(true);
    const open = Array.from({ length: 6 }, (_, d) => [true, true, true, d !== 5]);
    const saved = await t.http.put('/api/v1/instructor/me/availability').set(chandani.auth).send({ open }).expect(200);
    expect(saved.body.open[5][3]).toBe(false);
    try {
      const desk = await t.signIn(FRONT_DESK);
      const r = await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(desk.auth).send(schoolBooking(at(day(7, DayOfWeek.SATURDAY), 17, 0), VITZ));
      expect(r.body.problems).toContain('instructor_unavailable');
    } finally {
      await t.http.put('/api/v1/instructor/me/availability').set(chandani.auth).send({ open: open.map((row) => row.map(() => true)) }).expect(200);
    }
    const leaveDay = day(8, DayOfWeek.FRIDAY).toString();
    await t.http.post('/api/v1/instructor/me/leave').set(chandani.auth).send({ date: leaveDay }).expect(201);
    await t.http.post('/api/v1/instructor/me/leave').set(chandani.auth).send({ date: leaveDay }).expect(409);
  });

  it('student sees slots and books with their regular instructor and car', async () => {
    const dilini = await t.signIn(DILINI);
    const d = day(9, DayOfWeek.MONDAY);
    const slots = await t.http.get(`/api/v1/me/enrolments/${DILINI_LDA}/slots`).query({ date: d.toString() }).set(dilini.auth).expect(200);
    expect(slots.body).toHaveLength(12);
    expect(slots.body[0].ok).toBe(true);
    const booked = await t.http.post('/api/v1/me/lessons').set(dilini.auth).send({ enrolmentId: DILINI_LDA, start: at(d, 6, 30) }).expect(201);
    expect(booked.body).toMatchObject({ instructorId: CHANDANI, vehicleId: VITZ, pickup: 'Nugegoda junction' });
    const after = await t.http.get(`/api/v1/me/enrolments/${DILINI_LDA}/slots`).query({ date: d.toString() }).set(dilini.auth);
    expect(after.body[0].ok).toBe(false);
    expect(after.body[0].problems).toEqual(expect.arrayContaining(['instructor_busy', 'vehicle_busy', 'student_busy']));
  });

  it("students can't use someone else's enrolment", async () => {
    const dilini = await t.signIn(DILINI);
    await t.http.get(`/api/v1/me/enrolments/${id('enr-02')}/slots`).query({ date: day(9, DayOfWeek.MONDAY).toString() }).set(dilini.auth).expect(404);
  });

  it('students cancel free only before the cut-off', async () => {
    const dilini = await t.signIn(DILINI);
    const soon = await insertLessonFor('ins-02', Instant.now().plusSeconds(3600));
    const inside = await t.http.post(`/api/v1/events/${soon}/cancel`).set(dilini.auth).expect(422);
    expect(inside.body).toMatchObject({ code: 'inside-cutoff', cutoffHours: 12 });
    const later = await insertLessonFor('ins-02', Instant.now().plusSeconds(3 * 86400));
    expect((await t.http.post(`/api/v1/events/${later}/cancel`).set(dilini.auth).expect(200)).body.status).toBe('cancelled');
    // The office can still cancel inside the cut-off.
    const desk = await t.signIn(FRONT_DESK);
    await t.http.post(`/api/v1/events/${soon}/cancel`).set(desk.auth).expect(200);
  });

  it('parallel bookings of one slot produce exactly one lesson', async () => {
    const desk = await t.signIn(FRONT_DESK);
    const body = schoolBooking(at(day(10, DayOfWeek.TUESDAY), 14, 0), VITZ);
    const n = 12;
    const statuses = await Promise.all(Array.from({ length: n }, () => t.http.post(`/api/v1/schools/${LDA}/lessons`).set(desk.auth).send(body).then((r) => r.status)));
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 422)).toHaveLength(n - 1);
  });

  it('instructor finishes their own lesson only, and repeats are harmless', async () => {
    const chandani = await t.signIn(INSTRUCTOR);
    const mine = await insertLessonFor('ins-02', Instant.now().plusSeconds(5 * 86400));
    const skills = { skills: { mirrors: 5, reverseParking: 4 }, note: 'Great mirror checks.' };
    expect((await t.http.post(`/api/v1/instructor/me/lessons/${mine}/complete`).set(chandani.auth).send(skills).expect(200)).body.status).toBe('completed');
    await t.http.post(`/api/v1/instructor/me/lessons/${mine}/complete`).set(chandani.auth).send(skills).expect(200);
    const r = await t.db.query("SELECT score FROM enrolment_skill WHERE enrolment_id = $1 AND skill_key = 'reverseParking'", [DILINI_LDA]);
    expect(r.rows[0].score).toBe(4);
    const sunils = await insertLessonFor('ins-01', Instant.now().plusSeconds(5 * 86400 + 7200));
    await t.http.post(`/api/v1/instructor/me/lessons/${sunils}/complete`).set(chandani.auth).send(skills).expect(404);
  });

  it('attendance is recorded once, by staff', async () => {
    const desk = await t.signIn(FRONT_DESK);
    const ev = await insertLessonFor('ins-02', Instant.now().plusSeconds(6 * 86400));
    expect((await t.http.post(`/api/v1/events/${ev}/attendance`).set(desk.auth).send({ status: 'no_show' }).expect(200)).body.status).toBe('no_show');
    await t.http.post(`/api/v1/events/${ev}/attendance`).set(desk.auth).send({ status: 'completed' }).expect(422);
    const dilini = await t.signIn(DILINI);
    const other = await insertLessonFor('ins-02', Instant.now().plusSeconds(6 * 86400 + 7200));
    await t.http.post(`/api/v1/events/${other}/attendance`).set(dilini.auth).send({ status: 'completed' }).expect(403);
  });

  it('120 concurrent bookings for 6 slots: exactly 6 win, nothing double-books, and it stays fast', async () => {
    const desk = await t.signIn(FRONT_DESK);
    const d = LocalDate.now(COLOMBO).plusWeeks(14).with(TemporalAdjusters.nextOrSame(DayOfWeek.WEDNESDAY));
    const hours = [6, 7, 9, 10, 14, 16];
    const bodies = hours.flatMap((h) => Array.from({ length: 20 }, () => ({ enrolmentId: DILINI_LDA, start: at(d, h, 0), instructorId: CHANDANI, vehicleId: VITZ })));
    bodies.sort(() => Math.random() - 0.5);
    const results = await Promise.all(
      bodies.map(async (body) => {
        const t0 = performance.now();
        const r = await t.http.post(`/api/v1/schools/${LDA}/lessons`).set(desk.auth).send(body);
        return { status: r.status, ms: performance.now() - t0 };
      }),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(hours.length);
    expect(results.filter((r) => r.status !== 201).every((r) => r.status === 422)).toBe(true);
    const from = d.atStartOfDay(COLOMBO).toInstant().toString();
    const to = d.plusDays(1).atStartOfDay(COLOMBO).toInstant().toString();
    const overlaps = await t.db.query(
      `SELECT COUNT(*) AS n FROM calendar_event a JOIN calendar_event b ON a.id < b.id
         AND a.instructor_id = b.instructor_id AND a.start_at < b.end_at AND b.start_at < a.end_at
       WHERE a.status = 'scheduled' AND b.status = 'scheduled' AND a.start_at >= $1 AND a.start_at < $2`,
      [from, to],
    );
    expect(Number(overlaps.rows[0].n)).toBe(0);
    const times = results.map((r) => r.ms).sort((a, b) => a - b);
    const p95 = times[Math.ceil(times.length * 0.95) - 1];
    console.log(`Booking load: ${times.length} requests, p50 ${Math.round(times[times.length >> 1])} ms, p95 ${Math.round(p95)} ms, max ${Math.round(times[times.length - 1])} ms`);
    expect(p95).toBeLessThan(5000);
  });
});
