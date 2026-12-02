/** SchoolRepository / BranchRepository / StaffMemberRepository: queries plus element-collection loading. */
import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { Db } from '../../shared/persistence/db.js';
import { collectionsLoaded, markCollectionsLoaded, placeholders } from '../../shared/persistence/collections.js';
import type { VehicleClass } from '../../shared/domain/domain.js';
import { NotFoundException } from '../../shared/error/errors.js';
import { Branch, School, StaffMember, BranchSchema, SchoolSchema, StaffMemberSchema } from './entities.js';

@Injectable()
export class SchoolRepository {
  constructor(private readonly db: Db) {}

  async findById(id: string): Promise<School | null> {
    const s = await this.db.repo(SchoolSchema).findUnique(id);
    if (s) await this.hydrate([s]);
    return s;
  }

  async find(where: Prisma.SchoolWhereInput): Promise<School[]> {
    return this.hydrate(await this.db.repo(SchoolSchema).findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }));
  }

  async findAllById(ids: Iterable<string>): Promise<School[]> {
    const list = [...ids];
    if (list.length === 0) return [];
    // findAllById: rows in primary-key order, as MySQL (InnoDB) returned an IN list.
    return this.hydrate(await this.db.repo(SchoolSchema).findMany({ where: { id: { in: list } }, orderBy: [{ id: 'asc' }] }));
  }

  async existsBySlug(slug: string): Promise<boolean> {
    return (await this.db.repo(SchoolSchema).count({ where: { slug } })) > 0;
  }

  async existsByDmtReg(dmtReg: string): Promise<boolean> {
    return (await this.db.repo(SchoolSchema).count({ where: { dmtReg } })) > 0;
  }

  /** SELECT ... FOR UPDATE on the school row. */
  async lockById(id: string): Promise<School> {
    const rows = await this.db.query('SELECT id FROM school WHERE id = ?::uuid FOR UPDATE', [id]);
    if (rows.length === 0) throw new NotFoundException('school', id);
    return (await this.findById(id))!;
  }

  persist(s: School): School {
    return this.db.persist(s);
  }

  /** Loads languages, classes and photos (in their stored order) for schools that don't have them yet. */
  async hydrate(schools: School[]): Promise<School[]> {
    for (const s of schools) this.db.track(s);
    const need = schools.filter((s) => !collectionsLoaded(s));
    if (need.length === 0) return schools;
    const ids = need.map((s) => s.id);
    const ph = placeholders(ids.length);
    const langs = await this.db.query<{ school_id: string; locale: string }>(`SELECT school_id, locale FROM school_language WHERE school_id IN (${ph}) ORDER BY school_id, sort`, ids);
    const classes = await this.db.query<{ school_id: string; cls: VehicleClass }>(`SELECT school_id, cls FROM school_class WHERE school_id IN (${ph}) ORDER BY school_id, sort`, ids);
    const photos = await this.db.query<{ school_id: string; photo_key: string }>(`SELECT school_id, photo_key FROM school_photo WHERE school_id IN (${ph}) ORDER BY school_id, sort`, ids);
    for (const s of need) {
      s.languages = langs.filter((r) => r.school_id === s.id).map((r) => r.locale);
      s.classes = classes.filter((r) => r.school_id === s.id).map((r) => r.cls);
      s.photos = photos.filter((r) => r.school_id === s.id).map((r) => r.photo_key);
      markCollectionsLoaded(s);
    }
    return schools;
  }

  /* -- branches -- */

  async branchById(id: string): Promise<Branch | null> {
    return this.db.repo(BranchSchema).findUnique(id);
  }

  /** Display order: the main branch was created first. */
  async branchesBySchoolIds(schoolIds: string[]): Promise<Branch[]> {
    if (schoolIds.length === 0) return [];
    return this.db.repo(BranchSchema).findMany({ where: { schoolId: { in: schoolIds } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  }

  /* -- staff -- */

  async staffById(id: string): Promise<StaffMember | null> {
    return this.db.repo(StaffMemberSchema).findUnique(id);
  }

  async activeStaff(schoolId: string): Promise<StaffMember[]> {
    return this.db.repo(StaffMemberSchema).findMany({ where: { schoolId, active: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  }

  async existsActiveStaffPhone(schoolId: string, phone: string): Promise<boolean> {
    return (await this.db.repo(StaffMemberSchema).count({ where: { schoolId, phone, active: true } })) > 0;
  }
}
