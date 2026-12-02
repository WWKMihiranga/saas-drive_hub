/** The app's notifications (the bell): reading them, and marking them read. */
import { Controller, HttpCode, Injectable, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Db } from '../../shared/persistence/db.js';
import { AppClock } from '../../shared/time/time.js';
import { instantFromDb } from '../../shared/persistence/types.js';
import { Roles } from '../../shared/security/current-user.js';
import { currentUser } from '../../shared/web/http.js';
import { Post } from '../../shared/web/routing.js';
import { pathUuid } from '../../shared/web/input.js';
import { Notices, type NoticeView } from '../api.js';

@Injectable()
export class JdbcNotices extends Notices {
  constructor(
    private readonly db: Db,
    private readonly clock: AppClock,
  ) {
    super();
  }

  async of(audience: 'student' | 'school', ownerId: string, limit = 30): Promise<NoticeView[]> {
    const rows = await this.db.query<Record<string, unknown>>(
      'SELECT id, audience, owner_id, kind, tone, title, body, read_at, created_at FROM notice WHERE audience = ? AND owner_id = ?::uuid ORDER BY created_at DESC, id LIMIT ?',
      [audience, ownerId, limit],
    );
    return rows.map((r) => ({
      id: String(r.id),
      audience: String(r.audience),
      ownerId: String(r.owner_id),
      kind: String(r.kind),
      tone: String(r.tone),
      title: String(r.title),
      body: String(r.body),
      date: instantFromDb(r.created_at as never)!,
      read: r.read_at != null,
    }));
  }

  async markRead(audience: 'student' | 'school', ownerId: string): Promise<number> {
    return this.db.tx(() => this.db.update('UPDATE notice SET read_at = ? WHERE audience = ? AND owner_id = ?::uuid AND read_at IS NULL', [this.clock.instant(), audience, ownerId]));
  }
}

/** Opening the bell marks the notifications read. */
@Controller()
export class NoticesController {
  constructor(private readonly notices: Notices) {}

  /** Mark my notifications read (a guardian: their child's) */
  @Post('me/notices/read')
  @HttpCode(200)
  async mine() {
    return { read: await this.notices.markRead('student', currentUser().requireStudentOrGuardian()) };
  }

  /** Mark the school's notifications read (school office) */
  @Post('schools/:schoolId/notices/read')
  @HttpCode(200)
  async school(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    currentUser().requireSchool(schoolId, Roles.OFFICE);
    return { read: await this.notices.markRead('school', schoolId) };
  }
}
