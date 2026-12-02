/** The owner's Settings page: booking rules, public profile, branches and staff. Owners only (not front desk). */
import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { Db } from '../../shared/persistence/db.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { AppClock } from '../../shared/time/time.js';
import { Events } from '../../shared/events.js';
import { ConflictException, InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { PhoneNumbers, strip } from '../../shared/domain/domain.js';
import { javaScale } from '../../shared/web/input.js';
import type { CurrentUser, Role } from '../../shared/security/current-user.js';
import { SchoolAccessChanged } from '../../shared/security/school-access-changed.js';
import type { BranchView, SchoolSettingsView, StaffView } from '../api.js';
import { Branch, type BranchDetails, SchoolSettings, StaffMember, SchoolSettingsSchema } from './entities.js';
import { SchoolRepository } from './school-repository.js';
import { landline, text } from './school-applications.js';

const OWNER = new Set<Role>(['SCHOOL_OWNER']);

/** Library photo keys (src/lib/media.ts) or, later, stored file ids. */
const PHOTO_KEY = /^[A-Za-z0-9_-]{1,60}$/;
const LOCALES = new Set(['si', 'ta', 'en']);

/** Office roles the owner manages on the Settings page. Instructors are managed on the Instructors page. */
export const STAFF_ROLES = new Map<string, Role>([
  ['owner', 'SCHOOL_OWNER'],
  ['front_desk', 'FRONT_DESK'],
  ['accountant', 'ACCOUNTANT'],
]);

export interface Profile {
  tagline: string | null;
  about: string | null;
  phone: string | null;
  languages: (string | null)[] | null;
  photos: (string | null)[] | null;
  yearsActive: number | null;
}

function changedFields(p: Profile): string[] {
  const f: string[] = [];
  if (p.tagline != null) f.push('tagline');
  if (p.about != null) f.push('about');
  if (p.phone != null) f.push('phone');
  if (p.languages != null) f.push('languages');
  if (p.photos != null) f.push('photos');
  if (p.yearsActive != null) f.push('yearsActive');
  return f;
}

@Injectable()
export class SchoolOwnerService {
  constructor(
    private readonly db: Db,
    private readonly schools: SchoolRepository,
    private readonly clock: AppClock,
    private readonly audit: AuditTrail,
    private readonly events: Events,
  ) {}

  /**
   * Ranges match the Settings page sliders: cancel cut-off 2-48 hours (even), deposit 10-100 % (steps
   * of 5). The balance limit (unpaid amount above which lessons can't be booked) is 0-500,000.
   */
  async updateRules(user: CurrentUser, schoolId: string, cutoffHours: number | null, depositPercent: number | null, balanceLimit: Decimal | null): Promise<SchoolSettingsView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const s = await this.db.repo(SchoolSettingsSchema).findFirst({ where: { schoolId } });
      if (!s) throw new NotFoundException('school settings', schoolId);
      const current = s.toView();
      const cutoff = cutoffHours ?? current.cancelCutoffHours;
      const deposit = depositPercent ?? current.depositPercent;
      const limit = balanceLimit ?? current.bookingBalanceLimit;
      if (cutoff < 2 || cutoff > 48 || cutoff % 2 !== 0) throw new InvalidParameterException('cancelCutoffHours', 'Choose 2 to 48 hours, in steps of 2.');
      if (deposit < 10 || deposit > 100 || deposit % 5 !== 0) throw new InvalidParameterException('depositPercent', 'Choose 10 % to 100 %, in steps of 5.');
      if (limit.isNegative() && !limit.isZero()) throw new InvalidParameterException('bookingBalanceLimit', 'Choose Rs 0 to Rs 500,000.');
      if (limit.gt(500_000)) throw new InvalidParameterException('bookingBalanceLimit', 'Choose Rs 0 to Rs 500,000.');
      s.update(cutoff, deposit, limit, this.clock.instant());
      const after = s.toView();
      // SchoolSettingsView#equals: BigDecimal#equals is scale-sensitive (25000 from the page is not 25000.00 from the database).
      const sameLimit = balanceLimit == null || (balanceLimit.eq(current.bookingBalanceLimit) && javaScale(balanceLimit) === 2);
      if (!(after.cancelCutoffHours === current.cancelCutoffHours && after.depositPercent === current.depositPercent && sameLimit)) {
        await this.audit.record('school.settings', 'school', schoolId, schoolId, { cancelCutoffHours: cutoff, depositPercent: deposit, bookingBalanceLimit: limit });
      }
      return after;
    });
  }

  /**
   * Settings page "Public profile": tagline, about text, phone, teaching languages, photos and years
   * in business. Null fields are left as they are. The name and DMT registration are the registered
   * details and only change through the platform team.
   */
  async updateProfile(user: CurrentUser, schoolId: string, p: Profile): Promise<void> {
    await this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const school = await this.schools.findById(schoolId);
      if (!school) throw new NotFoundException('school', schoolId);
      if (p.tagline != null) {
        const t = strip(p.tagline);
        if (t.length > 200) throw new InvalidParameterException('tagline', 'Keep the tagline under 200 characters.');
        school.setTagline(t);
      }
      const about = p.about == null ? null : strip(p.about);
      if (about != null && about.length > 2000) throw new InvalidParameterException('about', 'Keep the description under 2,000 characters.');
      let phone: string | null = null;
      if (p.phone != null) {
        phone = PhoneNumbers.normalizeMobile(p.phone) ?? landline(p.phone);
        if (phone === null) throw new InvalidParameterException('phone', "Enter the school's phone number, for example 011 281 4412.");
      }
      const languages = p.languages == null ? null : [...new Set(p.languages)];
      if (languages != null && (languages.length === 0 || !languages.every((l) => l != null && LOCALES.has(l)))) {
        throw new InvalidParameterException('languages', 'Choose at least one teaching language.');
      }
      const photos = p.photos == null ? null : [...new Set(p.photos)];
      if (photos != null && (photos.length > 8 || !photos.every((k) => k != null && PHOTO_KEY.test(k)))) {
        throw new InvalidParameterException('photos', 'Choose up to 8 photos.');
      }
      if (p.yearsActive != null && (p.yearsActive < 0 || p.yearsActive > 100)) throw new InvalidParameterException('yearsActive', 'Enter 0 to 100 years.');
      school.updateProfile(about, phone, languages as string[] | null, photos as string[] | null, p.yearsActive);
      await this.audit.record('school.profile', 'school', schoolId, schoolId, { fields: changedFields(p) });
    });
  }

  /** Owner only. A branch's map location is "lat, lon" inside Sri Lanka. */
  async createBranch(user: CurrentUser, schoolId: string, input: BranchDetails): Promise<BranchView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const b = this.db.persist(Branch.create(schoolId, checked(input)));
      await this.db.flush();
      await this.audit.record('branch.create', 'branch', b.id, schoolId, { name: b.name });
      return b.toView();
    });
  }

  async updateBranch(user: CurrentUser, schoolId: string, branchId: string, input: BranchDetails): Promise<BranchView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const b = await this.schools.branchById(branchId);
      if (!b || b.schoolId !== schoolId) throw new NotFoundException('branch', branchId);
      b.update(checked(input));
      await this.audit.record('branch.update', 'branch', branchId, schoolId, { name: b.name });
      return b.toView();
    });
  }

  /**
   * Adds a staff member. With their mobile number they can sign in at once with the usual SMS code;
   * the account is created for that number if it is new.
   */
  async addStaff(user: CurrentUser, schoolId: string, name: string | null, phone: string | null, role: string | null): Promise<StaffView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const n = text(name, 120, 'name', 'Enter their name.');
      const mobile = PhoneNumbers.normalizeMobile(phone ?? '');
      if (mobile === null) throw new InvalidParameterException('phone', 'Enter their mobile number, for example 077 123 4567.');
      const r = staffRole(role);
      if (await this.schools.existsActiveStaffPhone(schoolId, mobile)) throw new ConflictException('duplicate-staff', `${PhoneNumbers.display(mobile)} is already on your staff list.`);
      const m = this.db.persist(StaffMember.create(schoolId, n, mobile, role!));
      await this.db.flush();
      await this.events.publish(SchoolAccessChanged.grant(schoolId, r, mobile, n, null));
      await this.audit.record('staff.add', 'staff', m.id, schoolId, { role });
      return m.toView();
    });
  }

  /** Name and role. A role change takes effect at their next sign-in or token refresh (within 15 minutes). */
  async updateStaff(user: CurrentUser, schoolId: string, staffId: string, name: string | null, role: string | null): Promise<StaffView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const m = await this.ownedStaff(schoolId, staffId);
      const n = text(name, 120, 'name', 'Enter their name.');
      const to = staffRole(role);
      const from = STAFF_ROLES.get(m.role);
      if (from === 'SCHOOL_OWNER' && to !== 'SCHOOL_OWNER') await this.requireAnotherOwner(schoolId, m);
      m.update(n, role!);
      if (m.phone != null && from !== to) {
        await this.events.publish(SchoolAccessChanged.revoke(schoolId, from!, m.phone));
        await this.events.publish(SchoolAccessChanged.grant(schoolId, to, m.phone, n, null));
      }
      await this.audit.record('staff.update', 'staff', staffId, schoolId, { role });
      return m.toView();
    });
  }

  /** Removes them from the roster and ends their sign-in for this school. The school always keeps one owner. */
  async removeStaff(user: CurrentUser, schoolId: string, staffId: string): Promise<void> {
    await this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const m = await this.ownedStaff(schoolId, staffId);
      const r = STAFF_ROLES.get(m.role);
      if (r === 'SCHOOL_OWNER') await this.requireAnotherOwner(schoolId, m);
      m.deactivate();
      if (m.phone != null && r != null) await this.events.publish(SchoolAccessChanged.revoke(schoolId, r, m.phone));
      await this.audit.record('staff.remove', 'staff', staffId, schoolId, { role: m.role });
    });
  }

  private async ownedStaff(schoolId: string, staffId: string): Promise<StaffMember> {
    // Instructors' roster rows are managed on the Instructors page.
    const m = await this.schools.staffById(staffId);
    if (!m || m.schoolId !== schoolId || !m.active || !STAFF_ROLES.has(m.role)) throw new NotFoundException('staff member', staffId);
    return m;
  }

  private async requireAnotherOwner(schoolId: string, leaving: StaffMember) {
    const another = (await this.schools.activeStaff(schoolId)).some((x) => x.role === 'owner' && x.id !== leaving.id);
    if (!another) throw new ConflictException('last-owner', 'A school needs at least one owner. Add another owner first.');
  }
}

function staffRole(role: string | null): Role {
  const r = role == null ? undefined : STAFF_ROLES.get(role);
  if (r === undefined) throw new InvalidParameterException('role', 'Choose owner, front desk or accountant.');
  return r;
}

function checked(d: BranchDetails): BranchDetails {
  const name = text(d.name, 120, 'name', 'Enter the branch name (up to 120 characters).');
  const address = text(d.address, 200, 'address', 'Enter the address (up to 200 characters).');
  const town = text(d.town, 80, 'town', 'Enter the town.');
  const hours = d.hours == null ? '' : strip(d.hours);
  if (hours.length > 120) throw new InvalidParameterException('hours', 'Keep the opening hours under 120 characters.');
  // Sri Lanka, with a margin: 5.7-10.0 N, 79.4-82.0 E.
  if (d.lat == null || d.lon == null || d.lat.toNumber() < 5.7 || d.lat.toNumber() > 10.0 || d.lon.toNumber() < 79.4 || d.lon.toNumber() > 82.0) {
    throw new InvalidParameterException('location', 'Paste the map location from Google Maps, for example 6.8720, 79.8890.');
  }
  return { name, address, town, hours, lat: d.lat.toDecimalPlaces(6, Decimal.ROUND_HALF_UP), lon: d.lon.toDecimalPlaces(6, Decimal.ROUND_HALF_UP) };
}
