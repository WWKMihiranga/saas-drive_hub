import { Injectable } from '@nestjs/common';
import type { Instant } from '@js-joda/core';
import { Db } from '../../shared/persistence/db.js';
import { AppClock } from '../../shared/time/time.js';
import { NotFoundException } from '../../shared/error/errors.js';
import { instantFromDb } from '../../shared/persistence/types.js';
import { uuid4 } from '../../shared/persistence/uuid.js';
import { placeholders } from '../../shared/persistence/collections.js';
import type { PersonalData } from '../api.js';

/**
 * The `consent` table: one row per sharing period (granted_at to withdrawn_at). The current choice
 * for a (student, school) is the latest row; no row means the student was never asked, which counts
 * as sharing (the enrolment form grants it).
 */
@Injectable()
export class ConsentStore {
  constructor(private readonly db: Db) {}

  /** student id -> currently sharing, for students that have a consent row with the school. */
  async latestForSchool(studentIds: string[], schoolId: string): Promise<Map<string, boolean>> {
    const out = new Map<string, boolean>();
    if (studentIds.length === 0) return out;
    const rows = await this.db.query<{ student_id: string; sharing: boolean }>(
      `SELECT student_id, withdrawn_at IS NULL AS sharing FROM consent WHERE school_id = ?::uuid AND student_id IN (${placeholders(studentIds.length)}) ORDER BY granted_at, id`,
      [schoolId, ...studentIds],
    );
    for (const r of rows) out.set(r.student_id, r.sharing); // later rows overwrite earlier ones
    return out;
  }

  /** school id -> currently sharing, in enrolment order. */
  async latestOfStudent(studentId: string): Promise<Map<string, boolean>> {
    const out = new Map<string, boolean>();
    const rows = await this.db.query<{ school_id: string; sharing: boolean }>('SELECT school_id, withdrawn_at IS NULL AS sharing FROM consent WHERE student_id = ?::uuid ORDER BY granted_at, id', [studentId]);
    for (const r of rows) out.set(r.school_id, r.sharing);
    return out;
  }

  async historyOf(studentId: string): Promise<PersonalData['consents']> {
    const rows = await this.db.query<{ school_id: string; granted_at: string; withdrawn_at: string | null }>(
      'SELECT school_id, granted_at, withdrawn_at FROM consent WHERE student_id = ?::uuid ORDER BY granted_at, id',
      [studentId],
    );
    return rows.map((r) => ({ schoolId: r.school_id, grantedAt: instantFromDb(r.granted_at)!, withdrawnAt: instantFromDb(r.withdrawn_at) }));
  }

  /** Returns true if the choice changed. */
  async set(studentId: string, schoolId: string, share: boolean, now: Instant): Promise<boolean> {
    const current = (await this.latestOfStudent(studentId)).get(schoolId);
    if (current === undefined) throw new NotFoundException('school', schoolId);
    if (current === share) return false;
    if (share) {
      await this.db.update('INSERT INTO consent (id, student_id, school_id, granted_at) VALUES (?::uuid, ?::uuid, ?::uuid, ?)', [uuid4(), studentId, schoolId, now]);
    } else {
      await this.db.update('UPDATE consent SET withdrawn_at = ? WHERE student_id = ?::uuid AND school_id = ?::uuid AND withdrawn_at IS NULL', [now, studentId, schoolId]);
    }
    return true;
  }

  /** Account deletion: stop sharing everywhere. */
  async withdrawAll(studentId: string, now: Instant) {
    await this.db.update('UPDATE consent SET withdrawn_at = ? WHERE student_id = ?::uuid AND withdrawn_at IS NULL', [now, studentId]);
  }
}

/** The `data_request` table: "Download my data" (logged when served) and "Delete my account". */
@Injectable()
export class DataRequests {
  constructor(
    private readonly db: Db,
    private readonly clock: AppClock,
  ) {}

  async of(studentId: string): Promise<PersonalData['requests']> {
    const rows = await this.db.query<Record<string, string | null>>(
      'SELECT request_type, status, requested_at, due_at, completed_at FROM data_request WHERE student_id = ?::uuid ORDER BY requested_at, id',
      [studentId],
    );
    return rows.map((r) => ({ type: r.request_type!, status: r.status!, requestedAt: instantFromDb(r.requested_at)!, dueAt: instantFromDb(r.due_at), completedAt: instantFromDb(r.completed_at) }));
  }

  async recordExport(studentId: string) {
    const now = this.clock.instant();
    await this.db.update("INSERT INTO data_request (id, student_id, request_type, status, requested_at, completed_at) VALUES (?::uuid, ?::uuid, 'export', 'completed', ?, ?)", [uuid4(), studentId, now, now]);
  }

  async pendingDeletion(studentId: string): Promise<Instant | null> {
    const rows = await this.db.query<{ due_at: string }>(
      "SELECT due_at FROM data_request WHERE student_id = ?::uuid AND request_type = 'delete' AND status = 'received' ORDER BY requested_at LIMIT 1",
      [studentId],
    );
    return rows.length ? instantFromDb(rows[0].due_at) : null;
  }

  async requestDeletion(studentId: string, now: Instant, due: Instant) {
    await this.db.update("INSERT INTO data_request (id, student_id, request_type, status, requested_at, due_at) VALUES (?::uuid, ?::uuid, 'delete', 'received', ?, ?)", [uuid4(), studentId, now, due]);
  }

  /** Due deletions, locked so two instances never erase the same account at once. */
  async lockDue(now: Instant, limit: number): Promise<{ id: string; studentId: string }[]> {
    const rows = await this.db.query<{ id: string; student_id: string }>(
      "SELECT id, student_id FROM data_request WHERE request_type = 'delete' AND status = 'received' AND due_at <= ? ORDER BY due_at LIMIT ? FOR UPDATE SKIP LOCKED",
      [now, limit],
    );
    return rows.map((r) => ({ id: r.id, studentId: r.student_id }));
  }

  async complete(requestId: string, now: Instant) {
    await this.db.update("UPDATE data_request SET status = 'completed', completed_at = ? WHERE id = ?::uuid", [now, requestId]);
  }
}
