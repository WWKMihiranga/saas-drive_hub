/**
 * Append-only record of who changed what (`audit_log`). Call it inside the transaction that makes
 * the change, so the entry exists exactly when the change does. The actor is the signed-in user of
 * the current request; jobs are recorded with no actor ("system").
 */
import { Injectable } from '@nestjs/common';
import type { Instant } from '@js-joda/core';
import { Db } from '../persistence/db.js';
import { AppClock } from '../time/time.js';
import { RequestContext } from '../web/request-context.js';
import { uuid4 } from '../persistence/uuid.js';
import { instantFromDb } from '../persistence/types.js';
import { writeJson } from '../json.js';

export interface AuditEntry {
  at: Instant;
  actorId: string | null;
  actorName: string | null;
  schoolId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string | null;
  requestId: string | null;
}

@Injectable()
export class AuditTrail {
  constructor(
    private readonly db: Db,
    private readonly clock: AppClock,
  ) {}

  async record(action: string, targetType: string, targetId: unknown, schoolId: string | null, details: Record<string, unknown> | Map<string, unknown> | null) {
    const actor = RequestContext.user();
    const empty = details == null || (details instanceof Map ? details.size === 0 : Object.keys(details).length === 0);
    await this.db.update(
      `INSERT INTO audit_log (id, at, actor_id, actor_name, school_id, action, target_type, target_id, details, request_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?)`,
      [
        uuid4(),
        this.clock.instant(),
        actor ? actor.userId : null,
        actor ? actor.name : 'system',
        schoolId,
        action,
        targetType,
        targetId == null ? null : String(targetId),
        empty ? null : writeJson(details),
        RequestContext.requestId() ?? null,
      ],
    );
  }

  /** Newest first; `schoolId` null = every school and platform-level entries. */
  async recent(schoolId: string | null, limit: number): Promise<AuditEntry[]> {
    const args: unknown[] = [];
    let where = '';
    if (schoolId != null) {
      where = 'WHERE school_id = ? ';
      args.push(schoolId);
    }
    args.push(Math.max(1, Math.min(limit, 500)));
    const rows = await this.db.query<Record<string, unknown>>(
      'SELECT at, actor_id, actor_name, school_id, action, target_type, target_id, details::text AS details, request_id FROM audit_log ' +
        where +
        'ORDER BY at DESC, id DESC LIMIT ?',
      args,
    );
    return rows.map((r) => ({
      at: instantFromDb(r.at)!,
      actorId: (r.actor_id as string) ?? null,
      actorName: (r.actor_name as string) ?? null,
      schoolId: (r.school_id as string) ?? null,
      action: r.action as string,
      targetType: r.target_type as string,
      targetId: (r.target_id as string) ?? null,
      details: (r.details as string) ?? null,
      requestId: (r.request_id as string) ?? null,
    }));
  }
}
