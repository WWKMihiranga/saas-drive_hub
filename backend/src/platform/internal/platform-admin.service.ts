/** Admin "Subscription plans" and "Licence rule library" pages. */
import { Injectable } from '@nestjs/common';
import type { LocalDate } from '@js-joda/core';
import type { Decimal } from 'decimal.js';
import { Db } from '../../shared/persistence/db.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { AppClock, BusinessZone } from '../../shared/time/time.js';
import { InvalidParameterException, NotFoundException } from '../../shared/error/errors.js';
import { decimalFromDb } from '../../shared/persistence/types.js';
import { uuid4 } from '../../shared/persistence/uuid.js';
import { isBlank, Money, strip } from '../../shared/domain/domain.js';
import { LicenceRules, type LeadView } from '../api.js';
import { Plan, SalesLead, PlanSchema, SalesLeadSchema } from './entities.js';

/** The Plans page's fields; 0 means unlimited, as the page says. */
export interface PlanForm {
  code: string | null;
  name: string | null;
  price: number | null;
  students: number;
  sms: number;
  branches: number;
}

/** A request body plan (price still exact). */
export interface PlanFormInput {
  code: string | null;
  name: string | null;
  price: Decimal | null;
  students: number;
  sms: number;
  branches: number;
}

export interface SchoolRule {
  key: string;
  platformDefault: number;
  override: number | null;
}

/** Allowed range per rule, so a typo can't make every learner's permit expire tomorrow. */
export const RULE_RANGES = new Map<string, [number, number]>([
  [LicenceRules.MEDICAL_VALID_MONTHS, [1, 60]],
  [LicenceRules.PERMIT_VALID_MONTHS, [1, 60]],
  [LicenceRules.MIN_WAIT_AFTER_PERMIT_MONTHS, [0, 24]],
  [LicenceRules.MIN_AGE_TRIAL, [16, 25]],
  [LicenceRules.MIN_AGE_WRITTEN, [15, 25]],
  [LicenceRules.WRITTEN_RETAKE_FEE, [0, 100_000]],
  [LicenceRules.MAX_WRITTEN_ATTEMPTS, [1, 10]],
  [LicenceRules.NOVICE_MONTHLY_CAP, [1, 1_000]],
  [LicenceRules.MIN_AGE_HEAVY, [18, 30]],
  [LicenceRules.HEAVY_PRIOR_LICENCE_YEARS, [0, 10]],
  [LicenceRules.WRITTEN_RETAKE_WAIT_DAYS, [0, 180]],
  [LicenceRules.TRIAL_RETAKE_WAIT_DAYS, [0, 180]],
  [LicenceRules.MAX_TRIAL_ATTEMPTS, [1, 10]],
  [LicenceRules.TRIAL_RETAKE_FEE, [0, 100_000]],
]);

export const LEAD_STATUSES = new Set(['new', 'contacted', 'converted', 'closed']);

@Injectable()
export class PlatformAdminService {
  constructor(
    private readonly db: Db,
    private readonly rules: LicenceRules,
    private readonly audit: AuditTrail,
    private readonly zone: BusinessZone,
    private readonly clock: AppClock,
  ) {}

  async plans(): Promise<PlanForm[]> {
    return this.db.tx(
      async () =>
        (await this.db.repo(PlanSchema).findMany())
          .sort((a, b) => a.price.comparedTo(b.price))
          .map(form),
      { readOnly: true },
    );
  }

  async savePlans(forms: PlanFormInput[]): Promise<PlanForm[]> {
    return this.db.tx(async () => {
      const byCode = new Map<string, Plan>();
      for (const p of await this.db.repo(PlanSchema).findMany()) byCode.set(p.code, p);
      for (const f of forms) {
        const p = f.code == null ? undefined : byCode.get(f.code);
        if (p === undefined) throw new NotFoundException('plan', f.code);
        if (f.name == null || isBlank(f.name) || strip(f.name).length > 60) {
          throw new InvalidParameterException('name', 'Give each plan a name (up to 60 characters).');
        }
        check('price', f.price == null ? -1 : f.price.toNumber(), 0, 10_000_000);
        check('students', f.students, 0, 1_000_000);
        check('sms', f.sms, 0, 1_000_000);
        check('branches', f.branches, 0, 1_000);
        const before = form(p);
        p.update(strip(f.name), f.price!, unlimited(f.students), f.sms, unlimited(f.branches));
        const after = form(p);
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          await this.audit.record('plan.update', 'plan', f.code, null, { before, after });
        }
      }
      await this.db.flush();
      return this.plans();
    });
  }

  async licenceRules(): Promise<Map<string, number>> {
    return this.db.tx(async () => this.rules.defaults(this.today()), { readOnly: true });
  }

  /**
   * New platform defaults take effect today. History is kept: each change is a new row with
   * `effective_from = today` (a second change on the same day replaces that day's row).
   */
  async saveLicenceRules(values: Map<string, number | null>): Promise<Map<string, number>> {
    return this.db.tx(async () => {
      const today = this.today();
      const current = await this.rules.defaults(today);
      const now = this.clock.instant();
      for (const [key, v] of values) {
        const range = RULE_RANGES.get(key);
        if (range === undefined) throw new InvalidParameterException(key, 'Unknown licence rule.');
        if (v == null || v < range[0] || v > range[1]) throw new InvalidParameterException(key, `Must be between ${range[0]} and ${range[1]}.`);
        const old = current.get(key);
        if (old !== undefined && old === v) continue;
        const updated = await this.db.update(
          `UPDATE licence_rule SET rule_value = ?, updated_at = ?, version = version + 1
           WHERE rule_key = ? AND school_id IS NULL AND cls IS NULL AND effective_from = ?::date`,
          [v, now, key, today],
        );
        if (updated === 0) {
          await this.db.update(
            `INSERT INTO licence_rule (id, rule_key, rule_value, cls, school_id, effective_from, created_at, updated_at)
             VALUES (?, ?, ?, NULL, NULL, ?::date, ?, ?)`,
            [uuid4(), key, v, today, now, now],
          );
        }
        await this.audit.record('licence-rule.update', 'licence_rule', key, null, { from: old === undefined ? 'none' : old, to: v, effectiveFrom: today.toString() });
      }
      return this.rules.defaults(today);
    });
  }

  /** Each rule's platform default and this school's own value (null = follows the default). */
  async schoolRules(schoolId: string): Promise<SchoolRule[]> {
    return this.db.tx(
      async () => {
        const today = this.today();
        const defaults = await this.rules.defaults(today);
        const own = new Map<string, number>();
        const rows = await this.db.query<{ rule_key: string; rule_value: string }>(
          `SELECT rule_key, rule_value FROM licence_rule r
           WHERE school_id = ?::uuid AND cls IS NULL AND effective_from = (
               SELECT MAX(effective_from) FROM licence_rule x
               WHERE x.rule_key = r.rule_key AND x.school_id = r.school_id AND x.cls IS NULL AND x.effective_from <= ?::date)`,
          [schoolId, today],
        );
        for (const r of rows) own.set(r.rule_key, Math.trunc(decimalFromDb(r.rule_value)!.toNumber()));
        return [...defaults.entries()].map(([key, platformDefault]) => ({ key, platformDefault, override: own.get(key) ?? null }));
      },
      { readOnly: true },
    );
  }

  /**
   * Sets (value) or removes (null) the school's own value for each rule, effective today. Used for a
   * school the DMT has allowed a different monthly intake, for example.
   */
  async saveSchoolRules(schoolId: string, values: Map<string, number | null>): Promise<SchoolRule[]> {
    return this.db.tx(async () => {
      const today = this.today();
      const now = this.clock.instant();
      for (const [key, v] of values) {
        const range = RULE_RANGES.get(key);
        if (range === undefined) throw new InvalidParameterException(key, 'Unknown licence rule.');
        if (v == null) {
          const removed = await this.db.update('DELETE FROM licence_rule WHERE rule_key = ? AND school_id = ?::uuid AND cls IS NULL', [key, schoolId]);
          if (removed > 0) await this.audit.record('licence-rule.school', 'licence_rule', key, schoolId, { to: 'default' });
          continue;
        }
        if (v < range[0] || v > range[1]) throw new InvalidParameterException(key, `Must be between ${range[0]} and ${range[1]}.`);
        const updated = await this.db.update(
          `UPDATE licence_rule SET rule_value = ?, updated_at = ?, version = version + 1
           WHERE rule_key = ? AND school_id = ?::uuid AND cls IS NULL AND effective_from = ?::date`,
          [v, now, key, schoolId, today],
        );
        if (updated === 0) {
          await this.db.update(
            `INSERT INTO licence_rule (id, rule_key, rule_value, cls, school_id, effective_from, created_at, updated_at)
             VALUES (?, ?, ?, NULL, ?::uuid, ?::date, ?, ?)`,
            [uuid4(), key, v, schoolId, today, now, now],
          );
        }
        await this.audit.record('licence-rule.school', 'licence_rule', key, schoolId, { to: v, effectiveFrom: today.toString() });
      }
      return this.schoolRules(schoolId);
    });
  }

  async followUpLead(leadId: string, status: string | null, note: string | null): Promise<LeadView> {
    return this.db.tx(async () => {
      if (!LEAD_STATUSES.has(String(status))) throw new InvalidParameterException('status', 'Choose new, contacted, converted or closed.');
      const n = note == null || isBlank(note) ? null : strip(note);
      if (n != null && n.length > 500) throw new InvalidParameterException('note', 'Keep the note under 500 characters.');
      const lead = await this.db.repo(SalesLeadSchema).findUnique(leadId);
      if (!lead) throw new NotFoundException('lead', leadId);
      lead.followUp(status!, n);
      await this.audit.record('lead.follow-up', 'lead', leadId, null, { status });
      return lead.toView();
    });
  }

  private today(): LocalDate {
    return this.zone.dateOf(this.clock.instant());
  }
}

function form(p: Plan): PlanForm {
  const v = p.toView();
  return { code: v.code, name: v.name, price: Money.forJson(v.price), students: v.maxStudents ?? 0, sms: v.smsPerMonth, branches: v.maxBranches ?? 0 };
}

function unlimited(n: number): number | null {
  return n === 0 ? null : n;
}

function check(field: string, v: number, min: number, max: number) {
  if (v < min || v > max) throw new InvalidParameterException(field, `Must be between ${min} and ${max}.`);
}
