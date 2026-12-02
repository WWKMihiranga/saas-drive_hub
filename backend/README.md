# drivehub-api (NestJS)

Backend for **DriveHub LK**, ported from the Spring Boot + MySQL backend (`../legacy/backend`) to
NestJS + PostgreSQL with the **same HTTP contract**: same paths under `/api/v1`, same JSON (nulls
left out, same field names and number formats), same RFC 7807 problems (`code`, `requestId`, Spring's
titles and media types), same cookies, headers, status codes and ordering. The Next.js frontend needs
no changes.

- Node 24 · NestJS 12 · Prisma 7 (driver adapter `@prisma/adapter-pg`) · PostgreSQL 18 · pnpm
- Business rules, SMS templates (en/si/ta), jobs and their schedules are line-for-line ports. The
  Java README's endpoint tables and behaviour notes still apply.

## Run it locally

Requirements: Node 24, pnpm, Docker.

```bash
pnpm install
pnpm dev            # PostgreSQL from compose.yaml (host port 5433), migrate, build, serve :8080
```

The `local` profile is the default, as in Spring: fixed sign-in code `246810`, demo data
(`drivehub.seed.enabled`), dev tools (`/api/v1/dev/inbox`, `/api/v1/dev/jobs`), CORS for
`http://localhost:3000`. Demo accounts are the Java README's (owner `077 100 0001`, student
`072 564 8768`, admin `admin@drivehub.lk` / `drivehub-admin`). Fresh demo for today:
`node dist/main.js --drivehub.seed.reset-on-start=true`.

| URL | What |
|---|---|
| http://localhost:8080/api/v1/meta | name, version, server now/today (Asia/Colombo) |
| http://localhost:8080/swagger-ui.html | API docs; `/v3/api-docs` is springdoc's document, byte for byte |
| http://localhost:8080/actuator/health | health with liveness/readiness groups |
| http://localhost:8081 | Adminer: server `postgres`, user `drivehub_app`, password `drivehub_local` |

Configuration: see `.env.example`. Property names are the Java ones (`drivehub.auth.otp.fixed-code`),
settable as environment variables (`DRIVEHUB_AUTH_OTP_FIXED_CODE`) or `--key=value` arguments.

## Tests

```bash
pnpm test           # Vitest against a throwaway PostgreSQL 18 (Testcontainers); Docker must run
pnpm typecheck
```

Every Java test class is ported (`test/*.test.ts`, 142 tests): auth, enrolment, booking (12
parallel bookings of one slot, 120 concurrent for 6 slots), tenant isolation over every
school-scoped route, notifications and every job, privacy, platform admin, schema rules, OpenAPI,
rate limits, templates, slot rules, PayHere signatures, demo-generator parity with the frontend,
and module boundaries (`test/modularity.test.ts`, the Spring Modulith check).

### Differential test against the Java backend

`pnpm parity` (`tools/parity/run.sh`) starts the Java jar on MySQL and this build on PostgreSQL,
both freshly seeded for today, sends the same ~200 requests (reads and writes, every role, errors,
SMS texts) to both and compares status, headers and bodies. Last run (on Prisma): **201/201 identical**.

## Layout

```
src/
  main.ts, app.ts     start-up; the Express pipeline in Spring's filter order (request id, rate limit,
                      firewall, security headers, CORS, bearer auth) and the actuator endpoints
  shared/             config, errors (problem details), web input/validation (Jackson rules),
                      persistence (Db: @Transactional semantics on Prisma, entities, UUIDv7,
                      migrator), jobs, security
  generated/prisma    the generated Prisma client (pnpm db:generate; not committed)
  <module>/api.ts     a module's public API; <module>/internal/ is private (enforced by a test)
  tools/              mysql-import.ts (cutover)
prisma/schema.prisma  generated from the database (pnpm db:pull), not edited by hand
migrations/           V1 baseline (= final MySQL schema, same constraint names), V2 reference data
resources/            SMS templates, JDK date names, demo catalogue, springdoc's OpenAPI document
```

### Database access (Prisma)

- **Schema changes** are SQL files in `migrations/` (`V3__what.sql`), applied by the API at
  start-up. Then `pnpm db:pull` (introspect + TypeScript names) and `pnpm db:generate`. Don't use
  `prisma migrate`: Prisma can't express our deferred foreign keys, CHECK constraints or
  `UNIQUE NULLS NOT DISTINCT`, so a generated migration would drop them.
- **Entities** (`<module>/internal/entities.ts`) are classes with the business methods;
  `defineEntity(Class, 'prismaModel', {...})` maps their properties. Read them with typed Prisma
  arguments: `db.repo(EnrolmentSchema).findMany({ where: { schoolId }, orderBy: [{ createdAt: 'asc' }] })`
  (dates in `where` go through `dbValue.instant(...)` / `dbValue.date(...)`).
- **Writes**: change the entity and `db.persist(...)` new ones; the transaction writes the changes
  when it commits (or before the next read / raw SQL), each update checking the row's `version`
  (409 `stale-version` on a lost update). Raw SQL: `db.query` / `db.update` (`?` placeholders), or
  `db.client` for any Prisma call inside the current transaction.
- **Prisma Studio**: `pnpm db:studio`.
- Timestamps are stored and returned with millisecond precision (JavaScript `Date`); the Java
  backend returned microseconds. Nothing in the frontend depends on the difference.

Jobs take a PostgreSQL advisory lock (`pg_try_advisory_lock`) instead of MySQL's `GET_LOCK`, so
several instances never run the same pass twice. Foreign keys are `DEFERRABLE INITIALLY DEFERRED`;
emails, slugs and town names are `citext` (MySQL's case-insensitive collation).

## Production cutover (MySQL → PostgreSQL)

1. Create the PostgreSQL database and user. Build: `pnpm install --frozen-lockfile && pnpm build`.
2. Configure the NestJS backend with the **same** `DRIVEHUB_JWT_SECRET` and `DRIVEHUB_PII_KEY` as
   the Java backend, and a non-`local` profile.
3. Maintenance window: stop the Java backend (nothing may write to MySQL), then
   ```bash
   pnpm import:mysql --mysql=mysql://USER:PASS@HOST:3306/drivehub --postgres=postgresql://USER:PASS@HOST:5432/drivehub
   ```
   It refuses MySQL that isn't at Flyway 1.28 or a PostgreSQL database that already has data,
   creates the schema, copies every table in one transaction from a consistent snapshot, and then
   checks every table (row count + checksum over every column). Exit code 0 means every table matches.
   `--verify-only` re-runs the check.
4. Start the NestJS backend and point the load balancer at it. Signed-in users stay signed in
   (access and refresh tokens, OTP codes, passwords and NICs use the same formats and keys).
5. Keep MySQL read-only for rollback until you are confident; rolling back means pointing traffic at
   the Java backend again (writes made on PostgreSQL after the cutover would need copying back).

Tested on a copy of the demo database after a full parity run: all 47 tables match, and Java
(on MySQL) and NestJS (on the imported PostgreSQL) gave identical answers to every read in the
parity scenario. A Java-issued access token and the Java-written admin password hash work on NestJS.
