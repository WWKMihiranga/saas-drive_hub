import { Controller, Get, Put, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Instant } from '@js-joda/core';
import { Db } from '../../shared/persistence/db.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { BusinessZone } from '../../shared/time/time.js';
import { BusinessRuleException } from '../../shared/error/errors.js';
import { currentUser } from '../../shared/web/http.js';
import { F, queryInt, queryString, readBody, V, validate } from '../../shared/web/input.js';
import { isBlank, PhoneNumbers } from '../../shared/domain/domain.js';
import { instantFromDb } from '../../shared/persistence/types.js';
import type { Prefs } from '../api.js';
import { JdbcNotificationPrefs } from './outbox.js';

/** Profile page "SMS reminders" / "WhatsApp reminders" switches. */
@Controller()
export class NotificationPrefsController {
  constructor(
    private readonly db: Db,
    private readonly prefs: JdbcNotificationPrefs,
    private readonly audit: AuditTrail,
  ) {}

  /** My reminder settings */
  @Get('me/notification-prefs')
  async get() {
    return this.prefs.of(currentUser().userId);
  }

  /** Turn SMS reminders on or off (lesson and deadline reminders; codes and receipts always come) */
  @Put('me/notification-prefs')
  async put(@Req() req: Request) {
    const body = readBody(req, { sms: F.booleanObj(), whatsapp: F.booleanObj() });
    validate(body, { sms: [V.notNull()] });
    const user = currentUser();
    return this.db.tx(async () => {
      if (body.whatsapp === true) throw new BusinessRuleException('whatsapp-unavailable', 'WhatsApp reminders are coming in the next release.');
      const next: Prefs = { sms: body.sms!, whatsapp: false };
      await this.prefs.save(user.userId, next);
      await this.audit.record('notification-prefs.update', 'user', user.userId, null, { sms: next.sms });
      return next;
    });
  }
}

interface Message {
  createdAt: unknown;
  sentAt: unknown;
  phone: string;
  kind: string;
  template: string;
  locale: string;
  status: string;
  note: string | null;
  text: string | null;
}

/**
 * Local only (drivehub.dev-tools=true). With no SMS provider, this is where messages "arrive":
 * open http://localhost:8080/api/v1/dev/inbox (refreshes itself), or read /api/v1/dev/outbox as JSON.
 */
@Controller()
export class DevInboxController {
  constructor(
    private readonly db: Db,
    private readonly zone: BusinessZone,
  ) {}

  private async messages(phone: string | null, limit: number): Promise<Message[]> {
    const args: unknown[] = [];
    let where = '';
    if (phone != null && !isBlank(phone)) {
      where = 'WHERE phone = ? ';
      args.push(PhoneNumbers.normalizeMobile(phone) ?? phone);
    }
    args.push(Math.max(1, Math.min(limit, 500)));
    const rows = await this.db.query<Record<string, string | null>>(
      `SELECT created_at, sent_at, phone, kind, template_key, locale, status, last_error, params->>'text' AS text
       FROM notification_outbox ${where}ORDER BY created_at DESC, id DESC LIMIT ?`,
      args,
    );
    return rows.map((r) => ({
      createdAt: instantFromDb(r.created_at),
      sentAt: instantFromDb(r.sent_at),
      phone: r.phone!,
      kind: r.kind!,
      template: r.template_key!,
      locale: r.locale!,
      status: r.status!,
      note: r.last_error,
      text: r.text,
    }));
  }

  /** Latest outbox messages, newest first */
  @Get('dev/outbox')
  async outbox(@Req() req: Request) {
    return this.messages(queryString(req, 'phone'), queryInt(req, 'limit', 100)!);
  }

  /** The outbox as a page of phone messages */
  @Get('dev/inbox')
  async inbox(@Req() req: Request, @Res() res: Response) {
    const phone = queryString(req, 'phone');
    const rows: string[] = [];
    for (const m of await this.messages(phone, 200)) {
      const z = (m.createdAt as Instant).atZone(this.zone.id);
      const p = (n: number) => String(n).padStart(2, '0');
      const when = `${WEEKDAYS[z.dayOfWeek().value() - 1]} ${z.dayOfMonth()} ${MONTHS[z.monthValue() - 1]}, ${p(z.hour())}:${p(z.minute())}:${p(z.second())}`;
      rows.push(
        `<li class="${m.status}"><div class="meta"><a href="?phone=${esc(m.phone.replace('+', '%2B'))}">${esc(m.phone)}</a> · ${when} · ${m.template} · ${m.kind} · <b>${m.status}${
          m.note == null ? '' : ' (' + esc(m.note) + ')'
        }</b></div><p lang="${m.locale}">${esc(m.text ?? '')}</p></li>`,
      );
    }
    const filter = phone == null || isBlank(phone) ? 'all phones' : esc(phone) + ' · <a href="?">show all</a>';
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="5"><title>SMS inbox (local)</title><style>
:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--muted:#667;--line:#dde}
@media (prefers-color-scheme:dark){:root{--bg:#14161f;--card:#1d2030;--muted:#99a;--line:#2b2f44}}
body{margin:0;background:var(--bg);font:15px/1.45 system-ui,sans-serif}main{max-width:760px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:8px 0}small{color:var(--muted)}ul{list-style:none;padding:0}
li{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px;margin:10px 0}
li.skipped,li.failed{opacity:.6}.meta{font-size:12px;color:var(--muted)}p{margin:6px 0 0;white-space:pre-wrap}a{color:inherit}
</style></head><body><main><h1>SMS inbox</h1><small>No SMS provider yet: these are the messages that would have been sent.
Showing ${filter}, newest first. Refreshes every 5 seconds.</small><ul>${rows.length === 0 ? '<li>No messages yet.</li>' : rows.join('')}</ul></main></body></html>`;
    res.status(200).setHeader('Content-Type', 'text/html;charset=UTF-8');
    res.end(Buffer.from(html, 'utf8'));
  }
}

/** "EEE d MMM, HH:mm:ss" in the JVM's default (English) locale. */
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Spring's HtmlUtils.htmlEscape. */
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
