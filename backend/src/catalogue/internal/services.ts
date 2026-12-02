import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { Db } from '../../shared/persistence/db.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { ConflictException, InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import type { CurrentUser, Role } from '../../shared/security/current-user.js';
import { javaRound, Money, num, squash, strip, VEHICLE_CLASSES, type VehicleClass } from '../../shared/domain/domain.js';
import { SchoolDirectory, type BranchView, type SchoolView } from '../../tenancy/api.js';
import { InstructorDirectory } from '../../instructors/api.js';
import { PlanDirectory } from '../../platform/api.js';
import { PackageDirectory, Reviews, type PackageView, type ReviewView } from '../api.js';
import { categoriesOf, isLicenceCategory, LICENCE_CATEGORIES, mainClass } from '../../shared/domain/licence.js';
import { Review, Town, TrainingPackage, type PackageDetails, ReviewSchema, TownSchema, TrainingPackageSchema } from './entities.js';

const OWNER = new Set<Role>(['SCHOOL_OWNER']);

@Injectable()
export class JpaPackageDirectory extends PackageDirectory {
  constructor(private readonly db: Db) {
    super();
  }

  async byId(packageId: string): Promise<PackageView | null> {
    return this.db.tx(async () => (await this.db.repo(TrainingPackageSchema).findUnique(packageId))?.toView() ?? null, { readOnly: true });
  }

  async ofSchools(schoolIds: Iterable<string>): Promise<PackageView[]> {
    const ids = [...schoolIds];
    if (ids.length === 0) return [];
    return this.db.tx(async () => (await this.db.repo(TrainingPackageSchema).findMany({ where: { schoolId: { in: ids } }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] })).map((p) => p.toView()), { readOnly: true });
  }
}

@Injectable()
export class JpaReviews extends Reviews {
  constructor(
    private readonly db: Db,
    private readonly schools: SchoolDirectory,
  ) {
    super();
  }

  async add(schoolId: string, enrolmentId: string, author: string, town: string, rating: number, text: string | null, cls: VehicleClass): Promise<ReviewView> {
    return this.db.tx(async () => {
      if (rating < 1 || rating > 5) throw new InvalidParameterException('rating', 'Choose 1 to 5 stars.');
      const body = text == null ? '' : strip(text);
      if (body.length < 10 || body.length > 1000) throw new InvalidParameterException('text', 'Write 10 to 1,000 characters about your lessons.');
      if ((await this.db.repo(ReviewSchema).count({ where: { enrolmentId } })) > 0) throw new ConflictException('already-reviewed', "You've already reviewed this course.");
      const r = this.db.persist(Review.create(schoolId, enrolmentId, author, town, rating, body, cls));
      await this.db.flush();
      const school = await this.schools.byId(schoolId);
      if (!school) throw new NotFoundException('school', schoolId);
      const count = school.reviewCount + 1;
      const sum = school.rating.times(school.reviewCount).plus(rating);
      await this.schools.recordRating(schoolId, sum.dividedBy(count).toDecimalPlaces(1, Decimal.ROUND_HALF_UP), count);
      return r.toView();
    });
  }

  async ofEnrolments(enrolmentIds: Iterable<string>): Promise<ReviewView[]> {
    const ids = [...enrolmentIds];
    if (ids.length === 0) return [];
    return this.db.tx(async () => // findByEnrolmentIdIn: MySQL served it from the unique enrolment_id index, so rows came in that order.
      (await this.db.repo(ReviewSchema).findMany({ where: { enrolmentId: { in: ids } }, orderBy: [{ enrolmentId: 'asc' }] })).map((r) => r.toView()), { readOnly: true });
  }
}

const MAX_PRICE = new Decimal(1_000_000);

/** The owner's Packages page: add, edit, show and hide. Owners only (not front desk), like the other pricing tools. */
@Injectable()
export class PackageService {
  constructor(
    private readonly db: Db,
    private readonly audit: AuditTrail,
  ) {}

  async create(user: CurrentUser, schoolId: string, input: PackageDetails): Promise<PackageView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const d = checked(input);
      const existing = await this.db.repo(TrainingPackageSchema).findMany({ where: { schoolId }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] });
      const sort = (existing.length ? Math.max(...existing.map((p) => p.sort)) : -1) + 1;
      const p = this.db.persist(TrainingPackage.create(schoolId, d, sort));
      await this.db.flush();
      await this.audit.record('package.create', 'package', p.id, schoolId, { name: d.name, price: d.price });
      return p.toView();
    });
  }

  async update(user: CurrentUser, schoolId: string, packageId: string, input: PackageDetails): Promise<PackageView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const p = await this.owned(schoolId, packageId);
      const d = checked(input);
      p.update(d);
      await this.audit.record('package.update', 'package', packageId, schoolId, { name: d.name, price: d.price });
      return p.toView();
    });
  }

  /** Hidden packages leave the public profile and can't be enrolled in online; existing students are unaffected. */
  async setVisible(user: CurrentUser, schoolId: string, packageId: string, visible: boolean): Promise<PackageView> {
    return this.db.tx(async () => {
      user.requireSchool(schoolId, OWNER);
      const p = await this.owned(schoolId, packageId);
      p.visible = visible;
      await this.audit.record(visible ? 'package.show' : 'package.hide', 'package', packageId, schoolId, {});
      return p.toView();
    });
  }

  /** Another school's package is "not found" (tenancy convention: 404, not 403). */
  private async owned(schoolId: string, packageId: string): Promise<TrainingPackage> {
    const p = await this.db.repo(TrainingPackageSchema).findUnique(packageId);
    if (!p || p.schoolId !== schoolId) throw new NotFoundException('package', packageId);
    return p;
  }
}

/** Ranges match the form on the Packages page. */
function checked(d: PackageDetails): PackageDetails {
  const name = d.name == null ? '' : squash(d.name);
  if (name === '' || name.length > 120) throw new InvalidParameterException('name', 'Enter a package name (up to 120 characters).');
  // Categories decide the main vehicle; a client sending only a class gets that class's categories.
  const picked: string[] = d.categories.length ? d.categories : d.cls != null ? categoriesOf({ cls: d.cls }) : [];
  if (picked.length === 0) throw new InvalidParameterException('categories', 'Choose the licence categories this course is for.');
  if (picked.some((c) => !isLicenceCategory(c))) throw new InvalidParameterException('categories', 'Choose categories from the licence card (A1, A, B1, B, C1, C, CE, D1, D, DE, G1, G, J).');
  const categories = LICENCE_CATEGORIES.filter((c) => picked.includes(c));
  if (categories.length > 6) throw new InvalidParameterException('categories', 'Choose up to 6 categories for one course.');
  const cls = mainClass(categories);
  if (cls == null) throw new InvalidParameterException('categories', 'Add a category taught on the road: motorcycle, three-wheeler, car or a heavy vehicle.');
  if (!['manual', 'auto'].includes(String(d.transmission))) throw new InvalidParameterException('transmission', 'Choose manual or automatic.');
  if (d.lessons < 1 || d.lessons > 100) throw new InvalidParameterException('lessons', 'Choose 1 to 100 practical lessons.');
  if (d.theoryHours < 0 || d.theoryHours > 100) throw new InvalidParameterException('theoryHours', 'Choose 0 to 100 theory hours.');
  if (d.durationWeeks < 1 || d.durationWeeks > 104) throw new InvalidParameterException('durationWeeks', 'Choose 1 to 104 weeks.');
  const price = d.price;
  if (price == null || price.lte(0) || price.gt(MAX_PRICE) || !price.isInteger()) throw new InvalidParameterException('price', 'Enter a price from Rs 1 to Rs 1,000,000, in whole rupees.');
  return { ...d, name, cls, categories };
}

export type Sort = 'FEATURED' | 'RATING' | 'PASS' | 'PRICE';
export const SORTS: Sort[] = ['FEATURED', 'RATING', 'PASS', 'PRICE'];

export interface Filter {
  cls: VehicleClass | null;
  town: string | null;
  lang: string | null;
  female: boolean;
  sort: Sort;
}

/** JSON shape PublicDtos.PublicSchool (field names of the frontend's School type, plus extras). */
export interface PublicSchool {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  about: string | null;
  town: string;
  district: string;
  dmtReg: string;
  verified: boolean;
  status: string;
  rating: number;
  reviewCount: number;
  passRate: number;
  yearsActive: number;
  languages: string[];
  classes: VehicleClass[];
  femaleInstructors: boolean;
  phone: string;
  monogram: string;
  hue: number;
  photos: string[];
  plan: string | null;
  appliedAt: unknown;
  /** Extra: cheapest visible package, overall ("all") and per class. */
  fromPrice: Map<string, number>;
  /** Extra: first branch location, for map pins. */
  pin: { lat: number; lon: number } | null;
  /** Extra: towns a search should match (home town, branch towns, nearby towns). */
  serviceTowns: string[];
}

/**
 * Builds the public marketplace from tenancy (schools, branches), instructors and this module's
 * packages and reviews. Only `active` schools and visible packages are shown.
 */
@Injectable()
export class MarketplaceService {
  constructor(
    private readonly db: Db,
    private readonly schools: SchoolDirectory,
    private readonly instructors: InstructorDirectory,
    private readonly plans: PlanDirectory,
  ) {}

  private read<T>(fn: () => Promise<T>) {
    return this.db.tx(fn, { readOnly: true });
  }

  private visiblePackages(ids: string[]): Promise<TrainingPackage[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db.repo(TrainingPackageSchema).findMany({ where: { schoolId: { in: ids }, visible: true }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] });
  }

  async search(f: Filter): Promise<PublicSchool[]> {
    return this.read(async () => {
      let list = await this.listed(await this.schools.activeSchools());
      list = list.filter((s) => !(f.cls != null && !s.classes.includes(f.cls)));
      list = list.filter((s) => !(f.lang != null && !s.languages.includes(f.lang)));
      list = list.filter((s) => !(f.female && !s.femaleInstructors));
      list = list.filter((s) => !(f.town != null && !s.serviceTowns.includes(f.town)));
      const priceKey = f.cls == null ? 'all' : f.cls;
      // Array#sort is stable, so ties keep the featured order, as List.sort did.
      switch (f.sort) {
        case 'RATING':
          list.sort((a, b) => b.rating - a.rating);
          break;
        case 'PASS':
          list.sort((a, b) => b.passRate - a.passRate);
          break;
        case 'PRICE':
          list.sort((a, b) => (a.fromPrice.get(priceKey) ?? 0) - (b.fromPrice.get(priceKey) ?? 0));
          break;
        case 'FEATURED':
          break;
      }
      return list;
    });
  }

  async profile(slug: string) {
    return this.read(async () => {
      const school = await this.schools.activeBySlug(slug);
      if (!school) return null;
      const branches = await this.schools.branchesOf([school.id]);
      const pkgs = await this.visiblePackages([school.id]);
      const publicSchool = await this.toPublic(school, branches, pkgs, await this.areas(), await this.plans.codesById());
      const staff = (await this.instructors.publicProfilesOf(school.id)).map((i) => ({
        id: i.id,
        schoolId: i.schoolId,
        branchId: i.branchId,
        name: i.name,
        gender: i.gender,
        languages: i.languages,
        classes: i.classes,
        rating: num(i.rating),
        years: i.years,
      }));
      return { school: publicSchool, branches: branches.map(publicBranch), instructors: staff, packages: pkgs.map(publicPackage) };
    });
  }

  async reviewsOf(slug: string, cls: VehicleClass | null) {
    return this.read(async () => {
      const school = await this.schools.activeBySlug(slug);
      if (!school) return null;
      const rows = await this.db.repo(ReviewSchema).findMany({ where: { schoolId: school.id, status: 'published' }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] });
      return rows.filter((r) => cls == null || r.cls === cls).map((r) => publicReview(r, null));
    });
  }

  async featuredReviews(limit: number) {
    return this.read(async () => {
      const names = new Map((await this.schools.activeSchools()).map((s) => [s.id, s.name]));
      if (names.size === 0) return [];
      const rows = await this.db.repo(ReviewSchema).findMany({ where: { schoolId: { in: [...names.keys()] }, status: 'published' }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: limit });
      return rows.map((r) => publicReview(r, names.get(r.schoolId) ?? null));
    });
  }

  async stats() {
    return this.read(async () => {
      const active = await this.schools.activeSchools();
      const ids = active.map((s) => s.id);
      const pkgs = await this.visiblePackages(ids);
      const avgPass = javaRound(average(active.map((s) => s.passRate)));
      const byClass = new Map<VehicleClass, unknown>();
      for (const c of VEHICLE_CLASSES) {
        const ofClass = pkgs.filter((p) => p.cls === c);
        byClass.set(c, {
          packages: ofClass.length,
          manualFrom: minPrice(ofClass, 'manual'),
          autoFrom: minPrice(ofClass, 'auto'),
          avgWeeks: javaRound(average(ofClass.map((p) => p.durationWeeks))),
          avgLessons: javaRound(average(ofClass.map((p) => p.lessons))),
        });
      }
      const carPrices = pkgs.filter((p) => p.cls === 'B').map((p) => p.price);
      const carFrom = carPrices.length ? Money.forJson(Decimal.min(...carPrices)) : null;
      return { activeSchools: active.length, avgPassRate: avgPass, carFrom, classes: byClass };
    });
  }

  /* ------------------------------------------------------------------ */

  private async listed(active: SchoolView[]): Promise<PublicSchool[]> {
    const ids = active.map((s) => s.id);
    const branchesBySchool = new Map<string, BranchView[]>();
    for (const b of await this.schools.branchesOf(ids)) branchesBySchool.set(b.schoolId, [...(branchesBySchool.get(b.schoolId) ?? []), b]);
    const pkgsBySchool = new Map<string, TrainingPackage[]>();
    for (const p of await this.visiblePackages(ids)) pkgsBySchool.set(p.schoolId, [...(pkgsBySchool.get(p.schoolId) ?? []), p]);
    const areas = await this.areas();
    const planCodes = await this.plans.codesById();
    const out: PublicSchool[] = [];
    for (const s of active) out.push(await this.toPublic(s, branchesBySchool.get(s.id) ?? [], pkgsBySchool.get(s.id) ?? [], areas, planCodes));
    return out;
  }

  private async areas(): Promise<Map<string, string>> {
    return new Map((await this.db.repo(TownSchema).findMany()).map((t) => [t.name, t.area]));
  }

  private async toPublic(s: SchoolView, branches: BranchView[], pkgs: TrainingPackage[], areaOfTown: Map<string, string>, planCodes: Map<string, string>): Promise<PublicSchool> {
    const fromPrice = new Map<string, number>();
    if (pkgs.length) fromPrice.set('all', Money.forJson(Decimal.min(...pkgs.map((p) => p.price)))!);
    for (const c of VEHICLE_CLASSES) {
      const ofClass = pkgs.filter((p) => p.cls === c);
      if (ofClass.length) fromPrice.set(c, Money.forJson(Decimal.min(...ofClass.map((p) => p.price)))!);
    }
    const pin = branches.length === 0 ? null : { lat: num(branches[0].lat)!, lon: num(branches[0].lon)! };
    const serviceTowns: string[] = [];
    const addTown = (t: string) => {
      if (!serviceTowns.includes(t)) serviceTowns.push(t);
    };
    addTown(s.town);
    for (const b of branches) addTown(b.town);
    const area = areaOfTown.get(s.town);
    if (area !== undefined) {
      [...areaOfTown.entries()]
        .filter(([, a]) => a === area)
        .map(([name]) => name)
        .sort(compareJava)
        .forEach(addTown);
    }
    const plan = planCodes.get(s.planId) ?? null;
    // What learners can actually book: classes with a visible package (the school's own order first),
    // and "female instructors" only while one is on the roster.
    const offered: VehicleClass[] = [];
    for (const p of pkgs) if (!offered.includes(p.cls)) offered.push(p.cls);
    const classes = s.classes.filter((c) => offered.includes(c));
    for (const c of offered) if (!classes.includes(c)) classes.push(c);
    const female = (await this.instructors.publicProfilesOf(s.id)).some((i) => i.gender === 'female');
    return {
      id: s.id,
      slug: s.slug,
      name: s.name,
      tagline: s.tagline,
      about: s.about,
      town: s.town,
      district: s.district,
      dmtReg: s.dmtReg,
      verified: s.verified,
      status: s.status,
      rating: num(s.rating)!,
      reviewCount: s.reviewCount,
      passRate: s.passRate,
      yearsActive: s.yearsActive,
      languages: s.languages,
      classes,
      femaleInstructors: female,
      phone: s.phone,
      monogram: s.monogram,
      hue: s.hue,
      photos: s.photos,
      plan,
      appliedAt: s.appliedAt,
      fromPrice,
      pin,
      serviceTowns,
    };
  }
}

/** String#compareTo: UTF-16 code units. */
function compareJava(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function average(xs: number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}

function minPrice(pkgs: TrainingPackage[], transmission: string): number | null {
  const prices = pkgs.filter((p) => p.transmission === transmission).map((p) => p.price);
  return prices.length ? Money.forJson(Decimal.min(...prices)) : null;
}

function publicBranch(b: BranchView) {
  return { id: b.id, schoolId: b.schoolId, name: b.name, address: b.address, town: b.town, lat: num(b.lat), lon: num(b.lon), hours: b.hours };
}

function publicPackage(p: TrainingPackage) {
  return {
    id: p.id,
    schoolId: p.schoolId,
    cls: p.cls,
    categories: categoriesOf(p),
    name: p.name,
    transmission: p.transmission,
    lessons: p.lessons,
    theoryHours: p.theoryHours,
    durationWeeks: p.durationWeeks,
    price: Money.forJson(p.price),
    instalments: p.instalments,
    trialVehicle: p.trialVehicle,
    popular: p.popular,
  };
}

function publicReview(r: Review, schoolName: string | null) {
  return { id: r.id, schoolId: r.schoolId, author: r.author, town: r.town, rating: r.rating, text: r.body, date: r.createdAt, cls: r.cls, schoolName };
}
