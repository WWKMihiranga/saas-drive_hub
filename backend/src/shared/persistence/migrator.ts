/**
 * Flyway's job in the Java backend: the schema is owned by versioned SQL files (never by the ORM).
 * Applies `migrations/V<version>__<description>.sql` in version order, each in its own transaction,
 * records them in `schema_history`, and refuses to start when an applied file was edited
 * (validate-on-migrate). Never edit an applied migration; add a new one.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export interface Migration {
  version: string;
  description: string;
  script: string;
  sql: string;
  checksum: string;
}

export function migrationsDir(): string {
  // src/shared/persistence -> ../../.. = project root (also from dist/shared/persistence)
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../../migrations');
}

export function loadMigrations(dir = migrationsDir()): Migration[] {
  return readdirSync(dir)
    .map((f) => /^V(\d+(?:[._]\d+)*)__(.+)\.sql$/.exec(f))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => {
      const sql = readFileSync(join(dir, m[0]), 'utf8');
      return {
        version: m[1].replace(/_/g, '.'),
        description: m[2].replace(/_/g, ' '),
        script: m[0],
        sql,
        checksum: createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex'),
      };
    })
    .sort((a, b) => compareVersions(a.version, b.version));
}

function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export async function migrate(url: string, log: (m: string) => void = () => undefined): Promise<number> {
  const client = new pg.Client({ connectionString: url, options: '-c TimeZone=UTC' });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtextextended('drivehub:migrations', 0))");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_history (
      installed_rank integer      NOT NULL PRIMARY KEY,
      version        varchar(50)  NOT NULL UNIQUE,
      description    varchar(200) NOT NULL,
      script         varchar(1000) NOT NULL,
      checksum       char(64)     NOT NULL,
      installed_on   timestamptz  NOT NULL DEFAULT now(),
      execution_ms   integer      NOT NULL
    )`);
    const applied = new Map<string, string>((await client.query('SELECT version, checksum FROM schema_history')).rows.map((r) => [r.version, r.checksum]));
    const all = loadMigrations();
    for (const m of all) {
      const sum = applied.get(m.version);
      if (sum !== undefined && sum !== m.checksum) {
        throw new Error(`Migration ${m.script} was changed after it was applied (checksum mismatch). Never edit an applied migration.`);
      }
    }
    let rank = Number((await client.query('SELECT COALESCE(MAX(installed_rank), 0) AS n FROM schema_history')).rows[0].n);
    let count = 0;
    for (const m of all) {
      if (applied.has(m.version)) continue;
      const started = Date.now();
      await client.query('BEGIN');
      try {
        await client.query(m.sql);
        await client.query('INSERT INTO schema_history (installed_rank, version, description, script, checksum, execution_ms) VALUES ($1, $2, $3, $4, $5, $6)', [
          ++rank,
          m.version,
          m.description,
          m.script,
          m.checksum,
          Date.now() - started,
        ]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${m.script} failed: ${(e as Error).message}`);
      }
      log(`Migrated to version ${m.version} - ${m.description}`);
      count++;
    }
    return count;
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtextextended('drivehub:migrations', 0))").catch(() => undefined);
    await client.end();
  }
}
