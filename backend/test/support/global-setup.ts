/**
 * Real PostgreSQL for integration tests (Testcontainers), the same major version as compose.yaml.
 * Started once per test run; test files read the URL from DRIVEHUB_TEST_DATABASE_URL.
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

let container: StartedPostgreSqlContainer | undefined;

export async function setup() {
  if (process.env.DRIVEHUB_TEST_DATABASE_URL) return; // an existing database was given
  container = await new PostgreSqlContainer('postgres:18').withDatabase('drivehub').withUsername('drivehub_app').withPassword('drivehub_test').start();
  process.env.DRIVEHUB_TEST_DATABASE_URL = container.getConnectionUri();
}

export async function teardown() {
  await container?.stop();
}
