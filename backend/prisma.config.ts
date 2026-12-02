/**
 * Prisma CLI settings. The schema is owned by the SQL files in migrations/ (applied by the API at
 * start-up, src/shared/persistence/migrator.ts), so Prisma Migrate is not used: after changing the
 * database, regenerate prisma/schema.prisma from it (`pnpm db:pull`) and the client (`pnpm db:generate`).
 */
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: { url: process.env.DATABASE_URL ?? 'postgresql://drivehub_app:drivehub_local@localhost:5433/drivehub' },
});
