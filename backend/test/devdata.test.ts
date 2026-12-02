/**
 * DemoGeneratorParityTests: the demo generator must produce exactly what the frontend's buildSeed()
 * does for the same day. The fixture is the JS output for 2026-11-16 in Asia/Colombo.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import '@js-joda/timezone';
import { Instant, LocalDate, ZoneId } from '@js-joda/core';
import { DemoGenerator, SKILL_KEYS } from '../src/devdata/generator.js';
import { loadCatalogue } from '../src/devdata/catalogue.js';

const expected = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures/expected-seed-2026-11-16.json'), 'utf8'));
const actual = new DemoGenerator(loadCatalogue(), ZoneId.of('Asia/Colombo')).generate(LocalDate.parse('2026-11-16'));
const d = (v: unknown) => (v == null ? null : String(v));
const inst = (v: string) => Instant.parse(v).toString();

describe('DemoGenerator parity with the frontend seed', () => {
  it('students', () => {
    expect(actual.students.map((s) => [s.id, s.nic, s.dob.toString(), s.phone, s.guardian?.name ?? null])).toEqual(
      expected.students.map((s: Record<string, any>) => [s.id, s.nic, s.dob, s.phone, s.guardian ? s.guardian.name : null]),
    );
  });

  it('enrolments', () => {
    expect(actual.enrolments.length).toBe(expected.enrolments.length);
    actual.enrolments.forEach((a, i) => {
      const e = expected.enrolments[i];
      expect([a.id, a.studentId, a.schoolId, a.packageId, a.instructorId, a.branchId, a.status, a.stage, a.createdAt.toString(), d(a.medicalDate), d(a.writtenDate), a.writtenAttempts, d(a.permitDate), d(a.trialDate), d(a.licensedDate), a.total, a.paid, SKILL_KEYS.map((k) => a.skills.get(k))], a.id).toEqual([
        e.id, e.studentId, e.schoolId, e.packageId, e.instructorId, e.branchId, e.status, e.stage, inst(e.createdAt), d(e.medicalDate), d(e.writtenDate), e.writtenAttempts, d(e.permitDate), d(e.trialDate), d(e.licensedDate), e.total, e.paid, SKILL_KEYS.map((k) => e.skills[k]),
      ]);
    });
  });

  it('events', () => {
    expect(actual.events.length).toBe(expected.events.length);
    actual.events.forEach((a, i) => {
      const e = expected.events[i];
      expect([a.id, a.type, a.start.toString(), a.end.toString(), a.status, a.studentId, a.instructorId, a.vehicleId, a.pickup, a.focus, a.attendees?.length ?? null], a.id).toEqual([
        e.id, e.type, inst(e.start), inst(e.end), e.status, e.studentId ?? null, e.instructorId ?? null, e.vehicleId ?? null, e.pickup ?? null, e.focus ?? null, e.attendees ? e.attendees.length : null,
      ]);
    });
  });

  it('payments', () => {
    expect(actual.payments.length).toBe(expected.payments.length);
    actual.payments.forEach((a, i) => {
      const e = expected.payments[i];
      expect([a.id, a.enrolmentId, a.amount, a.method, a.date.toString(), a.status, a.ref, a.label], a.id).toEqual([e.id, e.enrolmentId, e.amount, e.method, inst(e.date), e.status, e.ref, e.label]);
    });
  });
});
