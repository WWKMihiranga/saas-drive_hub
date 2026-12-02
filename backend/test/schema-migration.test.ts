/**
 * Port of SchemaMigrationTests: every migration applies to PostgreSQL and the schema enforces the
 * rules the plan puts in the database. (The Java suite counted 28 MySQL migrations; their final
 * state is the PostgreSQL baseline V1 plus the reference data V2.)
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { migrate } from '../src/shared/persistence/migrator.js';

let db: pg.Client;
let url: string;
beforeAll(async () => {
  const base = process.env.DRIVEHUB_TEST_DATABASE_URL!;
  const name = 't_' + randomBytes(6).toString('hex');
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const u = new URL(base);
  u.pathname = '/' + name;
  url = u.toString();
  await migrate(url);
  db = new pg.Client({ connectionString: url, options: '-c TimeZone=UTC' });
  await db.connect();
});
afterAll(() => db.end());

/** Each test in a transaction that is rolled back (the Java class was @Transactional). */
async function rolledBack(fn: () => Promise<void>) {
  await db.query('BEGIN');
  try {
    await fn();
  } finally {
    await db.query('ROLLBACK');
  }
}

async function violation(sql: string, params: unknown[] = []): Promise<Error & { code?: string; constraint?: string }> {
  await db.query('SAVEPOINT s');
  try {
    await db.query(sql, params);
    // Foreign keys are deferred: make them fire now.
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  } catch (e) {
    await db.query('ROLLBACK TO SAVEPOINT s');
    return e as Error;
  }
  throw new Error('expected a constraint violation: ' + sql);
}

const insertSchool = (id: string, slug: string, dmtReg: string) =>
  db.query(
    `INSERT INTO school (id, slug, name, town, district, dmt_reg, phone, monogram, plan_id, created_at, updated_at)
     VALUES ($1, $2, 'Test School', 'Nugegoda', 'Colombo', $3, '011 000 0000', 'TS', (SELECT id FROM plan WHERE code = 'starter'), now(), now())`,
    [id, slug, dmtReg],
  );

describe('schema migrations', () => {
  it('all migrations applied, and applying again does nothing', async () => {
    const applied = (await db.query('SELECT version FROM schema_history ORDER BY installed_rank')).rows.map((r) => r.version);
    expect(applied).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    expect(await migrate(url)).toBe(0);
  });

  it('every planned table exists', async () => {
    const tables = (await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")).rows.map((r) => r.table_name);
    for (const name of [
      'user_account', 'otp_challenge', 'refresh_token', 'membership', 'plan', 'sales_lead', 'licence_rule', 'school', 'school_language', 'school_class',
      'school_photo', 'branch', 'school_settings', 'staff_member', 'instructor', 'instructor_language', 'instructor_class', 'instructor_availability',
      'instructor_leave', 'vehicle', 'vehicle_document', 'training_package', 'review', 'student', 'guardian', 'consent', 'data_request', 'enrolment',
      'enrolment_skill', 'stage_transition', 'calendar_event', 'event_attendee', 'event_focus', 'lesson_skill_rating', 'lesson_note', 'instalment', 'payment',
      'payment_allocation', 'gateway_notification', 'notification_outbox', 'notice', 'notification_pref', 'idempotency_key', 'event_publication',
      'event_publication_archive', 'town', 'expense', 'payee', 'salary_run', 'money_account', 'money_transfer',
    ])
      expect(tables, name).toContain(name);
  });

  it('the database stores Sinhala and Tamil (UTF-8)', async () => {
    expect((await db.query('SHOW server_encoding')).rows[0].server_encoding).toBe('UTF8');
    await rolledBack(async () => {
      await insertSchool('aaaaaaaa-0000-7000-8000-000000000009', 'utf-school', 'DMT/T/9');
      await db.query("UPDATE school SET name = 'ලංකා රියදුරු පාසල · இலங்கை' WHERE id = 'aaaaaaaa-0000-7000-8000-000000000009'");
      expect((await db.query("SELECT name FROM school WHERE id = 'aaaaaaaa-0000-7000-8000-000000000009'")).rows[0].name).toBe('ලංකා රියදුරු පාසල · இலங்கை');
    });
  });

  it('reference data is seeded', async () => {
    expect((await db.query('SELECT code FROM plan ORDER BY price')).rows.map((r) => r.code)).toEqual(['starter', 'growth', 'multi']);
    expect(Number((await db.query("SELECT rule_value FROM licence_rule WHERE rule_key = 'noviceMonthlyCap' AND school_id IS NULL AND cls IS NULL")).rows[0].rule_value)).toBe(40);
  });

  it('check constraints reject bad values', () =>
    rolledBack(async () => {
      await insertSchool('aaaaaaaa-0000-7000-8000-000000000001', 'test-school', 'DMT/T/1');
      expect(
        (await violation(`INSERT INTO school_settings (school_id, deposit_percent, created_at, updated_at) VALUES ('aaaaaaaa-0000-7000-8000-000000000001', 101, now(), now())`)).message,
      ).toContain('ck_school_settings_deposit');
      expect(
        (
          await violation(`INSERT INTO calendar_event (id, school_id, type, title, start_at, end_at, created_at, updated_at)
            VALUES ('aaaaaaaa-0000-7000-8000-0000000000e1', 'aaaaaaaa-0000-7000-8000-000000000001', 'theory', 'Backwards', '2026-11-20 10:00:00', '2026-11-20 09:00:00', now(), now())`)
        ).message,
      ).toContain('ck_calendar_event_time');
    }));

  it('school settings defaults match the approved UI', () =>
    rolledBack(async () => {
      await insertSchool('aaaaaaaa-0000-7000-8000-000000000002', 'defaults-school', 'DMT/T/2');
      await db.query("INSERT INTO school_settings (school_id, created_at, updated_at) VALUES ('aaaaaaaa-0000-7000-8000-000000000002', now(), now())");
      const row = (await db.query("SELECT cancel_cutoff_hours, deposit_percent, booking_balance_limit, lesson_minutes FROM school_settings WHERE school_id = 'aaaaaaaa-0000-7000-8000-000000000002'")).rows[0];
      expect(Number(row.cancel_cutoff_hours)).toBe(12);
      expect(Number(row.deposit_percent)).toBe(30);
      expect(Number(row.booking_balance_limit)).toBe(25000);
      expect(Number(row.lesson_minutes)).toBe(60);
    }));

  it('platform reviews need an enrolment but imported ones do not', () =>
    rolledBack(async () => {
      await insertSchool('aaaaaaaa-0000-7000-8000-000000000003', 'review-school', 'DMT/T/3');
      const insert = `INSERT INTO review (id, school_id, enrolment_id, source, author, rating, body, cls, created_at, updated_at)
        VALUES ($1, 'aaaaaaaa-0000-7000-8000-000000000003', NULL, $2, 'A. B.', 5, 'Good', 'B', now(), now())`;
      await db.query(insert, ['dddddddd-0000-7000-8000-000000000001', 'imported']);
      expect((await violation(insert, ['dddddddd-0000-7000-8000-000000000002', 'platform'])).message).toContain('ck_review_source_enrolment');
    }));

  it('membership is unique even without a school', () =>
    rolledBack(async () => {
      await db.query("INSERT INTO user_account (id, email, display_name, created_at, updated_at) VALUES ('bbbbbbbb-0000-7000-8000-000000000001', 'admin@example.lk', 'Admin', now(), now())");
      const insert = "INSERT INTO membership (id, user_id, role, created_at) VALUES ($1, 'bbbbbbbb-0000-7000-8000-000000000001', 'PLATFORM_ADMIN', now())";
      await db.query(insert, ['cccccccc-0000-7000-8000-000000000001']);
      expect((await violation(insert, ['cccccccc-0000-7000-8000-000000000002'])).code).toBe('23505');
    }));

  it('staff roles need a school', () =>
    rolledBack(async () => {
      await db.query("INSERT INTO user_account (id, phone, display_name, created_at, updated_at) VALUES ('bbbbbbbb-0000-7000-8000-000000000002', '+94770000002', 'Owner', now(), now())");
      expect(
        (await violation("INSERT INTO membership (id, user_id, role, created_at) VALUES ('cccccccc-0000-7000-8000-000000000003', 'bbbbbbbb-0000-7000-8000-000000000002', 'SCHOOL_OWNER', now())")).message,
      ).toContain('ck_membership_scope');
    }));

  it('emails and slugs are unique regardless of case (MySQL collation)', () =>
    rolledBack(async () => {
      await insertSchool('aaaaaaaa-0000-7000-8000-000000000004', 'case-school', 'DMT/T/4');
      expect((await violation(`INSERT INTO school (id, slug, name, town, district, dmt_reg, phone, monogram, plan_id, created_at, updated_at)
        VALUES ('aaaaaaaa-0000-7000-8000-000000000005', 'CASE-School', 'X', 'Nugegoda', 'Colombo', 'DMT/T/5', '011', 'X', (SELECT id FROM plan WHERE code = 'starter'), now(), now())`)).code).toBe('23505');
    }));
  it('expenses: vehicle costs need a vehicle, maintenance a reason, per-lesson pay an instructor', () =>
    rolledBack(async () => {
      await insertSchool('aaaaaaaa-0000-7000-8000-000000000006', 'expense-school', 'DMT/T/6');
      const expense = (category: string, reason: string | null) =>
        `INSERT INTO expense (id, school_id, category, amount, spent_on, method, reason, created_at, updated_at)
         VALUES (gen_random_uuid(), 'aaaaaaaa-0000-7000-8000-000000000006', '${category}', 100, '2026-11-01', 'cash', ${reason == null ? 'NULL' : `'${reason}'`}, now(), now())`;
      await db.query(expense('rent', null));
      expect((await violation(expense('fuel', null))).message).toContain('ck_expense_vehicle');
      expect((await violation(expense('maintenance', '  '))).message).toMatch(/ck_expense_(vehicle|reason)/);
      expect((await violation(expense('rent', null).replace('100,', '0,'))).message).toContain('ck_expense_amount');
      expect(
        (await violation(`INSERT INTO payee (id, school_id, name, role, pay_type, lesson_rate, epf, created_at, updated_at)
          VALUES (gen_random_uuid(), 'aaaaaaaa-0000-7000-8000-000000000006', 'Kamal', 'Cleaner', 'lessons', 500, false, now(), now())`)).message,
      ).toContain('ck_payee_lessons_instructor');
    }));
});
