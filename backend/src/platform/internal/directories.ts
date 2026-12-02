import { Injectable } from '@nestjs/common';
import type { LocalDate } from '@js-joda/core';
import { Db } from '../../shared/persistence/db.js';
import { decimalFromDb } from '../../shared/persistence/types.js';
import type { VehicleClass } from '../../shared/domain/domain.js';
import { Leads, LicenceRules, PlanDirectory, type LeadView, type PlanView } from '../api.js';
import { Plan, SalesLead, PlanSchema, SalesLeadSchema } from './entities.js';

@Injectable()
export class JpaPlanDirectory extends PlanDirectory {
  constructor(private readonly db: Db) {
    super();
  }

  async codesById(): Promise<Map<string, string>> {
    return this.db.tx(async () => new Map((await this.db.repo(PlanSchema).findMany()).map((p) => [p.id, p.code])), { readOnly: true });
  }

  async byId(planId: string | null): Promise<PlanView | null> {
    if (planId == null) return null;
    return this.db.tx(async () => (await this.db.repo(PlanSchema).findUnique(planId))?.toView() ?? null, { readOnly: true });
  }

  async all(): Promise<PlanView[]> {
    return this.db.tx(async () => (await this.db.repo(PlanSchema).findMany()).sort((a, b) => a.price.comparedTo(b.price)).map((p) => p.toView()), { readOnly: true });
  }
}

@Injectable()
export class JpaLeads extends Leads {
  constructor(private readonly db: Db) {
    super();
  }

  async all(): Promise<LeadView[]> {
    return this.db.tx(async () => (await this.db.repo(SalesLeadSchema).findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] })).map((l) => l.toView()), { readOnly: true });
  }
}

@Injectable()
export class JdbcLicenceRules extends LicenceRules {
  constructor(private readonly db: Db) {
    super();
  }

  async intValue(key: string, schoolId: string | null, cls: VehicleClass | null, on: LocalDate): Promise<number> {
    // Specificity: school+class (3) > school (2) > class (1) > default (0).
    const rows = await this.db.query<{ rule_value: string }>(
      `SELECT rule_value FROM licence_rule
       WHERE rule_key = ? AND effective_from <= ?::date
         AND (school_id IS NULL OR school_id = ?::uuid) AND (cls IS NULL OR cls = ?)
       ORDER BY (school_id IS NOT NULL)::int * 2 + (cls IS NOT NULL)::int DESC, effective_from DESC
       LIMIT 1`,
      [key, on, schoolId, cls],
    );
    if (rows.length === 0) throw new Error(`No licence rule '${key}' in effect on ${on.toString()}`);
    const v = decimalFromDb(rows[0].rule_value)!;
    if (!v.isInteger()) throw new Error('Rounding necessary'); // BigDecimal#intValueExact
    return v.toNumber();
  }

  async defaults(on: LocalDate): Promise<Map<string, number>> {
    const rows = await this.db.query<{ rule_key: string; rule_value: string }>(
      `SELECT rule_key, rule_value FROM licence_rule r
       WHERE school_id IS NULL AND cls IS NULL AND effective_from = (
           SELECT MAX(effective_from) FROM licence_rule x
           WHERE x.rule_key = r.rule_key AND x.school_id IS NULL AND x.cls IS NULL AND x.effective_from <= ?::date)
       ORDER BY rule_key COLLATE "C"`,
      [on],
    );
    const out = new Map<string, number>();
    // stripTrailingZeros().intValue(): truncates toward zero
    for (const r of rows) out.set(r.rule_key, Math.trunc(decimalFromDb(r.rule_value)!.toNumber()));
    return out;
  }
}
