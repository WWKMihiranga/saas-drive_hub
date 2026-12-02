import { Controller, Get, HttpCode, Patch, Put, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Post } from '../../shared/web/routing.js';
import { InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { currentUser } from '../../shared/web/http.js';
import { F, pathString, pathUuid, queryBool, queryInt, queryString, queryStringOr, readBody, V, validate } from '../../shared/web/input.js';
import { isBlank, strip, VEHICLE_CLASSES, type VehicleClass } from '../../shared/domain/domain.js';
import { packageJson } from '../json.js';
import { MarketplaceService, PackageService, SORTS, type Sort } from './services.js';

/** CacheControl.maxAge(60 s).cachePublic() */
const SHORT = 'max-age=60, public';

function blankToNull(s: string | null): string | null {
  return s == null || isBlank(s) ? null : strip(s);
}

function parseClass(cls: string | null): VehicleClass | null {
  const v = blankToNull(cls);
  if (v == null) return null;
  const up = v.toUpperCase();
  if (!(VEHICLE_CLASSES as readonly string[]).includes(up)) throw new InvalidParameterException('cls', 'cls must be A, B, B1 or C.');
  return up as VehicleClass;
}

function parseLang(lang: string | null): string | null {
  let v = blankToNull(lang);
  if (v == null) return null;
  v = v.toLowerCase();
  if (!['en', 'si', 'ta'].includes(v)) throw new InvalidParameterException('lang', 'lang must be en, si or ta.');
  return v;
}

function parseSort(sort: string): Sort {
  const v = strip(sort).toUpperCase();
  if (!(SORTS as string[]).includes(v)) throw new InvalidParameterException('sort', 'sort must be featured, rating, pass or price.');
  return v as Sort;
}

/** Marketplace endpoints for visitors (no sign-in). */
@Controller()
export class PublicMarketplaceController {
  constructor(private readonly marketplace: MarketplaceService) {}

  /** Listed schools, optionally filtered and sorted (no parameters: every listed school in featured order). */
  @Get('public/schools')
  async schools(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const cls = queryString(req, 'cls');
    const town = queryString(req, 'town');
    const lang = queryString(req, 'lang');
    const female = queryBool(req, 'female', false);
    const sort = queryStringOr(req, 'sort', 'featured');
    const filter = { cls: parseClass(cls), town: blankToNull(town), lang: parseLang(lang), female, sort: parseSort(sort) };
    const list = await this.marketplace.search(filter);
    res.setHeader('Cache-Control', SHORT);
    return list;
  }

  /** A school's public profile: school, branches, instructors and visible packages */
  @Get('public/schools/:slug')
  async school(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const slug = pathString(req, 'slug');
    const p = await this.marketplace.profile(slug);
    if (!p) throw new NotFoundException('school', slug);
    res.setHeader('Cache-Control', SHORT);
    return p;
  }

  /** Published reviews of a school, newest first */
  @Get('public/schools/:slug/reviews')
  async reviews(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const slug = pathString(req, 'slug');
    const cls = queryString(req, 'cls');
    const r = await this.marketplace.reviewsOf(slug, parseClass(cls));
    if (!r) throw new NotFoundException('school', slug);
    res.setHeader('Cache-Control', SHORT);
    return r;
  }

  /** Latest reviews across all listed schools (home page) */
  @Get('public/reviews/featured')
  async featured(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const limit = queryInt(req, 'limit', 6)!;
    // @Min(1) @Max(24) on a @Validated controller: Spring's AOP method validation threw
    // ConstraintViolationException, which ProblemHandler answered as a 500.
    if (limit < 1 || limit > 24) throw new Error(`featured.limit: must be between 1 and 24 (was ${limit})`);
    const list = await this.marketplace.featuredReviews(limit);
    res.setHeader('Cache-Control', SHORT);
    return list;
  }

  /** Home page figures: listed schools, average pass rate, prices per class */
  @Get('public/stats')
  async stats(@Res({ passthrough: true }) res: Response) {
    const s = await this.marketplace.stats();
    res.setHeader('Cache-Control', SHORT);
    return s;
  }
}

const PACKAGE_BODY = {
  cls: F.enumOf(VEHICLE_CLASSES),
  categories: F.list(F.string()),
  name: F.string(),
  transmission: F.string(),
  lessons: F.integer(),
  theoryHours: F.integer(),
  durationWeeks: F.integer(),
  price: F.decimal(),
  instalments: F.booleanObj(),
  trialVehicle: F.booleanObj(),
  popular: F.booleanObj(),
};

function details(b: { cls: VehicleClass | null; categories: (string | null)[] | null; name: string | null; transmission: string | null; lessons: number | null; theoryHours: number | null; durationWeeks: number | null; price: import('decimal.js').Decimal | null; instalments: boolean | null; trialVehicle: boolean | null; popular: boolean | null }) {
  return {
    cls: b.cls,
    categories: (b.categories ?? []).filter((c): c is string => c != null),
    name: b.name,
    transmission: b.transmission,
    lessons: b.lessons ?? 0,
    theoryHours: b.theoryHours ?? 0,
    durationWeeks: b.durationWeeks ?? 0,
    price: b.price,
    instalments: b.instalments === true,
    trialVehicle: b.trialVehicle !== false,
    popular: b.popular === true,
  };
}

@Controller()
export class PackageController {
  constructor(private readonly packages: PackageService) {}

  /** Add a package; it is shown on the public profile at once (owner only) */
  @Post('schools/:schoolId/packages')
  @HttpCode(201)
  async create(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const body = readBody(req, PACKAGE_BODY);
    return packageJson(await this.packages.create(currentUser(), schoolId, details(body)));
  }

  /** Edit a package; students already enrolled keep their price (owner only) */
  @Put('schools/:schoolId/packages/:packageId')
  async edit(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const packageId = pathUuid(req, 'packageId');
    const body = readBody(req, PACKAGE_BODY);
    return packageJson(await this.packages.update(currentUser(), schoolId, packageId, details(body)));
  }

  /** Show or hide a package on the public profile (owner only) */
  @Patch('schools/:schoolId/packages/:packageId')
  async update(@Req() req: Request) {
    const schoolId = pathUuid(req, 'schoolId');
    const packageId = pathUuid(req, 'packageId');
    const body = readBody(req, { visible: F.booleanObj() });
    validate(body, { visible: [V.notNull()] });
    return packageJson(await this.packages.setVisible(currentUser(), schoolId, packageId, body.visible!));
  }
}
