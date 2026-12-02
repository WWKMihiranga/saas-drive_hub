/** The owner's Settings page: booking rules, public profile, branches and staff. Owners only (not front desk). */
import { Controller, Delete, HttpCode, Patch, Put, Req } from '@nestjs/common';
import { Post } from '../../shared/web/routing.js';
import type { Request } from 'express';
import { Decimal } from 'decimal.js';
import { currentUser } from '../../shared/web/http.js';
import { F, pathUuid, readBody } from '../../shared/web/input.js';
import { strip } from '../../shared/domain/domain.js';
import { branchJson, settingsJson } from '../json.js';
import type { BranchDetails } from './entities.js';
import { SchoolOwnerService } from './school-owner.service.js';

const BRANCH_BODY = { name: F.string(), address: F.string(), town: F.string(), hours: F.string(), location: F.string(), lat: F.decimal(), lon: F.decimal() };

/** `location` is "lat, lon" as copied from Google Maps; `lat`/`lon` may be sent instead. */
function branchDetails(b: { name: string | null; address: string | null; town: string | null; hours: string | null; location: string | null; lat: Decimal | null; lon: Decimal | null }): BranchDetails {
  let la = b.lat;
  let lo = b.lon;
  if (b.location != null && b.location.includes(',')) {
    const i = b.location.indexOf(',');
    const parts = [b.location.substring(0, i), b.location.substring(i + 1)];
    la = bigDecimal(strip(parts[0]));
    lo = bigDecimal(strip(parts[1]));
    if (la === null || lo === null) {
      la = null;
      lo = null;
    }
  }
  return { name: b.name, address: b.address, town: b.town, hours: b.hours, lat: la, lon: lo };
}

/** new BigDecimal(String), or null where it throws NumberFormatException. */
function bigDecimal(s: string): Decimal | null {
  return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s) ? new Decimal(s) : null;
}

@Controller()
export class SchoolOwnerController {
  constructor(private readonly owner: SchoolOwnerService) {}

  /** Booking rules: free-cancellation cut-off, deposit percent, balance limit (owner only) */
  @Put('schools/:schoolId/settings')
  async rules(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, { cancelCutoffHours: F.integer(), depositPercent: F.integer(), bookingBalanceLimit: F.decimal() });
    return settingsJson(await this.owner.updateRules(currentUser(), schoolId, body.cancelCutoffHours, body.depositPercent, body.bookingBalanceLimit));
  }

  /** Public profile: tagline, about, phone, languages, photos, years in business; omitted fields stay (owner only) */
  @Patch('schools/:schoolId/profile')
  @HttpCode(204)
  async profile(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, { tagline: F.string(), about: F.string(), phone: F.string(), languages: F.list(F.string()), photos: F.list(F.string()), yearsActive: F.integer() });
    await this.owner.updateProfile(currentUser(), schoolId, body);
  }

  /** Add a branch (owner only) */
  @Post('schools/:schoolId/branches')
  @HttpCode(201)
  async addBranch(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, BRANCH_BODY);
    return branchJson(await this.owner.createBranch(currentUser(), schoolId, branchDetails(body)));
  }

  /** Edit a branch (owner only) */
  @Put('schools/:schoolId/branches/:branchId')
  async editBranch(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const branchId = pathUuid(req, 'branchId');
    const body = readBody(req, BRANCH_BODY);
    return branchJson(await this.owner.updateBranch(currentUser(), schoolId, branchId, branchDetails(body)));
  }

  /** Add an owner, front desk or accountant; they sign in with their mobile number (owner only) */
  @Post('schools/:schoolId/staff')
  @HttpCode(201)
  async addStaff(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, { name: F.string(), phone: F.string(), role: F.string() });
    return this.owner.addStaff(currentUser(), schoolId, body.name, body.phone, body.role);
  }

  /** Change a staff member's name or role (owner only) */
  @Put('schools/:schoolId/staff/:staffId')
  async editStaff(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const staffId = pathUuid(req, 'staffId');
    const body = readBody(req, { name: F.string(), phone: F.string(), role: F.string() });
    return this.owner.updateStaff(currentUser(), schoolId, staffId, body.name, body.role);
  }

  /** Remove a staff member and end their sign-in for this school (owner only) */
  @Delete('schools/:schoolId/staff/:staffId')
  @HttpCode(204)
  async removeStaff(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const staffId = pathUuid(req, 'staffId');
    await this.owner.removeStaff(currentUser(), schoolId, staffId);
  }
}
