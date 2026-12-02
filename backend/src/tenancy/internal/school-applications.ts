/** SchoolDirectory#apply: validation and creation of a new school's records. */
import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { Db } from '../../shared/persistence/db.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { AppClock } from '../../shared/time/time.js';
import { Events } from '../../shared/events.js';
import { ConflictException, InvalidParameterException } from '../../shared/error/errors.js';
import { floorMod, JS, javaHashCode, PhoneNumbers, squash, strip } from '../../shared/domain/domain.js';
import { SchoolAccessChanged } from '../../shared/security/school-access-changed.js';
import type { SchoolApplication } from '../api.js';
import { Branch, School, StaffMember } from './entities.js';
import { SchoolRepository } from './school-repository.js';

@Injectable()
export class SchoolApplications {
  constructor(
    private readonly db: Db,
    private readonly schools: SchoolRepository,
    private readonly events: Events,
    private readonly audit: AuditTrail,
    private readonly clock: AppClock,
  ) {}

  async apply(a: SchoolApplication): Promise<string> {
    return this.db.tx(async () => {
      const name = text(a.name, 160, 'name', "Enter the school's name as registered with the DMT.");
      const town = text(a.town, 80, 'town', 'Enter the town.');
      const district = text(a.district, 80, 'district', 'Enter the district.');
      const dmt = text(a.dmtReg, 40, 'dmtReg', 'Enter the DMT registration number, for example DMT/WP/DS/0412.').toUpperCase();
      if (await this.schools.existsByDmtReg(dmt)) throw new ConflictException('dmt-in-use', `A school with DMT registration ${dmt} is already on DriveHub.`);
      const mobile = PhoneNumbers.normalizeMobile(a.phone ?? '');
      const phone = mobile !== null ? PhoneNumbers.display(mobile) : landline(a.phone);
      if (phone === null) throw new InvalidParameterException('phone', "Enter the school's phone number.");
      const languages = a.languages == null ? [] : [...new Set(a.languages)];
      if (languages.length === 0 || !languages.every((l) => ['si', 'ta', 'en'].includes(l))) {
        throw new InvalidParameterException('languages', 'Choose at least one teaching language.');
      }
      const owner = text(a.ownerName, 120, 'ownerName', 'Enter your name.');
      const now = this.clock.instant();
      const school = this.schools.persist(School.application(await this.slug(name), name, town, district, dmt, phone, monogram(name), floorMod(javaHashCode(name), 360), a.planId, languages, now));
      await this.db.flush();
      const id = school.id;
      await this.db.update('INSERT INTO school_settings (school_id, created_at, updated_at) VALUES (?::uuid, ?, ?)', [id, now, now]);
      if (a.lat == null || a.lon == null || a.lat.toNumber() < 5.7 || a.lat.toNumber() > 10.0 || a.lon.toNumber() < 79.4 || a.lon.toNumber() > 82.0) {
        throw new InvalidParameterException('location', 'Paste the map location from Google Maps, for example 6.8720, 79.8890.');
      }
      this.db.persist(
        Branch.create(id, {
          name: town + ' (main)',
          address: text(a.branchAddress, 200, 'branchAddress', 'Enter the address.'),
          town,
          hours: a.hours == null ? '' : strip(a.hours),
          lat: a.lat.toDecimalPlaces(6, Decimal.ROUND_HALF_UP),
          lon: a.lon.toDecimalPlaces(6, Decimal.ROUND_HALF_UP),
        }),
      );
      this.db.persist(StaffMember.create(id, owner, a.ownerPhoneE164, 'owner'));
      await this.events.publish(SchoolAccessChanged.grant(id, 'SCHOOL_OWNER', a.ownerPhoneE164, owner, null));
      await this.audit.record('school.apply', 'school', id, id, { name, dmtReg: dmt });
      return id;
    });
  }

  /** "Lanka Drive Academy" -> "lanka-drive-academy", "-2" etc. when taken. */
  private async slug(name: string): Promise<string> {
    let base = name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    if (base === '') base = 'school';
    base = base.length > 70 ? base.substring(0, 70) : base;
    let slug = base;
    for (let n = 2; await this.schools.existsBySlug(slug); n++) slug = base + '-' + n;
    return slug;
  }
}

/** First letters of up to three words: "Lanka Drive Academy" -> "LDA". */
export function monogram(name: string): string {
  let m = '';
  for (const w of name.split(new RegExp(`${JS}+`))) {
    if (w.length > 0 && /^[\p{L}\p{Nd}]$/u.test(w.charAt(0)) && m.length < 3) {
      const ch = w.charAt(0);
      const up = ch.toUpperCase();
      m += up.length === 1 ? up : ch; // Character.toUpperCase(char) never expands
    }
  }
  return m === '' ? 'DS' : m;
}

/** Landlines are kept as typed digits (e.g. 0112814412). */
export function landline(input: string | null | undefined): string | null {
  const digits = (input ?? '').replace(/[ \t\n\x0B\f\r()-]/g, '');
  return /^0\d{9}$/.test(digits) ? digits : null;
}

/** strip + collapse white space; empty or longer than `max` is a 400 for `field`. */
export function text(value: string | null | undefined, max: number, field: string, message: string): string {
  const v = value == null ? '' : squash(value);
  if (v.length === 0 || v.length > max) throw new InvalidParameterException(field, message);
  return v;
}
