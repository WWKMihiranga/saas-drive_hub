/**
 * Database access with Spring's transaction semantics, on Prisma.
 *
 * - {@link Db.tx} is `@Transactional` with REQUIRED propagation: inside a transaction it joins it,
 *   otherwise it starts a Prisma interactive transaction with a fresh unit of work (open-in-view
 *   was off, so every outermost transaction had its own persistence context).
 * - `readOnly` runs a READ ONLY transaction and discards entity changes instead of writing them
 *   (Hibernate's MANUAL flush mode with Connector/J's setReadOnly(true)).
 * - `noRollbackFor` commits (writing pending changes first) and then rethrows the listed errors.
 * - Reads through {@link Db.repo} and raw SQL ({@link Db.query} / {@link Db.update}, the
 *   JdbcTemplate of the Java code: same SQL, same transaction) first write pending entity changes,
 *   so they see them (Hibernate's AUTO flush).
 *
 * Element collections (school languages, instructor classes, lesson focus...) are not Prisma
 * relations of the entity: entities that own them implement {@link CollectionOwner}, and every
 * flush writes their changed collections (delete + insert, as Hibernate did for @ElementCollection
 * with an order column).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { Instant, LocalDate, LocalTime } from '@js-joda/core';
import { Decimal } from 'decimal.js';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { definitionOf, Repository, UnitOfWork, type EntityDef, type ModelName } from './entity.js';

export interface CollectionWrite {
  table: string;
  ownerColumn: string;
  ownerId: string;
  columns: string[];
  rows: unknown[][];
}

/** An entity with element collections that changed since the last flush. */
export interface CollectionOwner {
  takeCollectionWrites(): CollectionWrite[];
}

/** The transaction client Prisma passes to an interactive transaction. */
type TxClient = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;

interface TxState {
  client: TxClient;
  uow: UnitOfWork;
  readOnly: boolean;
  afterCommit: (() => void)[];
}

export interface TxOptions {
  readOnly?: boolean;
  noRollbackFor?: (abstract new (...args: never[]) => Error)[];
}

/** No statement timeout of our own (the Java pool had none): lock_timeout (50 s) bounds waits. */
const TX_TIMEOUT_MS = 120_000;
/** How long to wait for a free pooled connection (HikariCP's connectionTimeout). */
const TX_MAX_WAIT_MS = 30_000;

const storage = new AsyncLocalStorage<TxState>();

export class Db {
  private readonly repos = new Map<EntityDef, Repository<object, ModelName>>();

  constructor(readonly prisma: PrismaClient) {}

  /** @Transactional (REQUIRED). */
  async tx<T>(fn: () => Promise<T>, opts: TxOptions = {}): Promise<T> {
    if (storage.getStore()) return fn();
    let deferred: unknown = undefined;
    let state: TxState | undefined;
    const result = await this.prisma.$transaction(
      async (client) => {
        state = { client, uow: new UnitOfWork(), readOnly: !!opts.readOnly, afterCommit: [] };
        const s = state;
        if (s.readOnly) await client.$executeRawUnsafe('SET TRANSACTION READ ONLY');
        return storage.run(s, async () => {
          try {
            const r = await fn();
            await this.finish(s);
            return r;
          } catch (e) {
            if (opts.noRollbackFor?.some((c) => e instanceof c)) {
              deferred = e;
              await this.finish(s);
              return undefined as T;
            }
            throw e;
          }
        });
      },
      { maxWait: TX_MAX_WAIT_MS, timeout: TX_TIMEOUT_MS },
    );
    // TransactionSynchronization#afterCommit
    for (const cb of state?.afterCommit ?? []) {
      try {
        cb();
      } catch {
        /* like Spring, an after-commit callback can't undo the commit */
      }
    }
    if (deferred !== undefined) throw deferred;
    return result;
  }

  private async finish(s: TxState) {
    if (s.readOnly) s.uow.clear();
    else await this.flushState(s);
  }

  private state(): TxState {
    const s = storage.getStore();
    if (!s) throw new Error('No transaction: wrap the call in db.tx(...)');
    return s;
  }

  /** The current transaction's Prisma client (for queries the repositories don't cover). */
  get client(): TxClient {
    return this.state().client;
  }

  inTransaction(): boolean {
    return storage.getStore() !== undefined;
  }

  /** Runs `cb` once the current transaction commits (immediately when there is none). */
  afterCommit(cb: () => void) {
    const s = storage.getStore();
    if (s) s.afterCommit.push(cb);
    else cb();
  }

  /** Typed reads of one entity in the current transaction. */
  repo<E extends object, M extends ModelName>(def: EntityDef<E, M>): Repository<E, M> {
    let r = this.repos.get(def as unknown as EntityDef);
    if (!r) {
      r = new Repository(
        def as unknown as EntityDef<object, ModelName>,
        () => this.state().client,
        () => this.state().uow,
        () => this.autoFlush(),
      );
      this.repos.set(def as unknown as EntityDef, r);
    }
    return r as unknown as Repository<E, M>;
  }

  /** Kept for the repositories' hydrate helpers: loaded entities are already tracked. */
  track<T extends object>(entity: T): T {
    return entity;
  }

  /** Schedules the insert of a new entity (written on the next flush). */
  persist<T extends object>(entity: T): T {
    definitionOf(entity);
    return this.state().uow.persist(entity);
  }

  /** Schedules the delete of an entity. */
  remove(entity: object) {
    this.state().uow.remove(entity);
  }

  /** Writes pending inserts, updates, deletes and element collections now. */
  async flush() {
    await this.flushState(this.state());
  }

  private async autoFlush() {
    const s = this.state();
    if (!s.readOnly) await this.flushState(s);
  }

  private async flushState(s: TxState) {
    await s.uow.flush(s.client);
    for (const owner of s.uow.tracked()) {
      if (!isCollectionOwner(owner)) continue;
      for (const w of owner.takeCollectionWrites()) {
        await s.client.$executeRawUnsafe(`DELETE FROM ${w.table} WHERE ${w.ownerColumn} = $1::uuid`, w.ownerId);
        const cols = [w.ownerColumn, ...w.columns];
        for (const row of w.rows) {
          await s.client.$executeRawUnsafe(`INSERT INTO ${w.table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`, ...[w.ownerId, ...row].map(param));
        }
      }
    }
  }

  /** JdbcTemplate#query: rows as plain objects (column names as keys). `?` placeholders. */
  async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<R[]> {
    return this.tx(async () => {
      await this.autoFlush();
      const rows = await this.state().client.$queryRawUnsafe<Record<string, unknown>[]>(positional(sql), ...params.map(param));
      return rows.map(plainRow) as R[];
    });
  }

  /** JdbcTemplate#update: the number of rows changed. `?` placeholders. */
  async update(sql: string, params: unknown[] = []): Promise<number> {
    return this.tx(async () => {
      await this.autoFlush();
      return this.state().client.$executeRawUnsafe(positional(sql), ...params.map(param));
    });
  }
}

function isCollectionOwner(e: object): e is CollectionOwner {
  return typeof (e as Partial<CollectionOwner>).takeCollectionWrites === 'function';
}

/** SQL parameter values as PostgreSQL text. */
export function param(v: unknown): unknown {
  if (v === undefined) return null;
  if (v instanceof Instant || v instanceof LocalDate || v instanceof LocalTime) return v.toString();
  if (v instanceof Decimal) return v.toFixed();
  return v;
}

/** JDBC-style `?` placeholders to PostgreSQL's `$1, $2...` (not inside quoted text or identifiers). */
export function positional(sql: string): string {
  let out = '';
  let n = 0;
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (quote) {
      out += c;
      if (c === quote) quote = null;
    } else if (c === "'" || c === '"') {
      quote = c;
      out += c;
    } else if (c === '?') {
      out += `$${++n}`;
    } else {
      out += c;
    }
  }
  return out;
}

/**
 * Raw rows in the shapes the queries were written for (node-postgres's defaults): BIGINT and
 * NUMERIC as text, BYTEA as a Buffer. Timestamps, dates and times stay JS Dates (read with
 * instantFromDb / localDateFromDb / localTimeFromDb).
 */
function plainRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === 'bigint') out[k] = v.toString();
    else if (v instanceof Uint8Array) out[k] = Buffer.from(v);
    else if (Prisma.Decimal.isDecimal(v)) out[k] = String(v);
    else out[k] = v;
  }
  return out;
}
