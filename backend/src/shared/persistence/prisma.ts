/**
 * The Prisma client on node-postgres (driver adapter), with the session settings every connection
 * needs: UTC (instants are stored in UTC) and MySQL's default 50 s lock wait.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';

export const SESSION_OPTIONS = '-c TimeZone=UTC -c lock_timeout=50s';

/** HikariCP's default pool size, as the Java backend ran with. */
const POOL_SIZE = 10;

export function createPrisma(url: string): PrismaClient {
  const adapter = new PrismaPg({ connectionString: url, options: SESSION_OPTIONS, max: POOL_SIZE });
  const debug = process.env.DRIVEHUB_SQL_DEBUG === 'true';
  return new PrismaClient({ adapter, log: debug ? ['query', 'warn', 'error'] : ['warn', 'error'] });
}
