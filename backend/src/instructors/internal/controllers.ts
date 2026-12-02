import { Controller, Get, HttpCode, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Post } from '../../shared/web/routing.js';
import { Db } from '../../shared/persistence/db.js';
import { AppClock } from '../../shared/time/time.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { BusinessRuleException, NotFoundException } from '../../shared/error/errors.js';
import { Roles } from '../../shared/security/current-user.js';
import { currentUser } from '../../shared/web/http.js';
import { F, pathUuid, readBody, V, validate } from '../../shared/web/input.js';
import { VEHICLE_CLASSES } from '../../shared/domain/domain.js';
import { instructorJson } from '../json.js';
import { Leave, LeaveSchema } from './entities.js';
import { InstructorAdminService, InstructorSelfService } from './services.js';

/** Field names match the frontend's Instructor type. */
const INSTRUCTOR_BODY = {
  branchId: F.uuid(),
  name: F.string(),
  gender: F.string(),
  phone: F.string(),
  licenceNo: F.string(),
  licenceExpiry: F.localDate(),
  years: F.integer(),
  languages: F.list(F.string()),
  classes: F.list(F.enumOf(VEHICLE_CLASSES)),
};

function details(b: { branchId: string | null; name: string | null; gender: string | null; phone: string | null; licenceNo: string | null; licenceExpiry: import('@js-joda/core').LocalDate | null; years: number | null; languages: (string | null)[] | null; classes: (import('../../shared/domain/domain.js').VehicleClass | null)[] | null }) {
  return { branchId: b.branchId, name: b.name, gender: b.gender, phoneE164: b.phone, licenceNo: b.licenceNo, licenceExpiry: b.licenceExpiry, years: b.years ?? 0, languages: b.languages, classes: b.classes };
}

@Controller()
export class InstructorAdminController {
  constructor(private readonly admin: InstructorAdminService) {}

  /** Add an instructor; with a mobile number they can sign in to the instructor app (owner only) */
  @Post('schools/:schoolId/instructors')
  @HttpCode(201)
  async create(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, INSTRUCTOR_BODY);
    return instructorJson(await this.admin.create(currentUser(), schoolId, details(body)));
  }

  /** Edit an instructor: licence, classes, languages, branch, phone (owner only) */
  @Put('schools/:schoolId/instructors/:instructorId')
  async edit(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const instructorId = pathUuid(req, 'instructorId');
    const body = readBody(req, INSTRUCTOR_BODY);
    return instructorJson(await this.admin.update(currentUser(), schoolId, instructorId, details(body)));
  }
}

@Controller()
export class InstructorSelfController {
  constructor(private readonly self: InstructorSelfService) {}

  /** My weekly hours: open[day][part], Monday-Saturday × early/morning/afternoon/evening */
  @Get('instructor/me/availability')
  async availability() {
    return { open: await this.self.grid(currentUser()) };
  }

  /** Save my weekly hours */
  @Put('instructor/me/availability')
  async saveAvailability(@Req() req: Request) {
    const body = readBody(req, { open: F.list(F.list(F.bool())) });
    return { open: await this.self.saveGrid(currentUser(), body.open) };
  }

  /** Ask the school for a day off */
  @Post('instructor/me/leave')
  @HttpCode(201)
  async requestLeave(@Req() req: Request) {
    const body = readBody(req, { date: F.localDate(), reason: F.string() });
    validate(body, { date: [V.notNull()], reason: [V.size(0, 200)] });
    return { id: await this.self.requestLeave(currentUser(), body.date!, body.reason) };
  }
}

@Controller()
export class LeaveDecisionController {
  constructor(
    private readonly db: Db,
    private readonly clock: AppClock,
    private readonly audit: AuditTrail,
  ) {}

  /** Approve or decline an instructor's leave request. Approved leave blocks new bookings that day. */
  @Post('schools/:schoolId/leave/:leaveId/decision')
  async decide(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const leaveId = pathUuid(req, 'leaveId');
    const body = readBody(req, { approve: F.booleanObj() });
    validate(body, { approve: [V.notNull()] });
    const user = currentUser();
    return this.db.tx(async () => {
      user.requireSchool(schoolId, Roles.OFFICE);
      const l = await this.db.repo(LeaveSchema).findUnique(leaveId);
      if (!l || l.schoolId !== schoolId) throw new NotFoundException('leave', leaveId);
      if (l.status !== 'requested') throw new BusinessRuleException('leave-decided', `This request was already ${l.status}.`);
      l.decide(body.approve!, user.userId, this.clock.instant());
      await this.audit.record(body.approve ? 'leave.approve' : 'leave.decline', 'instructor_leave', leaveId, schoolId, {});
      return l.toView();
    });
  }
}
