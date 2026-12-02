/**
 * Port of the Java backend's DemoGenerator (itself a port of buildSeed() in the frontend's
 * src/lib/seed.ts): students, enrolments, events and payments for a given day. Deterministic: same
 * PRNG (mulberry32, seed 20261116), the same order of random draws and the same JavaScript date
 * arithmetic, so the demo matches the browser demo record for record. test/devdata.test.ts compares
 * it with the frontend's output (the fixture the Java tests used).
 */
import { DayOfWeek, type Instant, LocalDate, type ZoneId } from '@js-joda/core';
import type { Catalogue, InstructorRow, PackageRow } from './catalogue.js';

export const SKILL_KEYS = ['mirrors', 'movingOff', 'steering', 'reverseParking', 'lManoeuvre', 'roadRules', 'speed', 'junctions'];

export interface GStudent {
  id: string;
  name: string;
  gender: string;
  language: string;
  town: string;
  nic: string;
  dob: LocalDate;
  phone: string;
  email: string | null;
  guardian: { name: string; phone: string; relation: string } | null;
}

export interface GEnrolment {
  id: string;
  studentId: string;
  schoolId: string;
  packageId: string;
  instructorId: string;
  branchId: string;
  status: string;
  stage: string;
  createdAt: Instant;
  medicalDate: LocalDate;
  writtenDate: LocalDate | null;
  permitDate: LocalDate | null;
  trialDate: LocalDate | null;
  licensedDate: LocalDate | null;
  writtenResult: string | null;
  writtenAttempts: number;
  trialAttempts: number;
  lessonsTotal: number;
  total: number;
  paid: number;
  skills: Map<string, number>;
}

export interface GEvent {
  id: string;
  schoolId: string;
  type: string;
  title: string;
  start: Instant;
  end: Instant;
  status: string;
  studentId: string | null;
  enrolmentId: string | null;
  instructorId: string | null;
  vehicleId: string | null;
  branchId: string | null;
  pickup: string | null;
  capacity: number | null;
  attendees: string[] | null;
  focus: string[] | null;
  note: string | null;
}

export interface GPayment {
  id: string;
  enrolmentId: string;
  schoolId: string;
  studentId: string;
  amount: number;
  method: string;
  date: Instant;
  status: string;
  ref: string;
  label: string;
}

export interface Generated {
  students: GStudent[];
  enrolments: GEnrolment[];
  events: GEvent[];
  payments: GPayment[];
}

/** mulberry32, bit for bit as in seed.ts. */
export class Prng {
  private a: number;

  constructor(seed: number) {
    this.a = seed | 0;
  }

  next(): number {
    this.a = (this.a + 0x6d2b79f5) | 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= (t + Math.imul(t ^ (t >>> 7), t | 61)) | 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  pick<T>(xs: readonly T[]): T {
    return xs[Math.floor(this.next() * xs.length)];
  }

  floor(times: number): number {
    return Math.floor(this.next() * times);
  }
}

/** Java's Math.round(double) (half up, to a long). */
const jround = (x: number) => Math.floor(x + 0.5);

function find<T>(xs: readonly T[], p: (x: T) => boolean): T {
  const x = xs.find(p);
  if (x === undefined) throw new Error('No value present');
  return x;
}

export class DemoGenerator {
  constructor(
    private readonly c: Catalogue,
    private readonly zone: ZoneId,
  ) {}

  private at(day: LocalDate, h: number, m: number): Instant {
    return day.atTime(h, m).atZone(this.zone).toInstant();
  }

  private startOf(day: LocalDate): Instant {
    return day.atStartOfDay(this.zone).toInstant();
  }

  private localDay(i: Instant): LocalDate {
    return i.atZone(this.zone).toLocalDate();
  }

  generate(t0: LocalDate): Generated {
    const c = this.c;
    const r = new Prng(20261116);

    /* ------------------------------ students ------------------------------ */
    const students: GStudent[] = [];
    for (let i = 0; i < c.names.length; i++) {
      const n = c.names[i];
      const young = i === 8 || i === 19;
      const age = young ? 17 : 18 + r.floor(22);
      const dob = jsAddMonths(t0, -12 * age).minusDays(r.floor(300));
      const num = String(200000000 + r.floor(99999999)).substring(0, 9);
      const nic = String(dob.year()) + num.substring(0, 3) + '••••' + num.substring(num.length - 1);
      const phone = '07' + r.pick(['0', '1', '2', '5', '6', '7', '8']) + ' ' + (100 + r.floor(899)) + ' ' + (1000 + r.floor(8999));
      const g = young ? { name: i === 8 ? 'Saman Herath' : 'Kumari Jayasinghe', phone: '077 412 9930', relation: i === 8 ? 'Father' : 'Mother' } : null;
      students.push({ id: `stu-${pad(i + 1, 2)}`, name: n.name, gender: n.gender, language: n.language, town: n.town, nic, dob, phone, email: i === 0 ? 'dilini.f@example.lk' : null, guardian: g });
    }

    /* ----------------------------- enrolments ----------------------------- */
    const order = ['medical', 'written', 'permit', 'training', 'trial', 'licensed'];
    const enrolments: GEnrolment[] = [];
    for (let i = 0; i < c.plan.length; i++) {
      const p = c.plan[i];
      const pkg = find(c.packages, (x) => x.id === `pkg-${p.school.substring(4)}-${p.pkg}`);
      const created = t0.minusDays(p.weeksIn * 7 + r.floor(5));
      const bySchool = c.instructors.filter((x) => x.schoolId === p.school);
      const insts = bySchool.filter((x) => x.classes.includes(pkg.cls));
      const instructor: InstructorRow = i === 0 ? c.instructors[1] : r.pick(insts.length === 0 ? bySchool : insts);
      const branch = find(c.branches, (b) => b.id === instructor.branchId);
      const medical = created.minusDays(3);
      const si = order.indexOf(p.stage);
      const written = si >= 2 ? created.plusDays(10 + r.floor(6)) : null;
      const permit = written;
      const level = p.stage === 'training' ? 1.5 + (p.weeksIn / 14.0) * 2.6 : p.stage === 'trial' || p.stage === 'licensed' ? 4.5 : 0.5;
      let skills = makeSkills(r, si >= 3 ? level : 0);
      if (i === 0) skills = skillMap(5, 4, 4, 3, 3, 4, 4, 3);
      const paidShare = p.stage === 'licensed' ? 1 : p.stage === 'medical' ? 0.3 : Math.min(1, 0.3 + p.weeksIn / 20.0 + (r.next() < 0.25 ? -0.2 : 0));
      const price = pkg.price;
      const paid = jround((price * paidShare) / 500) * 500;
      const e: GEnrolment = {
        id: `enr-${pad(i + 1, 2)}`,
        studentId: students[i].id,
        schoolId: p.school,
        packageId: pkg.id,
        instructorId: instructor.id,
        branchId: branch.id,
        status: p.stage === 'licensed' ? 'completed' : 'active',
        stage: p.stage,
        createdAt: this.startOf(created),
        medicalDate: medical,
        writtenDate: written,
        writtenResult: written != null ? 'pass' : null,
        writtenAttempts: 0,
        permitDate: permit,
        trialDate: null,
        trialAttempts: 0,
        licensedDate: null,
        total: price,
        paid: 0,
        lessonsTotal: pkg.lessons,
        skills,
      };
      e.writtenAttempts = written != null ? (r.next() < 0.2 ? 2 : 1) : 0;
      e.trialDate = p.stage === 'licensed' ? t0.minusDays(14 + r.floor(20)) : null;
      e.trialAttempts = p.stage === 'licensed' ? 1 : 0;
      e.licensedDate = p.stage === 'licensed' ? t0.minusDays(10) : null;
      e.paid = Math.min(price, Math.max(5000, paid));
      enrolments.push(e);
    }
    // Dilini also learns motorcycle at Green Lane (multi-school story).
    enrolments.push({
      id: 'enr-41',
      studentId: 'stu-01',
      schoolId: 'sch-02',
      packageId: 'pkg-02-1',
      instructorId: 'ins-05',
      branchId: 'br-03',
      status: 'active',
      stage: 'training',
      createdAt: this.startOf(t0.minusDays(38)),
      medicalDate: t0.minusDays(60),
      writtenDate: t0.minusDays(92),
      writtenResult: 'pass',
      writtenAttempts: 1,
      permitDate: t0.minusDays(92),
      trialDate: null,
      trialAttempts: 0,
      licensedDate: null,
      total: 17500,
      paid: 10000,
      lessonsTotal: 9,
      skills: skillMap(4, 3, 3, 2, 2, 4, 3, 3),
    });
    const dilini = enrolments[0];
    dilini.writtenDate = t0.minusDays(76);
    dilini.permitDate = t0.minusDays(76);
    dilini.medicalDate = t0.minusDays(98);
    dilini.createdAt = this.startOf(t0.minusDays(95));

    /* ------------------------------- events ------------------------------- */
    const events: GEvent[] = [];
    let evN = 0;
    const hours = [6.5, 8, 9.5, 11, 14, 15.5, 17];
    const place = (e: GEnrolment, day: LocalDate, status: string) => {
      const pkg: PackageRow = find(c.packages, (k) => k.id === e.packageId);
      const vehs = c.vehicles.filter((v) => v.schoolId === e.schoolId && v.cls === pkg.cls && v.status === 'active');
      const veh = vehs.find((v) => v.transmission === pkg.transmission) ?? (vehs.length === 0 ? null : vehs[0]);
      for (let attempt = 0; attempt < hours.length; attempt++) {
        const h = hours[(r.floor(hours.length) + attempt) % hours.length];
        const start = this.at(day, Math.floor(h), Math.trunc((h % 1) * 60));
        const end = start.plusSeconds(3600);
        const clash = events.some(
          (ev) => start.isBefore(ev.end) && ev.start.isBefore(end) && (e.instructorId === ev.instructorId || (veh != null && veh.id === ev.vehicleId) || e.studentId === ev.studentId),
        );
        if (clash) continue;
        const branch = find(c.branches, (b) => b.id === e.branchId);
        const st = find(students, (s) => s.id === e.studentId);
        const id = `evt-${pad(++evN, 4)}`;
        const pickup = r.next() < 0.5 ? st.town + ' junction' : branch.name;
        const f1 = r.pick(SKILL_KEYS);
        const f2 = r.pick(SKILL_KEYS);
        const focus = f1 === f2 ? [f1] : [f1, f2];
        events.push({ id, schoolId: e.schoolId, type: 'lesson', title: lessonTitle(pkg.cls), start, end, status, studentId: e.studentId, enrolmentId: e.id, instructorId: e.instructorId, vehicleId: veh == null ? null : veh.id, branchId: branch.id, pickup, capacity: null, attendees: null, focus, note: null });
        return;
      }
    };
    // Theory classes (Tue & Thu, 5 pm) for each listed school.
    for (const s of c.schools) {
      if (s.status !== 'active') continue;
      for (let dd = -14; dd <= 14; dd++) {
        const day = t0.plusDays(dd);
        if (day.dayOfWeek() !== DayOfWeek.TUESDAY && day.dayOfWeek() !== DayOfWeek.THURSDAY) continue;
        const br = find(c.branches, (b) => b.schoolId === s.id);
        const instructorId = c.instructors.find((x) => x.schoolId === s.id)?.id ?? null;
        const attendees = enrolments.filter((e) => e.schoolId === s.id && e.stage !== 'licensed').map((e) => e.studentId);
        events.push({ id: `evt-${pad(++evN, 4)}`, schoolId: s.id, type: 'theory', title: 'Theory class — road signs and rules', start: this.at(day, 17, 0), end: this.at(day, 18, 30), status: dd < 0 ? 'completed' : 'scheduled', studentId: null, enrolmentId: null, instructorId, vehicleId: null, branchId: br.id, pickup: null, capacity: 24, attendees, focus: null, note: null });
      }
    }
    for (const e of enrolments) {
      if (e.stage !== 'training' && e.stage !== 'trial') continue;
      const perWeek = e.schoolId === 'sch-01' ? 2 : 1;
      for (let dd = -21; dd <= 21; dd++) {
        const day = t0.plusDays(dd);
        if (day.dayOfWeek() === DayOfWeek.SUNDAY) continue;
        if (r.next() > perWeek / 6.0) continue;
        const status = dd < 0 ? (r.next() < 0.08 ? 'no_show' : 'completed') : 'scheduled';
        place(e, day, status);
      }
    }
    // The demo student has visible lessons this week and next.
    for (const dd of [0, 2, 5, 9]) {
      const day = t0.plusDays(dd);
      if (day.dayOfWeek() === DayOfWeek.SUNDAY) continue;
      const already = events.some((ev) => ev.studentId === 'stu-01' && ev.schoolId === 'sch-01' && this.localDay(ev.start).equals(day));
      if (!already) place(enrolments[0], day, 'scheduled');
    }
    for (const dd of [1, 6]) place(enrolments[enrolments.length - 1], t0.plusDays(dd), 'scheduled');
    // Instructor demo: Chandani has a full-looking today.
    for (const e of enrolments.filter((x) => x.instructorId === 'ins-02' && x.stage === 'training').slice(0, 4)) {
      if (!events.some((ev) => e.id === ev.enrolmentId && this.localDay(ev.start).equals(t0))) place(e, t0, 'scheduled');
    }
    events.push({ id: `evt-${pad(++evN, 4)}`, schoolId: 'sch-03', type: 'simulator', title: 'Simulator — night driving', start: this.at(t0.plusDays(3), 18, 0), end: this.at(t0.plusDays(3), 19, 0), status: 'scheduled', studentId: 'stu-28', enrolmentId: 'enr-28', instructorId: null, vehicleId: null, branchId: 'br-04', pickup: null, capacity: null, attendees: null, focus: null, note: null });
    for (const e of enrolments) {
      const branch = find(c.branches, (b) => b.id === e.branchId);
      if (e.stage === 'written') {
        const day = weekday(t0.plusDays(2 + r.floor(9)));
        events.push({ id: `evt-${pad(++evN, 4)}`, schoolId: e.schoolId, type: 'written', title: 'DMT written exam', start: this.at(day, 9, 0), end: this.at(day, 10, 0), status: 'scheduled', studentId: e.studentId, enrolmentId: e.id, instructorId: null, vehicleId: null, branchId: branch.id, pickup: null, capacity: null, attendees: null, focus: null, note: 'DMT Werahera — bring NIC, medical and appointment slip' });
      }
      if (e.stage === 'medical') {
        const day = weekday(t0.plusDays(1 + r.floor(6)));
        events.push({ id: `evt-${pad(++evN, 4)}`, schoolId: e.schoolId, type: 'medical', title: 'NTMI medical', start: this.at(day, 8, 30), end: this.at(day, 9, 30), status: 'scheduled', studentId: e.studentId, enrolmentId: e.id, instructorId: null, vehicleId: null, branchId: null, pickup: null, capacity: null, attendees: null, focus: null, note: 'NTMI, Werahera — bring NIC and spectacles if you wear them' });
      }
      if (e.stage === 'trial') {
        const day = weekday(t0.plusDays(3 + r.floor(12)));
        const veh = c.vehicles.find((v) => v.schoolId === e.schoolId && v.status === 'active') ?? null;
        events.push({ id: `evt-${pad(++evN, 4)}`, schoolId: e.schoolId, type: 'trial', title: 'DMT practical trial', start: this.at(day, 8, 0), end: this.at(day, 10, 0), status: 'scheduled', studentId: e.studentId, enrolmentId: e.id, instructorId: e.instructorId, vehicleId: veh == null ? null : veh.id, branchId: null, pickup: null, capacity: null, attendees: null, focus: null, note: 'Trial vehicle provided by the school. Arrive by 7.30 am.' });
        e.trialDate = day;
      }
    }

    /* ------------------------------ payments ------------------------------ */
    const methods = ['card', 'lankaqr', 'ezcash', 'cash', 'bank', 'card', 'cash'];
    const payments: GPayment[] = [];
    let pN = 0;
    for (const e of enrolments) {
      const created = e.createdAt;
      const deposit = Math.min(e.paid, jround((e.total * 0.4) / 500) * 500);
      pN++;
      payments.push({ id: 'pay-' + pN, enrolmentId: e.id, schoolId: e.schoolId, studentId: e.studentId, amount: deposit, method: r.pick(methods), date: created, status: 'paid', ref: ref(pN), label: 'Deposit' });
      const rest = e.paid - deposit;
      if (rest > 0) {
        pN++;
        payments.push({ id: 'pay-' + pN, enrolmentId: e.id, schoolId: e.schoolId, studentId: e.studentId, amount: rest, method: r.pick(methods), date: this.startOf(this.localDay(created).plusDays(28)), status: 'paid', ref: ref(pN), label: 'Instalment 1' });
      }
      const bal = e.total - e.paid;
      if (bal > 0 && e.stage !== 'licensed') {
        const due = t0.plusDays(e.id === 'enr-05' || e.id === 'enr-13' || e.id === 'enr-19' ? -6 : 4 + r.floor(20));
        pN++;
        payments.push({ id: 'pay-' + pN, enrolmentId: e.id, schoolId: e.schoolId, studentId: e.studentId, amount: bal, method: 'card', date: this.startOf(due), status: due.isBefore(t0) ? 'overdue' : 'due', ref: '—', label: 'Final instalment' });
      }
    }
    // Stable sort by start, like Array.prototype.sort / List.sort.
    const sorted = events.map((ev, i) => ({ ev, i })).sort((a, b) => a.ev.start.compareTo(b.ev.start) || a.i - b.i).map(({ ev }) => ev);
    return { students, enrolments, events: sorted, payments };
  }
}

function makeSkills(r: Prng, level: number): Map<string, number> {
  const s = new Map<string, number>();
  for (const k of SKILL_KEYS) s.set(k, Math.max(0, Math.min(5, jround(level + (r.next() - 0.5) * 2))));
  return s;
}

function skillMap(...v: number[]): Map<string, number> {
  return new Map(SKILL_KEYS.map((k, i) => [k, v[i]]));
}

/** JavaScript's Date#setMonth: day-of-month overflows into the next month (31 Jan + 1 month = 3 Mar). */
export function jsAddMonths(d: LocalDate, months: number): LocalDate {
  return d.withDayOfMonth(1).plusMonths(months).plusDays(d.dayOfMonth() - 1);
}

function weekday(d: LocalDate): LocalDate {
  return d.dayOfWeek() === DayOfWeek.SUNDAY ? d.plusDays(1) : d;
}

function ref(pN: number): string {
  return 'PH-' + (48213 + pN * 37).toString(36).toUpperCase();
}

export function lessonTitle(cls: string): string {
  switch (cls) {
    case 'A':
      return 'Motorcycle lesson';
    case 'B1':
      return 'Three-wheeler lesson';
    case 'C':
      return 'Heavy vehicle lesson';
    default:
      return 'Car lesson';
  }
}

function pad(n: number, w: number): string {
  return String(n).padStart(w, '0');
}

