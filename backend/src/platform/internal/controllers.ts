import { Controller, Get, HttpCode, Patch, Put, Req } from '@nestjs/common';
import { Post } from '../../shared/web/routing.js';
import type { Request } from 'express';
import { Db } from '../../shared/persistence/db.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { currentUser } from '../../shared/web/http.js';
import { F, pathUuid, queryInt, queryUuid, readBody, readBodyAs, V, validate } from '../../shared/web/input.js';
import { strip } from '../../shared/domain/domain.js';
import { PlatformAdminService } from './platform-admin.service.js';
import { SalesLead } from './entities.js';

const PLAN_FORM = F.object({ code: F.string(), name: F.string(), price: F.decimal(), students: F.int(), sms: F.int(), branches: F.int() });
const RULE_VALUES = F.map(F.integer());

@Controller()
export class PlatformAdminController {
  constructor(
    private readonly service: PlatformAdminService,
    private readonly audit: AuditTrail,
  ) {}

  /** Subscription plans (0 = unlimited) */
  @Get('admin/plans')
  async plans() {
    currentUser().requireAdmin();
    return this.service.plans();
  }

  /** Save subscription plans (new values apply to new billing periods) */
  @Put('admin/plans')
  async savePlans(@Req() req: Request) {
    const plans = readBodyAs(req, F.list(PLAN_FORM));
    currentUser().requireAdmin();
    return this.service.savePlans(plans as never);
  }

  /** Licence rule library: platform defaults in effect today */
  @Get('admin/licence-rules')
  async rules() {
    currentUser().requireAdmin();
    return this.service.licenceRules();
  }

  /** Change platform defaults (effective today; history is kept) */
  @Put('admin/licence-rules')
  async saveRules(@Req() req: Request) {
    const values = readBodyAs(req, RULE_VALUES);
    currentUser().requireAdmin();
    return this.service.saveLicenceRules(values!);
  }

  /** One school's exceptions to the licence rule library */
  @Get('admin/schools/:schoolId/licence-rules')
  async schoolRules(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    currentUser().requireAdmin();
    return this.service.schoolRules(schoolId);
  }

  /** Set (a number) or remove (null) a school's own value for each rule, effective today */
  @Put('admin/schools/:schoolId/licence-rules')
  async saveSchoolRules(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const values = readBodyAs(req, RULE_VALUES);
    currentUser().requireAdmin();
    return this.service.saveSchoolRules(schoolId, values!);
  }

  /** Follow up a "Book a demo" lead: status and a note */
  @Patch('admin/leads/:leadId')
  async lead(@Req() req: Request) {
    const leadId = pathUuid(req, 'leadId');
    const body = readBody(req, { status: F.string(), note: F.string() });
    currentUser().requireAdmin();
    return this.service.followUpLead(leadId, body.status, body.note);
  }

  /** Audit log, newest first (optionally one school) */
  @Get('admin/audit')
  async auditLog(@Req() req: Request) {
    const schoolId = queryUuid(req, 'schoolId');
    const limit = queryInt(req, 'limit', 100)!;
    currentUser().requireAdmin();
    return this.audit.recent(schoolId, limit);
  }
}

/** `POST /api/v1/public/leads`: the For Schools "Book a demo" form. */
@Controller()
export class PublicLeadController {
  constructor(private readonly db: Db) {}

  /** Request a demo (For Schools page) */
  @Post('public/leads')
  @HttpCode(201)
  async create(@Req() req: Request) {
    const b = readBody(req, { name: F.string(), school: F.string(), phone: F.string(), town: F.string() });
    validate(b, {
      name: [V.notBlank(), V.size(0, 120)],
      school: [V.notBlank(), V.size(0, 160)],
      phone: [V.notBlank(), V.pattern('^\\+?(?:[0-9][ \\t\\n\\x0B\\f\\r-]?){9,15}$', 'Enter a valid phone number.')],
      town: [V.notBlank(), V.size(0, 80)],
    });
    return this.db.tx(async () => {
      const lead = this.db.persist(new SalesLead(strip(b.name!), strip(b.school!), b.phone!.replace(/[ \t\n\x0B\f\r-]/g, ''), strip(b.town!)));
      return { id: lead.id };
    });
  }
}
