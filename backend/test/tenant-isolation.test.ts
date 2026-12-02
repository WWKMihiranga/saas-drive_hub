/**
 * TenantIsolationTests: Lanka Drive Academy's owner, with a valid token, calls every school-scoped
 * endpoint for another school (with that school's real ids and valid bodies, so only the tenant
 * check can stop it) and must get 403 or 404, never data or a change. The guard test fails when a
 * new school-scoped endpoint is added without a case here.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DILINI, FRONT_DESK, id, INSTRUCTOR, OWNER, startApp, type TestApp } from './support/app.js';
import { routeList } from '../src/shared/web/routes.js';

const OTHER = id('sch-02');
const PACKAGE = { cls: 'B', name: 'Cross tenant', transmission: 'manual', lessons: 10, theoryHours: 4, durationWeeks: 8, price: 30000 };
const VEHICLE = { branchId: '{branchId}', reg: 'XT 0001', model: 'Cross Tenant', cls: 'B', transmission: 'manual', revenueExpiry: '2030-01-31', insuranceExpiry: '2030-01-31', emissionExpiry: '2030-01-31' };
const EXPENSE = { category: 'rent', amount: 1000, date: '2026-01-05', method: 'cash' };
const BRANCH = { name: 'Cross Tenant', address: '1 Main St', town: 'Kandy', hours: '', location: '7.29, 80.63' };
const INSTRUCTOR_BODY = { branchId: '{branchId}', name: 'Cross Tenant', gender: 'male', licenceNo: 'XT-0001', licenceExpiry: '2030-01-31', years: 1, languages: ['si'], classes: ['B'] };

/** "METHOD pattern" -> request body (null = none). Ids are filled in from the other school's data. */
const CASES: Record<string, unknown> = {
  'GET /api/v1/schools/{schoolId}/portal': null,
  'PUT /api/v1/schools/{schoolId}/settings': { cancelCutoffHours: 24 },
  'PATCH /api/v1/schools/{schoolId}/profile': { tagline: 'Hacked' },
  'PATCH /api/v1/schools/{schoolId}/packages/{packageId}': { visible: false },
  'POST /api/v1/schools/{schoolId}/packages': PACKAGE,
  'PUT /api/v1/schools/{schoolId}/packages/{packageId}': PACKAGE,
  'PATCH /api/v1/schools/{schoolId}/vehicles/{vehicleId}': { status: 'maintenance', reason: 'Cross tenant' },
  'DELETE /api/v1/schools/{schoolId}/vehicles/{vehicleId}': null,
  'POST /api/v1/schools/{schoolId}/branches': BRANCH,
  'PUT /api/v1/schools/{schoolId}/branches/{branchId}': BRANCH,
  'POST /api/v1/schools/{schoolId}/staff': { name: 'Cross Tenant', phone: '077 000 0402', role: 'front_desk' },
  'PUT /api/v1/schools/{schoolId}/staff/{staffId}': { name: 'Cross Tenant', role: 'accountant' },
  'DELETE /api/v1/schools/{schoolId}/staff/{staffId}': null,
  'POST /api/v1/schools/{schoolId}/instructors': INSTRUCTOR_BODY,
  'PUT /api/v1/schools/{schoolId}/instructors/{instructorId}': INSTRUCTOR_BODY,
  'DELETE /api/v1/schools/{schoolId}/instructors/{instructorId}': null,
  'PUT /api/v1/schools/{schoolId}/enrolments/{enrolmentId}/instructor': { instructorId: '{instructorId}' },
  'PUT /api/v1/schools/{schoolId}/enrolments/{enrolmentId}/package': { packageId: '{packageId}' },
  'POST /api/v1/schools/{schoolId}/enrolments/{enrolmentId}/cancel': { reason: 'Cross tenant' },
  'POST /api/v1/schools/{schoolId}/payments/{paymentId}/refund': { reason: 'Cross tenant' },
  'POST /api/v1/schools/{schoolId}/enrolments/{enrolmentId}/result': { test: 'written', passed: false },
  'POST /api/v1/schools/{schoolId}/appointments': { type: 'medical', enrolmentId: '{enrolmentId}', start: '2030-03-07T04:30:00Z' },
  'PUT /api/v1/schools/{schoolId}/students/{studentId}': { name: 'Cross Tenant' },
  'GET /api/v1/admin/schools/{schoolId}/licence-rules': null,
  'PUT /api/v1/admin/schools/{schoolId}/licence-rules': { noviceMonthlyCap: 1 },
  'POST /api/v1/schools/{schoolId}/vehicles': VEHICLE,
  'PUT /api/v1/schools/{schoolId}/vehicles/{vehicleId}': VEHICLE,
  'POST /api/v1/schools/{schoolId}/enrolments': { name: 'Cross Tenant', phone: '077 000 0401', packageId: '{packageId}', deposit: 0, method: 'cash' },
  'POST /api/v1/schools/{schoolId}/enrolments/{enrolmentId}/payments': { amount: 100, method: 'cash' },
  'POST /api/v1/schools/{schoolId}/enrolments/{enrolmentId}/reminder': null,
  'POST /api/v1/schools/{schoolId}/enrolments/{enrolmentId}/stage': { to: 'written' },
  'POST /api/v1/schools/{schoolId}/leave/{leaveId}/decision': { approve: true },
  'POST /api/v1/schools/{schoolId}/lessons': { enrolmentId: '{enrolmentId}', start: '2030-03-05T04:30:00Z', vehicleId: '{vehicleId}' },
  'POST /api/v1/schools/{schoolId}/payments/reminders': null,
  'POST /api/v1/schools/{schoolId}/notices/read': null,
  'POST /api/v1/schools/{schoolId}/enrolments/{enrolmentId}/reapply': { test: 'written' },
  'POST /api/v1/schools/{schoolId}/expenses': EXPENSE,
  'PUT /api/v1/schools/{schoolId}/expenses/{expenseId}': EXPENSE,
  'DELETE /api/v1/schools/{schoolId}/expenses/{expenseId}': null,
  'POST /api/v1/schools/{schoolId}/payees': { name: 'Cross Tenant', role: 'Cleaner', payType: 'monthly', basic: 30000 },
  'PUT /api/v1/schools/{schoolId}/payees/{payeeId}': { name: 'Cross Tenant', role: 'Cleaner', payType: 'monthly', basic: 30000 },
  'GET /api/v1/schools/{schoolId}/salaries': null,
  'POST /api/v1/schools/{schoolId}/salaries': { month: '2026-01', paidOn: '2026-01-31', method: 'bank' },
  'DELETE /api/v1/schools/{schoolId}/salaries/{runId}': null,
  'POST /api/v1/schools/{schoolId}/accounts': { bank: 'Bank of Ceylon', accountNo: '0001 2345', openingBalance: 0 },
  'PUT /api/v1/schools/{schoolId}/accounts/{accountId}': { bank: 'Bank of Ceylon', accountNo: '0001 2345', openingBalance: 0 },
  'POST /api/v1/schools/{schoolId}/transfers': { kind: 'other', toAccountId: '{accountId}', amount: 1000, date: '2026-01-05', note: 'Cross tenant' },
  'DELETE /api/v1/schools/{schoolId}/transfers/{transferId}': null,
  // Not tenant-scoped by membership: admin only, and the student's own consents.
  'POST /api/v1/admin/schools/{schoolId}/status': { status: 'suspended' },
  'PUT /api/v1/me/consents/{schoolId}': { share: false },
};

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
afterAll(async () => t?.close());

const one = async (sql: string) => (await t.db.query(sql, [OTHER])).rows[0].id as string;

async function otherSchoolIds(): Promise<Record<string, string>> {
  const ids: Record<string, string> = { schoolId: OTHER };
  ids.packageId = await one('SELECT id FROM training_package WHERE school_id = $1 LIMIT 1');
  ids.vehicleId = await one('SELECT id FROM vehicle WHERE school_id = $1 LIMIT 1');
  ids.branchId = await one('SELECT id FROM branch WHERE school_id = $1 LIMIT 1');
  ids.instructorId = await one('SELECT id FROM instructor WHERE school_id = $1 AND active LIMIT 1');
  ids.paymentId = await one("SELECT id FROM payment WHERE school_id = $1 AND status = 'paid' LIMIT 1");
  ids.studentId = (await t.db.query("SELECT student_id AS id FROM enrolment WHERE school_id = $1 AND status = 'active' LIMIT 1", [OTHER])).rows[0].id;
  ids.enrolmentId = await one("SELECT id FROM enrolment WHERE school_id = $1 AND status = 'active' LIMIT 1");
  ids.eventId = await one("SELECT id FROM calendar_event WHERE school_id = $1 AND status = 'scheduled' AND start_at > now() LIMIT 1");
  const staff = await t.db.query("SELECT id FROM staff_member WHERE school_id = $1 AND role = 'front_desk' AND active LIMIT 1", [OTHER]);
  if (staff.rows.length) ids.staffId = staff.rows[0].id;
  else {
    ids.staffId = randomUUID();
    await t.db.query("INSERT INTO staff_member (id, school_id, display_name, phone, role, active, created_at, updated_at) VALUES ($1, $2, 'Other Desk', '+94770000403', 'front_desk', TRUE, now(), now())", [ids.staffId, OTHER]);
  }
  const leave = await t.db.query('SELECT l.id FROM instructor_leave l JOIN instructor i ON i.id = l.instructor_id WHERE i.school_id = $1 LIMIT 1', [OTHER]);
  if (leave.rows.length) ids.leaveId = leave.rows[0].id;
  else {
    ids.leaveId = randomUUID();
    const instructor = await one('SELECT id FROM instructor WHERE school_id = $1 LIMIT 1');
    await t.db.query("INSERT INTO instructor_leave (id, instructor_id, school_id, leave_date, status, created_at, updated_at) VALUES ($1, $2, $3, '2030-03-06', 'requested', now(), now())", [ids.leaveId, instructor, OTHER]);
  }
  // Expenses: a real one each (made once), so only the tenant check can stop the request.
  const made = async (select: string, insert: string) => {
    const found = await t.db.query(select, [OTHER]);
    if (found.rows.length) return found.rows[0].id as string;
    const newId = randomUUID();
    await t.db.query(insert, [newId, OTHER]);
    return newId;
  };
  ids.payeeId = await made("SELECT id FROM payee WHERE school_id = $1 LIMIT 1", "INSERT INTO payee (id, school_id, name, role, pay_type, basic, created_at, updated_at) VALUES ($1, $2, 'Other Cleaner', 'Cleaner', 'monthly', 30000, now(), now())");
  ids.runId = await made("SELECT id FROM salary_run WHERE school_id = $1 LIMIT 1", "INSERT INTO salary_run (id, school_id, month, paid_on, method, gross, employee_epf, employer_epf, etf, net, lines, created_at) VALUES ($1, $2, '2026-01-01', '2026-01-31', 'bank', 30000, 2400, 3600, 900, 27600, '[]', now())");
  ids.accountId = await made("SELECT id FROM money_account WHERE school_id = $1 AND kind = 'bank' LIMIT 1", "INSERT INTO money_account (id, school_id, kind, bank, account_no, created_at, updated_at) VALUES ($1, $2, 'bank', 'Sampath Bank', '1001 2002', now(), now())");
  ids.transferId = await made("SELECT id FROM money_transfer WHERE school_id = $1 LIMIT 1", `INSERT INTO money_transfer (id, school_id, kind, to_account_id, amount, on_date, note, created_at) VALUES ($1, $2, 'other', '${ids.accountId}', 5000, '2026-01-03', 'Owner funds', now())`);
  ids.expenseId = await made("SELECT id FROM expense WHERE school_id = $1 LIMIT 1", "INSERT INTO expense (id, school_id, category, amount, spent_on, method, created_at, updated_at) VALUES ($1, $2, 'rent', 50000, '2026-01-02', 'bank', now(), now())");
  return ids;
}

/** A cheap checksum of what the requests could change at the other school. */
async function fingerprint(): Promise<string> {
  const r = await t.db.query(
    `SELECT concat_ws('|',
      (SELECT status || tagline FROM school WHERE id = $1),
      (SELECT cancel_cutoff_hours || ',' || deposit_percent FROM school_settings WHERE school_id = $1),
      (SELECT string_agg(visible || name || price || lessons, ',' ORDER BY id) FROM training_package WHERE school_id = $1),
      (SELECT string_agg(status || reg || model || branch_id, ',' ORDER BY id) FROM vehicle WHERE school_id = $1),
      (SELECT string_agg(d.doc_type || d.expiry, ',' ORDER BY d.vehicle_id, d.doc_type) FROM vehicle_document d JOIN vehicle v ON v.id = d.vehicle_id WHERE v.school_id = $1),
      (SELECT COUNT(*) FROM enrolment WHERE school_id = $1),
      (SELECT string_agg(stage || status || total || paid || instructor_id || package_id, ',' ORDER BY id) FROM enrolment WHERE school_id = $1),
      (SELECT string_agg(status, ',' ORDER BY id) FROM payment WHERE school_id = $1),
      (SELECT string_agg(start_at || status, ',' ORDER BY id) FROM calendar_event WHERE school_id = $1),
      (SELECT string_agg(l.status, ',' ORDER BY l.id) FROM instructor_leave l JOIN instructor i ON i.id = l.instructor_id WHERE i.school_id = $1),
      (SELECT COUNT(*) FROM notification_outbox WHERE school_id = $1),
      (SELECT string_agg(name || address || lat || hours, ',' ORDER BY id) FROM branch WHERE school_id = $1),
      (SELECT string_agg(display_name || role || active, ',' ORDER BY id) FROM staff_member WHERE school_id = $1),
      (SELECT string_agg(name || licence_no || active || licence_expiry, ',' ORDER BY id) FROM instructor WHERE school_id = $1),
      (SELECT COUNT(*) FROM membership WHERE school_id = $1),
      (SELECT string_agg(s.name || s.town, ',' ORDER BY s.id) FROM student s JOIN enrolment e ON e.student_id = s.id WHERE e.school_id = $1),
      (SELECT COUNT(*) FROM licence_rule WHERE school_id = $1),
      (SELECT COUNT(*) FROM review WHERE school_id = $1),
      (SELECT string_agg(category || amount || spent_on, ',' ORDER BY id) FROM expense WHERE school_id = $1),
      (SELECT string_agg(name || pay_type || basic || active, ',' ORDER BY id) FROM payee WHERE school_id = $1),
      (SELECT COUNT(*) FROM salary_run WHERE school_id = $1),
      (SELECT string_agg(coalesce(bank, '') || coalesce(account_no, '') || opening_balance || active, ',' ORDER BY id) FROM money_account WHERE school_id = $1),
      (SELECT string_agg(kind || amount || on_date, ',' ORDER BY id) FROM money_transfer WHERE school_id = $1)) AS f`,
    [OTHER],
  );
  return r.rows[0].f;
}

const fill = (s: string, ids: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => ids[k] ?? `{${k}}`);

function send(method: string, path: string, auth: Record<string, string>, body: unknown) {
  const req = t.http[method.toLowerCase() as 'get'](path).set(auth);
  return body == null ? req : req.send(body as object);
}

describe('tenant isolation', () => {
  it('every school-scoped endpoint has an isolation case', () => {
    const scoped = routeList().filter((r) => r.includes('{schoolId}'));
    expect(Object.keys(CASES).sort()).toEqual([...new Set(scoped)].sort());
  });

  it("another school's owner gets nothing and changes nothing", async () => {
    const owner = await t.signIn(OWNER);
    const ids = await otherSchoolIds();
    const before = await fingerprint();
    for (const [key, body] of Object.entries(CASES)) {
      const [method, pattern] = key.split(' ');
      const res = await send(method, fill(pattern, ids), owner.auth, body == null ? null : JSON.parse(fill(JSON.stringify(body), ids)));
      expect([403, 404], key).toContain(res.status);
    }
    expect(await fingerprint()).toBe(before);
  });

  it('id-only endpoints check the tenant of the record', async () => {
    const ids = await otherSchoolIds();
    const desk = await t.signIn(FRONT_DESK);
    const chandani = await t.signIn(INSTRUCTOR);
    const dilini = await t.signIn(DILINI);
    const checks: [string, string, Record<string, string>, unknown][] = [
      ['POST', `/api/v1/events/${ids.eventId}/cancel`, desk.auth, null],
      ['POST', `/api/v1/events/${ids.eventId}/reschedule`, desk.auth, { start: '2030-03-08T04:30:00Z' }],
      ['POST', `/api/v1/events/${ids.eventId}/result`, desk.auth, { passed: true }],
      ['POST', `/api/v1/me/enrolments/${ids.enrolmentId}/review`, dilini.auth, { rating: 1, text: 'Cross tenant review text' }],
      ['POST', `/api/v1/events/${ids.eventId}/attendance`, desk.auth, { status: 'no_show' }],
      ['POST', `/api/v1/instructor/me/lessons/${ids.eventId}/complete`, chandani.auth, { skills: { mirrors: 5 } }],
      ['GET', `/api/v1/me/enrolments/${ids.enrolmentId}/slots?date=2030-03-05`, dilini.auth, null],
      ['POST', '/api/v1/me/payments', dilini.auth, { enrolmentId: ids.enrolmentId, amount: 100 }],
    ];
    for (const [method, path, auth, body] of checks) {
      expect([403, 404], `${method} ${path}`).toContain((await send(method, path, auth, body)).status);
    }
  });
});
