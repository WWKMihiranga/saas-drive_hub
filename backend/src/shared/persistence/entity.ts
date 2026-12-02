/**
 * Entities over the Prisma client. Each entity class keeps its behaviour (the domain methods the
 * services call); {@link defineEntity} says which Prisma model it is stored in and how each property
 * converts: Prisma reads timestamps, dates and times as JS Dates, numerics as its own Decimal and
 * BIGINT as bigint, while the entities hold js-joda values, decimal.js and numbers, as the Java
 * entities held Instant / LocalDate / LocalTime / BigDecimal / long.
 *
 * Rows are loaded through {@link Repository} (typed Prisma `findMany` / `findFirst` / `count`
 * arguments). Within a transaction every loaded or persisted entity is tracked by the unit of work
 * in {@link Db}: changes are written when the transaction commits, before raw SQL runs, or on
 * `db.flush()`, the same moments Hibernate (and MikroORM before) wrote them.
 */
import { Instant, LocalDate, LocalTime } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { auditClock } from '../time/time.js';

/** A Prisma model delegate name (`prisma.enrolment`, `prisma.schoolSettings`...). */
export type ModelName = {
  [K in keyof PrismaClient]: PrismaClient[K] extends { findMany: (...a: never[]) => unknown } ? K : never;
}[keyof PrismaClient] &
  string;

export type Kind = 'plain' | 'instant' | 'date' | 'time' | 'decimal' | 'version' | 'bytes';

export interface Property {
  kind: Kind;
  /** Prisma field name when it differs from the property name. */
  field?: string;
  primary?: boolean;
  /** Version column: checked and incremented by every update (409 stale-version on a lost update). */
  version?: boolean;
  /** Set to the audit clock's time by every update (Spring Data's @LastModifiedDate). */
  onUpdate?: boolean;
}

export const Col = {
  plain: { kind: 'plain' } as Property,
  instant: { kind: 'instant' } as Property,
  date: { kind: 'date' } as Property,
  time: { kind: 'time' } as Property,
  decimal: { kind: 'decimal' } as Property,
  bytes: { kind: 'bytes' } as Property,
  version: { kind: 'version', version: true } as Property,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Class<E> = abstract new (...args: any[]) => E;

export interface EntityDef<E extends object = object, M extends ModelName = ModelName> {
  cls: Class<E>;
  model: M;
  props: [string, Property][];
  key: string;
  keyField: string;
  version?: [string, Property];
  onUpdate?: [string, Property];
  toEntity(row: Record<string, unknown>): E;
  toData(e: E): Record<string, unknown>;
}

const registry = new Map<Function, EntityDef>();

export function defineEntity<E extends object, M extends ModelName>(cls: Class<E>, model: M, properties: Record<string, Property>): EntityDef<E, M> {
  const props = Object.entries(properties);
  const key = props.find(([, p]) => p.primary);
  if (!key) throw new Error(`${cls.name}: no primary key property`);
  const field = (name: string, p: Property) => p.field ?? name;
  const def: EntityDef<E, M> = {
    cls,
    model,
    props,
    key: key[0],
    keyField: field(...key),
    version: props.find(([, p]) => p.version),
    onUpdate: props.find(([, p]) => p.onUpdate),
    toEntity(row) {
      // Like Hibernate: loaded entities are not constructed (no new id, no field initialisers).
      const e = Object.create(cls.prototype) as Record<string, unknown>;
      for (const [name, p] of props) e[name] = fromDb(row[field(name, p)], p.kind);
      return e as E;
    },
    toData(e) {
      const out: Record<string, unknown> = {};
      for (const [name, p] of props) out[field(name, p)] = toDb((e as Record<string, unknown>)[name], p.kind);
      return out;
    },
  };
  registry.set(cls, def as unknown as EntityDef);
  return def;
}

export function definitionOf(entity: object): EntityDef {
  for (let c = entity.constructor; c && c !== Object; c = Object.getPrototypeOf(c)) {
    const d = registry.get(c);
    if (d) return d;
  }
  throw new Error(`${entity.constructor.name} is not an entity (no defineEntity)`);
}

/* ------------------------------- conversions ------------------------------- */

export function toDb(v: unknown, kind: Kind): unknown {
  if (v === undefined || v === null) return null;
  switch (kind) {
    case 'instant':
      return new Date((v as Instant).toEpochMilli());
    case 'date':
      return new Date(`${(v as LocalDate).toString()}T00:00:00Z`);
    case 'time':
      return new Date(`1970-01-01T${(v as LocalTime).toString()}Z`);
    case 'decimal':
      return (v as Decimal).toFixed();
    case 'version':
      return BigInt(v as number);
    default:
      return v;
  }
}

export function fromDb(v: unknown, kind: Kind): unknown {
  if (v === undefined || v === null) return null;
  switch (kind) {
    case 'instant':
      return Instant.ofEpochMilli((v as Date).getTime());
    case 'date': {
      const d = v as Date;
      return LocalDate.of(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    case 'time': {
      const d = v as Date;
      return LocalTime.of(d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds() * 1_000_000);
    }
    case 'decimal':
      return new Decimal(String(v));
    case 'version':
      return Number(v);
    case 'bytes':
      return Buffer.from(v as Uint8Array);
    default:
      return v;
  }
}

/** A Prisma value as comparable text: equal numbers with a different scale (38500 vs 38500.00) are equal. */
export function comparable(v: unknown): string {
  if (v === null || v === undefined) return '\u0000';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Uint8Array) return Buffer.from(v).toString('hex');
  if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v)) return new Decimal(v).toString();
  if (typeof v === 'object') return JSON.stringify(v);
  return `${typeof v}:${String(v)}`;
}

/** Values for Prisma `where` clauses: js-joda and decimal.js values in Prisma's types. */
export const dbValue = {
  instant: (v: Instant) => toDb(v, 'instant') as Date,
  date: (v: LocalDate) => toDb(v, 'date') as Date,
  decimal: (v: Decimal) => toDb(v, 'decimal') as string,
};

/* --------------------------------- tracking -------------------------------- */

interface Entry {
  def: EntityDef;
  /** Comparable values as last written / loaded; null for a new entity. */
  snapshot: Map<string, string> | null;
  removed: boolean;
}

export class StaleVersionError extends Error {
  constructor(readonly entity: string, readonly id: unknown) {
    super(`${entity} ${String(id)} was changed by someone else`);
    this.name = 'StaleVersionError';
  }
}

type Delegates = Record<string, {
  create(a: unknown): Promise<unknown>;
  update(a: unknown): Promise<unknown>;
  updateMany(a: unknown): Promise<{ count: number }>;
  delete(a: unknown): Promise<unknown>;
  findUnique(a: unknown): Promise<Record<string, unknown> | null>;
  findFirst(a: unknown): Promise<Record<string, unknown> | null>;
  findMany(a: unknown): Promise<Record<string, unknown>[]>;
  count(a: unknown): Promise<number>;
}>;

/** The entities one transaction has loaded or persisted (identity map + change tracking). */
export class UnitOfWork {
  private readonly entries = new Map<object, Entry>();
  private readonly identity = new Map<string, object>();
  private readonly order: object[] = [];

  /** A row read from the database: the tracked instance for that id, or a new one. */
  loaded<E extends object>(def: EntityDef<E>, row: Record<string, unknown>): E {
    const id = `${def.model}:${String(row[def.keyField])}`;
    const known = this.identity.get(id);
    if (known) return known as E;
    const e = def.toEntity(row);
    this.identity.set(id, e);
    this.entries.set(e, { def: def as unknown as EntityDef, snapshot: snapshotOf(def as unknown as EntityDef, e), removed: false });
    this.order.push(e);
    return e;
  }

  persist<E extends object>(e: E): E {
    const entry = this.entries.get(e);
    if (entry) {
      entry.removed = false;
      return e;
    }
    const def = definitionOf(e);
    this.entries.set(e, { def, snapshot: null, removed: false });
    this.identity.set(`${def.model}:${String((e as Record<string, unknown>)[def.key])}`, e);
    this.order.push(e);
    return e;
  }

  remove(e: object) {
    const entry = this.entries.get(e);
    if (!entry) {
      this.persist(e);
      this.entries.get(e)!.snapshot = snapshotOf(definitionOf(e), e);
      this.entries.get(e)!.removed = true;
      return;
    }
    entry.removed = true;
  }

  tracked(): object[] {
    return this.order.filter((e) => !this.entries.get(e)?.removed);
  }

  clear() {
    this.entries.clear();
    this.identity.clear();
    this.order.length = 0;
  }

  /** Writes inserts, then updates, then deletes (Hibernate's ActionQueue order). */
  async flush(client: unknown) {
    const delegates = client as Delegates;
    const all = [...this.order];
    for (const e of all) {
      const entry = this.entries.get(e)!;
      if (entry.snapshot !== null || entry.removed) continue;
      await delegates[entry.def.model].create({ data: entry.def.toData(e) });
      entry.snapshot = snapshotOf(entry.def, e);
    }
    for (const e of all) {
      const entry = this.entries.get(e)!;
      if (entry.snapshot === null || entry.removed) continue;
      await this.update(delegates, e, entry);
    }
    for (const e of [...all].reverse()) {
      const entry = this.entries.get(e)!;
      if (!entry.removed) continue;
      if (entry.snapshot !== null) {
        const where = { [entry.def.keyField]: (e as Record<string, unknown>)[entry.def.key] };
        await delegates[entry.def.model].delete({ where });
      }
      this.entries.delete(e);
      this.identity.delete(`${entry.def.model}:${String((e as Record<string, unknown>)[entry.def.key])}`);
      this.order.splice(this.order.indexOf(e), 1);
    }
  }

  private async update(delegates: Delegates, e: object, entry: Entry) {
    const { def } = entry;
    const data = def.toData(e as never);
    const changed: Record<string, unknown> = {};
    for (const [name, p] of def.props) {
      const f = p.field ?? name;
      if (p.version) continue;
      if (comparable(data[f]) !== entry.snapshot!.get(f)) changed[f] = data[f];
    }
    if (Object.keys(changed).length === 0) return;
    const rec = e as Record<string, unknown>;
    if (def.onUpdate) {
      const [name, p] = def.onUpdate;
      rec[name] = auditClock.current.instant();
      changed[p.field ?? name] = toDb(rec[name], p.kind);
    }
    const id = rec[def.key];
    if (def.version) {
      const [name, p] = def.version;
      const current = rec[name] as number;
      const r = await delegates[def.model].updateMany({ where: { [def.keyField]: id, [p.field ?? name]: BigInt(current) }, data: { ...changed, [p.field ?? name]: BigInt(current + 1) } });
      if (r.count === 0) throw new StaleVersionError(def.cls.name, id);
      rec[name] = current + 1;
    } else {
      await delegates[def.model].update({ where: { [def.keyField]: id }, data: changed });
    }
    entry.snapshot = snapshotOf(def, e);
  }
}

function snapshotOf(def: EntityDef, e: object): Map<string, string> {
  const data = def.toData(e as never);
  return new Map(Object.entries(data).map(([k, v]) => [k, comparable(v)]));
}

/* -------------------------------- repository ------------------------------- */

type Delegate<M extends ModelName> = PrismaClient[M];
export type FindManyArgs<M extends ModelName> = Prisma.Args<Delegate<M>, 'findMany'>;
export type FindFirstArgs<M extends ModelName> = Prisma.Args<Delegate<M>, 'findFirst'>;
export type CountArgs<M extends ModelName> = Prisma.Args<Delegate<M>, 'count'>;
export type WhereOf<M extends ModelName> = NonNullable<FindManyArgs<M>['where']>;

/**
 * Typed Prisma reads for one entity, inside the current transaction. Results are entity instances,
 * tracked by the transaction's unit of work (loading the same id twice gives the same instance).
 */
export class Repository<E extends object, M extends ModelName> {
  constructor(
    private readonly def: EntityDef<E, M>,
    private readonly client: () => unknown,
    private readonly uow: () => UnitOfWork,
    private readonly beforeRead: () => Promise<void>,
  ) {}

  private delegate() {
    return (this.client() as Delegates)[this.def.model];
  }

  /** By primary key (the tracked instance if this transaction already has it). */
  async findUnique(id: string): Promise<E | null> {
    await this.beforeRead();
    const row = await this.delegate().findUnique({ where: { [this.def.keyField]: id } });
    return row ? this.uow().loaded(this.def, row) : null;
  }

  async findFirst(args: FindFirstArgs<M> = {} as FindFirstArgs<M>): Promise<E | null> {
    await this.beforeRead();
    const row = await this.delegate().findFirst(args);
    return row ? this.uow().loaded(this.def, row) : null;
  }

  async findMany(args: FindManyArgs<M> = {} as FindManyArgs<M>): Promise<E[]> {
    await this.beforeRead();
    const rows = await this.delegate().findMany(args);
    return rows.map((r) => this.uow().loaded(this.def, r));
  }

  async count(args: CountArgs<M> = {} as CountArgs<M>): Promise<number> {
    await this.beforeRead();
    return this.delegate().count(args);
  }
}
