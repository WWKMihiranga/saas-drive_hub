/**
 * One-off cutover: copies the live MySQL database of the Java backend into PostgreSQL.
 *
 *   node dist/tools/mysql-import.js \
 *     --mysql=mysql://user:pass@host:3306/drivehub \
 *     --postgres=postgres://user:pass@host:5432/drivehub [--verify-only]
 *
 * Run it in the maintenance window with the Java backend stopped (nothing may write to MySQL while
 * it runs). It
 *   1. checks MySQL is at the last Flyway migration the Java code shipped (1.28),
 *   2. creates the PostgreSQL schema (same migrations the API runs at start-up) and refuses to
 *      touch a target that already holds application data,
 *   3. copies every table in one PostgreSQL transaction (foreign keys are deferred, so table order
 *      doesn't matter); the reference data from V2 is replaced by MySQL's own rows, so ids and
 *      later edits (plans, licence rules) are kept,
 *   4. verifies each table: same row count and the same order-independent checksum over every
 *      column, computed from the canonical value on each side.
 *
 * Nothing is re-encoded: UUIDs (BINARY(16), big-endian, as Java's UuidBytes wrote them), bcrypt
 * hashes, SHA-256 token hashes, AES-GCM NICs (iv‖ct‖tag) and JSON documents keep their bytes, so
 * existing sessions, passwords and encrypted data stay valid with the same secrets.
 *
 * `--verify-only` repeats step 4 against an already imported target.
 */
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import mysql from 'mysql2/promise';
import pg from 'pg';
import { migrate } from '../shared/persistence/migrator.js';

const EXPECTED_FLYWAY = '1.28';
const BATCH = 500;
/** MySQL-only bookkeeping and generated columns (PostgreSQL enforces the same rule differently). */
const SKIP_TABLES = new Set(['flyway_schema_history', 'schema_history']);

interface Column {
  name: string;
  pgType: string;
}

interface Table {
  name: string;
  columns: Column[];
}

type Row = Record<string, unknown>;

function arg(name: string): string | undefined {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a?.substring(name.length + 3) ?? process.env[`DRIVEHUB_IMPORT_${name.toUpperCase().replace(/-/g, '_')}`];
}

const log = (m: string) => console.log(`[import] ${m}`);

// ---- value conversion --------------------------------------------------------------------------

/** MySQL value (mysql2 with dateStrings / bigNumberStrings) to what pg should bind for `pgType`. */
function toPg(v: unknown, pgType: string): unknown {
  if (v === null || v === undefined) return null;
  switch (pgType) {
    case 'uuid':
      return uuidText(v as Buffer);
    case 'timestamp with time zone':
      // DATETIME(6) holding UTC (the Java app forced connectionTimeZone=UTC).
      return `${v as string}Z`.replace(' ', 'T');
    case 'boolean':
      return Number(v) !== 0;
    case 'jsonb':
      return typeof v === 'string' ? v : JSON.stringify(v);
    default:
      return v;
  }
}

function uuidText(b: Buffer): string {
  if (!Buffer.isBuffer(b) || b.length !== 16) throw new Error(`not a BINARY(16) uuid: ${String(b)}`);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function sortedJson(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortedJson);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortedJson((v as Row)[k])]));
  return v;
}

function fraction6(ts: string): string {
  // "2026-11-18 08:14:01[.123]" -> "2026-11-18 08:14:01.123000"
  const [base, frac = ''] = ts.split('.');
  return `${base}.${frac.padEnd(6, '0')}`;
}

function decimalText(s: string): string {
  // Same number regardless of how many trailing zeros the column scale adds.
  let [i, f = ''] = String(s).split('.');
  f = f.replace(/0+$/, '');
  if (i === '-0') i = '0';
  return f ? `${i}.${f}` : i;
}

/** Canonical text of a MySQL value, for the checksum. */
function canonMysql(v: unknown, pgType: string): string {
  if (v === null || v === undefined) return '\u0000';
  switch (pgType) {
    case 'uuid':
      return uuidText(v as Buffer);
    case 'timestamp with time zone':
      return fraction6(v as string);
    case 'boolean':
      return Number(v) !== 0 ? 't' : 'f';
    case 'jsonb':
      return JSON.stringify(sortedJson(typeof v === 'string' ? JSON.parse(v) : v));
    case 'bytea':
      return (v as Buffer).toString('hex');
    case 'numeric':
      return decimalText(v as string);
    case 'character':
      return String(v).replace(/ +$/, '');
    default:
      return String(v);
  }
}

/** Canonical text of a PostgreSQL value (read with every type as raw text), for the checksum. */
function canonPg(v: unknown, pgType: string): string {
  if (v === null || v === undefined) return '\u0000';
  const s = String(v);
  switch (pgType) {
    case 'timestamp with time zone':
      return fraction6(s.replace(/\+00(:00)?$/, ''));
    case 'jsonb':
      return JSON.stringify(sortedJson(JSON.parse(s)));
    case 'bytea':
      return s.replace(/^\\x/, '');
    case 'numeric':
      return decimalText(s);
    case 'character':
      return s.replace(/ +$/, '');
    default:
      return s;
  }
}

/** Order-independent digest of a table: row count and the sum of per-row hashes (mod 2^64). */
class TableDigest {
  count = 0;
  private sum = 0n;
  add(values: string[]) {
    const h = createHash('sha256').update(values.join('\u0001')).digest();
    this.sum = (this.sum + h.readBigUInt64BE(0)) & 0xffffffffffffffffn;
    this.count++;
  }
  toString() {
    return `${this.count}:${this.sum.toString(16)}`;
  }
}

// ---- schema ------------------------------------------------------------------------------------

async function pgTables(client: pg.ClientBase): Promise<Table[]> {
  const rows = (
    await client.query(
      `SELECT c.table_name, c.column_name, CASE WHEN c.data_type = 'USER-DEFINED' THEN c.udt_name ELSE c.data_type END AS type
       FROM information_schema.columns c JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
       WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
       ORDER BY c.table_name, c.ordinal_position`,
    )
  ).rows as { table_name: string; column_name: string; type: string }[];
  const byName = new Map<string, Table>();
  for (const r of rows) {
    if (SKIP_TABLES.has(r.table_name)) continue;
    let t = byName.get(r.table_name);
    if (!t) byName.set(r.table_name, (t = { name: r.table_name, columns: [] }));
    t.columns.push({ name: r.column_name, pgType: r.type === 'citext' ? 'text' : r.type });
  }
  return [...byName.values()];
}

/** MySQL's stored (non-generated) columns per table. */
async function mysqlColumns(my: mysql.Connection): Promise<Map<string, Set<string>>> {
  const [rows] = await my.query(
    `SELECT table_name AS t, column_name AS c FROM information_schema.columns
     WHERE table_schema = DATABASE() AND extra NOT LIKE '%GENERATED%'`,
  );
  const out = new Map<string, Set<string>>();
  for (const r of rows as { t: string; c: string }[]) {
    if (!out.has(r.t)) out.set(r.t, new Set());
    out.get(r.t)!.add(r.c);
  }
  return out;
}

/** Every PostgreSQL table must exist in MySQL with the same columns (MySQL may have extra generated ones). */
function checkSameShape(tables: Table[], my: Map<string, Set<string>>) {
  const problems: string[] = [];
  for (const t of tables) {
    const m = my.get(t.name);
    if (!m) {
      problems.push(`table ${t.name} is missing in MySQL`);
      continue;
    }
    for (const c of t.columns) if (!m.has(c.name)) problems.push(`column ${t.name}.${c.name} is missing in MySQL`);
    for (const c of m) if (!t.columns.some((x) => x.name === c)) problems.push(`column ${t.name}.${c} exists only in MySQL`);
  }
  for (const name of my.keys()) if (!SKIP_TABLES.has(name) && !tables.some((t) => t.name === name)) problems.push(`table ${name} exists only in MySQL`);
  if (problems.length) throw new Error('MySQL and PostgreSQL schemas differ:\n  ' + problems.join('\n  '));
}

// ---- copy and verify ---------------------------------------------------------------------------

const quote = (id: string) => `"${id.replace(/"/g, '""')}"`;
const mquote = (id: string) => `\`${id.replace(/`/g, '``')}\``;

async function* mysqlRows(my: mysql.Connection, t: Table): AsyncGenerator<Row> {
  // Keyset-free streaming read of the whole table.
  const stream = (my as unknown as { connection: { query(sql: string): { stream(): AsyncIterable<Row> } } }).connection
    .query(`SELECT ${t.columns.map((c) => mquote(c.name)).join(', ')} FROM ${mquote(t.name)}`)
    .stream();
  for await (const row of stream) yield row;
}

async function copyTable(my: mysql.Connection, client: pg.ClientBase, t: Table): Promise<number> {
  const cols = t.columns.map((c) => quote(c.name)).join(', ');
  let batch: unknown[][] = [];
  let n = 0;
  const flush = async () => {
    if (!batch.length) return;
    const params: unknown[] = [];
    const tuples = batch.map((values) => '(' + values.map((v) => (params.push(v), `$${params.length}`)).join(', ') + ')');
    await client.query(`INSERT INTO ${quote(t.name)} (${cols}) VALUES ${tuples.join(', ')}`, params);
    n += batch.length;
    batch = [];
  };
  for await (const row of mysqlRows(my, t)) {
    batch.push(t.columns.map((c) => toPg(row[c.name], c.pgType)));
    if (batch.length >= BATCH) await flush();
  }
  await flush();
  return n;
}

async function digestMysql(my: mysql.Connection, t: Table): Promise<TableDigest> {
  const d = new TableDigest();
  for await (const row of mysqlRows(my, t)) d.add(t.columns.map((c) => canonMysql(row[c.name], c.pgType)));
  return d;
}

async function digestPg(client: pg.ClientBase, t: Table): Promise<TableDigest> {
  const d = new TableDigest();
  const raw = { getTypeParser: () => (v: string) => v };
  const res = await client.query({ text: `SELECT ${t.columns.map((c) => quote(c.name)).join(', ')} FROM ${quote(t.name)}`, types: raw, rowMode: 'array' });
  for (const row of res.rows as unknown[][]) d.add(t.columns.map((c, i) => canonPg(row[i], c.pgType)));
  return d;
}

async function verify(my: mysql.Connection, client: pg.ClientBase, tables: Table[]): Promise<boolean> {
  let ok = true;
  for (const t of tables) {
    const [a, b] = [await digestMysql(my, t), await digestPg(client, t)];
    const same = a.toString() === b.toString();
    ok &&= same;
    log(`${same ? 'ok      ' : 'MISMATCH'} ${t.name.padEnd(28)} mysql=${a.count} postgres=${b.count}${same ? '' : `  (${a} vs ${b})`}`);
  }
  return ok;
}

export async function importDatabase(mysqlUrl: string, postgresUrl: string, opts: { verifyOnly?: boolean } = {}): Promise<boolean> {
  const my = await mysql.createConnection({
    uri: mysqlUrl,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    decimalNumbers: false,
    timezone: 'Z',
    charset: 'utf8mb4',
  });
  await my.query("SET time_zone = '+00:00'");
  // A consistent snapshot of every table for the whole run.
  await my.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await my.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
  const [fw] = await my.query('SELECT version FROM flyway_schema_history WHERE success = 1 AND version IS NOT NULL ORDER BY installed_rank DESC LIMIT 1');
  const flyway = (fw as { version: string }[])[0]?.version;
  if (flyway !== EXPECTED_FLYWAY) throw new Error(`MySQL is at Flyway ${flyway ?? '(none)'}, expected ${EXPECTED_FLYWAY}: upgrade the Java backend first`);

  if (!opts.verifyOnly) await migrate(postgresUrl, log);
  const client = new pg.Client({ connectionString: postgresUrl, options: '-c TimeZone=UTC' });
  await client.connect();
  try {
    const tables = await pgTables(client);
    checkSameShape(tables, await mysqlColumns(my));
    if (!opts.verifyOnly) {
      // Refuse a target the API has already written to (anything beyond V2's reference data).
      const reference = new Set(['plan', 'licence_rule', 'town']);
      for (const t of tables) {
        if (reference.has(t.name)) continue;
        const { rows } = await client.query(`SELECT EXISTS (SELECT 1 FROM ${quote(t.name)}) AS used`);
        if (rows[0].used) throw new Error(`PostgreSQL table ${t.name} already has rows: import only into a fresh database`);
      }
      await client.query('BEGIN');
      await client.query('SET CONSTRAINTS ALL DEFERRED');
      await client.query(`TRUNCATE ${tables.map((t) => quote(t.name)).join(', ')}`);
      for (const t of tables) log(`copied  ${t.name.padEnd(28)} ${await copyTable(my, client, t)} rows`);
      await client.query('COMMIT'); // deferred foreign keys are checked here
      await client.query('ANALYZE');
    }
    const ok = await verify(my, client, tables);
    log(ok ? 'every table matches' : 'DIFFERENCES FOUND: do not switch traffic to the NestJS backend');
    return ok;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    await client.end();
    await my.end();
  }
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const mysqlUrl = arg('mysql');
  const postgresUrl = arg('postgres') ?? process.env.DATABASE_URL;
  if (!mysqlUrl || !postgresUrl) {
    console.error('usage: node dist/tools/mysql-import.js --mysql=mysql://user:pass@host:3306/db --postgres=postgres://user:pass@host:5432/db [--verify-only]');
    process.exit(2);
  }
  importDatabase(mysqlUrl, postgresUrl, { verifyOnly: process.argv.includes('--verify-only') }).then(
    (ok) => process.exit(ok ? 0 : 1),
    (e: Error) => {
      console.error(`[import] failed: ${e.message}`);
      process.exit(1);
    },
  );
}
