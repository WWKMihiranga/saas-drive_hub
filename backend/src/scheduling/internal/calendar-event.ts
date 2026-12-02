import { Injectable } from '@nestjs/common';
import type { Instant } from '@js-joda/core';
import { BaseEntity, baseProperties } from '../../shared/persistence/base-entity.js';
import { collectionsLoaded, markCollectionsLoaded, markDirty, placeholders, takeWrites } from '../../shared/persistence/collections.js';
import { Db, type CollectionOwner, type CollectionWrite } from '../../shared/persistence/db.js';
import { Calendar, type EventView } from '../api.js';
import { javaHashSetOrder } from '../../shared/persistence/java-order.js';
import { dbValue, defineEntity, Col } from '../../shared/persistence/entity.js';
import type { Prisma } from '../../generated/prisma/client.js';

export class CalendarEvent extends BaseEntity implements CollectionOwner {
  schoolId!: string;
  type!: string;
  title!: string;
  startAt!: Instant;
  endAt!: Instant;
  status!: string;
  studentId: string | null = null;
  enrolmentId: string | null = null;
  instructorId: string | null = null;
  vehicleId: string | null = null;
  branchId: string | null = null;
  pickup: string | null = null;
  capacity: number | null = null;
  note: string | null = null;
  bookedBy: string | null = null;
  cancelledAt: Instant | null = null;
  /** event_attendee (a set) and event_focus (ordered) element collections. */
  attendees: string[] = [];
  focus: string[] = [];

  private static base(schoolId: string, type: string, title: string, start: Instant, end: Instant): CalendarEvent {
    const e = new CalendarEvent();
    e.schoolId = schoolId;
    e.type = type;
    e.title = title;
    e.startAt = start;
    e.endAt = end;
    e.status = 'scheduled';
    e.attendees = [];
    e.focus = [];
    markCollectionsLoaded(e);
    return e;
  }

  static lesson(schoolId: string, title: string, start: Instant, end: Instant, studentId: string, enrolmentId: string, instructorId: string, vehicleId: string, branchId: string, pickup: string | null, bookedBy: string | null): CalendarEvent {
    const e = CalendarEvent.base(schoolId, 'lesson', title, start, end);
    e.studentId = studentId;
    e.enrolmentId = enrolmentId;
    e.instructorId = instructorId;
    e.vehicleId = vehicleId;
    e.branchId = branchId;
    e.pickup = pickup;
    e.bookedBy = bookedBy;
    return e;
  }

  /** A theory class, DMT written test or trial, or NTMI medical booked by the office. */
  static appointment(schoolId: string, type: string, title: string, start: Instant, end: Instant, studentId: string | null, enrolmentId: string | null, instructorId: string | null, vehicleId: string | null, branchId: string | null, capacity: number | null, attendees: string[], note: string | null, bookedBy: string | null): CalendarEvent {
    const e = CalendarEvent.base(schoolId, type, title, start, end);
    e.studentId = studentId;
    e.enrolmentId = enrolmentId;
    e.instructorId = instructorId;
    e.vehicleId = vehicleId;
    e.branchId = branchId;
    e.capacity = capacity;
    for (const a of attendees) if (!e.attendees.includes(a)) e.attendees.push(a);
    if (e.attendees.length) markDirty(e, 'attendees');
    e.note = note;
    e.bookedBy = bookedBy;
    return e;
  }

  /** The demo seeder sets lesson focus and attendees directly. */
  setCollections(attendees: string[], focus: string[]) {
    this.attendees = [...new Set(attendees)];
    this.focus = [...focus];
    markDirty(this, 'attendees');
    markDirty(this, 'focus');
  }

  /** Reschedule: same length, new start. */
  move(start: Instant, end: Instant) {
    this.startAt = start;
    this.endAt = end;
  }

  cancel(now: Instant) {
    this.status = 'cancelled';
    this.cancelledAt = now;
  }

  takeCollectionWrites(): CollectionWrite[] {
    return takeWrites(this, {
      attendees: () => ({ table: 'event_attendee', ownerColumn: 'event_id', ownerId: this.id, columns: ['student_id'], rows: this.attendees.map((a) => [a]) }),
      focus: () => ({ table: 'event_focus', ownerColumn: 'event_id', ownerId: this.id, columns: ['skill_key', 'sort'], rows: this.focus.map((f, i) => [f, i]) }),
    });
  }

  toView(): EventView {
    return {
      id: this.id,
      schoolId: this.schoolId,
      type: this.type,
      title: this.title,
      start: this.startAt,
      end: this.endAt,
      status: this.status,
      studentId: this.studentId,
      enrolmentId: this.enrolmentId,
      instructorId: this.instructorId,
      vehicleId: this.vehicleId,
      branchId: this.branchId,
      pickup: this.pickup,
      capacity: this.capacity,
      attendees: this.attendees.length === 0 && this.type !== 'theory' ? null : [...this.attendees],
      focus: this.focus.length === 0 ? null : [...this.focus],
      note: this.note,
    };
  }
}

export const CalendarEventSchema = defineEntity(CalendarEvent, 'calendarEvent', {
  ...baseProperties(),
  schoolId: Col.plain,
  type: Col.plain,
  title: Col.plain,
  startAt: Col.instant,
  endAt: Col.instant,
  status: Col.plain,
  studentId: Col.plain,
  enrolmentId: Col.plain,
  instructorId: Col.plain,
  vehicleId: Col.plain,
  branchId: Col.plain,
  pickup: Col.plain,
  capacity: Col.plain,
  note: Col.plain,
  bookedBy: Col.plain,
  cancelledAt: Col.instant,
});

/** CalendarEventRepository: queries plus element-collection loading. */
@Injectable()
export class CalendarEventRepository {
  constructor(private readonly db: Db) {}

  async findById(id: string): Promise<CalendarEvent | null> {
    const e = await this.db.repo(CalendarEventSchema).findUnique(id);
    if (e) await this.hydrate([e]);
    return e;
  }

  persist(e: CalendarEvent) {
    return this.db.persist(e);
  }

  /** Clashing candidates: not cancelled, overlapping [since, until), sharing the instructor, vehicle or student. */
  async overlapping(since: Instant, until: Instant, instructorId: string | null, vehicleId: string | null, studentId: string | null): Promise<CalendarEvent[]> {
    const or: Prisma.CalendarEventWhereInput[] = [];
    // `x = NULL` is never true: a missing id matches nothing, as in the JPQL query.
    if (instructorId != null) or.push({ instructorId });
    if (vehicleId != null) or.push({ vehicleId });
    if (studentId != null) or.push({ studentId });
    if (or.length === 0) return [];
    return this.find({ status: { not: 'cancelled' }, startAt: { lt: dbValue.instant(until) }, endAt: { gt: dbValue.instant(since) }, OR: or }, [{ id: 'asc' }]);
  }

  async ofSchool(schoolId: string, from: Instant, to: Instant) {
    return this.find({ schoolId, startAt: { gte: dbValue.instant(from), lt: dbValue.instant(to) } });
  }

  async ofInstructor(instructorId: string, from: Instant, to: Instant) {
    return this.find({ instructorId, startAt: { gte: dbValue.instant(from), lt: dbValue.instant(to) } });
  }

  /** The student's own events plus theory classes they're on the list for. */
  async ofStudent(studentId: string, from: Instant, to: Instant) {
    const ids = await this.db.query<{ id: string }>(
      `SELECT DISTINCT e.id, e.start_at FROM calendar_event e LEFT JOIN event_attendee a ON a.event_id = e.id
       WHERE (e.student_id = ?::uuid OR (e.type = 'theory' AND a.student_id = ?::uuid)) AND e.start_at >= ? AND e.start_at < ?
       ORDER BY e.start_at, e.id`,
      [studentId, studentId, from, to],
    );
    if (ids.length === 0) return [];
    return this.find({ id: { in: ids.map((r) => r.id) } });
  }

  async byEnrolments(enrolmentIds: string[]) {
    if (enrolmentIds.length === 0) return [];
    return this.find({ enrolmentId: { in: enrolmentIds } });
  }

  private async find(where: Prisma.CalendarEventWhereInput, orderBy: Prisma.CalendarEventOrderByWithRelationInput[] = [{ startAt: 'asc' }, { id: 'asc' }]): Promise<CalendarEvent[]> {
    return this.hydrate(await this.db.repo(CalendarEventSchema).findMany({ where, orderBy }));
  }

  async hydrate(list: CalendarEvent[]): Promise<CalendarEvent[]> {
    for (const e of list) this.db.track(e);
    const need = list.filter((e) => !collectionsLoaded(e));
    if (need.length === 0) return list;
    const ids = need.map((e) => e.id);
    const ph = placeholders(ids.length);
    const att = await this.db.query<{ event_id: string; student_id: string }>(`SELECT event_id, student_id FROM event_attendee WHERE event_id IN (${ph}) ORDER BY event_id, student_id`, ids);
    const foc = await this.db.query<{ event_id: string; skill_key: string }>(`SELECT event_id, skill_key FROM event_focus WHERE event_id IN (${ph}) ORDER BY event_id, sort`, ids);
    for (const e of need) {
      // Hibernate loaded the Set into a HashSet: its iteration order is what the Java API returned.
      e.attendees = javaHashSetOrder(att.filter((r) => r.event_id === e.id).map((r) => r.student_id));
      e.focus = foc.filter((r) => r.event_id === e.id).map((r) => r.skill_key);
      markCollectionsLoaded(e);
    }
    return list;
  }
}

@Injectable()
export class JpaCalendar extends Calendar {
  constructor(
    private readonly db: Db,
    private readonly events: CalendarEventRepository,
  ) {
    super();
  }

  private read(fn: () => Promise<CalendarEvent[]>): Promise<EventView[]> {
    return this.db.tx(async () => (await fn()).map((e) => e.toView()), { readOnly: true });
  }

  ofSchool(schoolId: string, from: Instant, to: Instant) {
    return this.read(() => this.events.ofSchool(schoolId, from, to));
  }

  ofStudent(studentId: string, from: Instant, to: Instant) {
    return this.read(() => this.events.ofStudent(studentId, from, to));
  }

  ofInstructor(instructorId: string, from: Instant, to: Instant) {
    return this.read(() => this.events.ofInstructor(instructorId, from, to));
  }

  ofEnrolments(enrolmentIds: Iterable<string>) {
    const ids = [...enrolmentIds];
    if (ids.length === 0) return Promise.resolve([]);
    return this.read(() => this.events.byEnrolments(ids));
  }
}
