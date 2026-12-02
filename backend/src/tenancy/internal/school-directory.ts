import { Injectable } from '@nestjs/common';
import type { Decimal } from 'decimal.js';
import { Db } from '../../shared/persistence/db.js';
import { AppClock } from '../../shared/time/time.js';
import { ConflictException, InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { SchoolDirectory, type BranchView, type SchoolApplication, type SchoolSettingsView, type SchoolView, type StaffView } from '../api.js';
import { School, SchoolSettings, SchoolSchema, SchoolSettingsSchema } from './entities.js';
import { SchoolRepository } from './school-repository.js';
import { SchoolApplications } from './school-applications.js';

const ACTIVE = 'active';
const STATUSES = new Set(['active', 'pending', 'suspended', 'rejected']);
const ROLE_ORDER = ['owner', 'front_desk', 'accountant', 'instructor'];

/** Allowed admin decisions: from status to the statuses it may move to. */
const TRANSITIONS = new Map<string, Set<string>>([
  ['pending', new Set(['active', 'rejected'])],
  ['active', new Set(['suspended'])],
  ['suspended', new Set(['active'])],
  ['rejected', new Set(['active'])],
]);

@Injectable()
export class JpaSchoolDirectory extends SchoolDirectory {
  constructor(
    private readonly db: Db,
    private readonly schools: SchoolRepository,
    private readonly clock: AppClock,
    private readonly applications: SchoolApplications,
  ) {
    super();
  }

  private read<T>(fn: () => Promise<T>): Promise<T> {
    return this.db.tx(fn, { readOnly: true });
  }

  async staffOf(schoolId: string): Promise<StaffView[]> {
    return this.read(async () => {
      const list = await this.schools.activeStaff(schoolId);
      // Stable sort by role, keeping creation order within a role.
      return list
        .map((m, i) => ({ m, i }))
        .sort((a, b) => ROLE_ORDER.indexOf(a.m.role) - ROLE_ORDER.indexOf(b.m.role) || a.i - b.i)
        .map(({ m }) => m.toView());
    });
  }

  async byId(schoolId: string): Promise<SchoolView | null> {
    return this.read(async () => (await this.schools.findById(schoolId))?.toView() ?? null);
  }

  async byIds(schoolIds: Iterable<string>): Promise<SchoolView[]> {
    return this.read(async () => (await this.schools.findAllById(schoolIds)).map((s) => s.toView()));
  }

  async all(): Promise<SchoolView[]> {
    return this.read(async () => (await this.schools.find({})).map((s) => s.toView()));
  }

  async settingsOf(schoolId: string): Promise<SchoolSettingsView> {
    return this.read(async () => {
      const s = await this.db.repo(SchoolSettingsSchema).findFirst({ where: { schoolId } });
      if (!s) throw new NotFoundException('school settings', schoolId);
      return s.toView();
    });
  }

  async lock(schoolId: string): Promise<void> {
    await this.db.tx(async () => {
      await this.schools.lockById(schoolId);
    });
  }

  async setStatus(schoolId: string, status: string): Promise<string> {
    return this.db.tx(async () => {
      if (!STATUSES.has(status)) throw new InvalidParameterException('status', 'Unknown school status.');
      const school = await this.schools.findById(schoolId);
      if (!school) throw new NotFoundException('school', schoolId);
      const from = school.status;
      if (from === status) return from;
      if (!(TRANSITIONS.get(from)?.has(status) ?? false)) throw new ConflictException('invalid-transition', `A ${from} school can't be made ${status}.`);
      school.changeStatus(status, this.clock.instant());
      return from;
    });
  }

  async apply(application: SchoolApplication): Promise<string> {
    return this.db.tx(async () => this.applications.apply(application));
  }

  async recordPassRate(schoolId: string, percent: number): Promise<void> {
    await this.db.tx(async () => {
      const s = await this.schools.findById(schoolId);
      s?.setPassRate(Math.max(0, Math.min(100, percent)));
    });
  }

  async recordRating(schoolId: string, rating: Decimal, reviewCount: number): Promise<void> {
    await this.db.tx(async () => {
      const s = await this.schools.findById(schoolId);
      s?.setRating(rating, reviewCount);
    });
  }

  async activeSchools(): Promise<SchoolView[]> {
    return this.read(async () => (await this.schools.find({ status: ACTIVE })).map((s) => s.toView()));
  }

  async activeBySlug(slug: string): Promise<SchoolView | null> {
    return this.read(async () => {
      const s = await this.db.repo(SchoolSchema).findFirst({ where: { slug, status: ACTIVE } });
      if (!s) return null;
      await this.schools.hydrate([s]);
      return s.toView();
    });
  }

  async branchesOf(schoolIds: Iterable<string>): Promise<BranchView[]> {
    const ids = [...schoolIds];
    if (ids.length === 0) return [];
    return this.read(async () => (await this.schools.branchesBySchoolIds(ids)).map((b) => b.toView()));
  }
}
