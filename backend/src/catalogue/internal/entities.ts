import type { Decimal } from 'decimal.js';
import { BaseEntity, baseProperties } from '../../shared/persistence/base-entity.js';
import type { VehicleClass } from '../../shared/domain/domain.js';
import { categoriesOf } from '../../shared/domain/licence.js';
import type { PackageView, ReviewView } from '../api.js';
import { defineEntity, Col } from '../../shared/persistence/entity.js';

/** Checked and normalised by PackageService before it reaches the entity. */
export interface PackageDetails {
  cls: VehicleClass | null;
  /** As sent; checked against the licence card by PackageService. */
  categories: string[];
  name: string | null;
  transmission: string | null;
  lessons: number;
  theoryHours: number;
  durationWeeks: number;
  price: Decimal | null;
  instalments: boolean;
  trialVehicle: boolean;
  popular: boolean;
}

/** A course a school sells (frontend type: Package). */
export class TrainingPackage extends BaseEntity {
  schoolId!: string;
  cls!: VehicleClass;
  /** Saved DMT categories (empty for packages from before categories: see categoriesOf). */
  categories: string[] = [];
  name!: string;
  transmission!: string;
  lessons!: number;
  theoryHours!: number;
  durationWeeks!: number;
  price!: Decimal;
  instalments!: boolean;
  trialVehicle!: boolean;
  popular!: boolean;
  visible!: boolean;
  sort!: number;

  /** New packages are shown on the public profile at once, after the school's existing ones. */
  static create(schoolId: string, d: PackageDetails, sort: number): TrainingPackage {
    const p = new TrainingPackage();
    p.schoolId = schoolId;
    p.visible = true;
    p.sort = sort;
    p.update(d);
    return p;
  }

  /** Packages page "Add package" / "Edit". Existing enrolments keep the price they signed up for. */
  update(d: PackageDetails) {
    this.cls = d.cls!;
    this.categories = [...d.categories];
    this.name = d.name!;
    this.transmission = d.transmission!;
    this.lessons = d.lessons;
    this.theoryHours = d.theoryHours;
    this.durationWeeks = d.durationWeeks;
    this.price = d.price!;
    this.instalments = d.instalments;
    this.trialVehicle = d.trialVehicle;
    this.popular = d.popular;
  }

  toView(): PackageView {
    return {
      id: this.id,
      schoolId: this.schoolId,
      cls: this.cls,
      categories: categoriesOf(this),
      name: this.name,
      transmission: this.transmission,
      lessons: this.lessons,
      theoryHours: this.theoryHours,
      durationWeeks: this.durationWeeks,
      price: this.price,
      instalments: this.instalments,
      trialVehicle: this.trialVehicle,
      popular: this.popular,
      visible: this.visible,
    };
  }
}

export const TrainingPackageSchema = defineEntity(TrainingPackage, 'trainingPackage', {
  ...baseProperties(),
  schoolId: Col.plain,
  cls: Col.plain,
  categories: Col.plain,
  name: Col.plain,
  transmission: Col.plain,
  lessons: Col.plain,
  theoryHours: Col.plain,
  durationWeeks: Col.plain,
  price: Col.decimal,
  instalments: Col.plain,
  trialVehicle: Col.plain,
  popular: Col.plain,
  visible: Col.plain,
  sort: Col.plain,
});

export class Review extends BaseEntity {
  schoolId!: string;
  enrolmentId: string | null = null;
  /** `platform` (from an enrolment) or `imported` (carried over when the school joined). */
  source!: string;
  author!: string;
  town!: string;
  rating!: number;
  body!: string;
  cls!: VehicleClass;
  status!: string;

  static create(schoolId: string, enrolmentId: string, author: string, town: string | null, rating: number, body: string, cls: VehicleClass): Review {
    const r = new Review();
    r.schoolId = schoolId;
    r.enrolmentId = enrolmentId;
    r.source = 'platform';
    r.author = author;
    r.town = town == null ? '' : town;
    r.rating = rating;
    r.body = body;
    r.cls = cls;
    r.status = 'published';
    return r;
  }

  toView(): ReviewView {
    return { id: this.id, schoolId: this.schoolId, enrolmentId: this.enrolmentId, author: this.author, town: this.town, rating: this.rating, text: this.body, date: this.createdAt, cls: this.cls };
  }
}

export const ReviewSchema = defineEntity(Review, 'review', {
  ...baseProperties(),
  schoolId: Col.plain,
  enrolmentId: Col.plain,
  source: Col.plain,
  author: Col.plain,
  town: Col.plain,
  rating: Col.plain,
  body: Col.plain,
  cls: Col.plain,
  status: Col.plain,
});

/** Reference data: a town learners search by, and the area used for "near" matches. */
export class Town {
  name!: string;
  district!: string;
  area!: string;
  searchable!: boolean;
  sort!: number;
}

export const TownSchema = defineEntity(Town, 'town', {
  name: { ...Col.plain, primary: true },
  district: Col.plain,
  area: Col.plain,
  searchable: Col.plain,
  sort: Col.plain,
});
