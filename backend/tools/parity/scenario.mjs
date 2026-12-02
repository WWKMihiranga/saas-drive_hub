/**
 * The request sequence parity.mjs replays against both backends. Reads first, then writes in an
 * order where each step leaves both databases in the same state for the next.
 */
import { createHash } from 'node:crypto';

/** DemoIds.of: UUID.nameUUIDFromBytes("drivehub-demo/" + id) */
export function demo(id) {
  const h = createHash('md5').update('drivehub-demo/' + id).digest();
  h[6] = (h[6] & 0x0f) | 0x30;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

const SCH1 = demo('sch-01');
const SCH2 = demo('sch-02');
const SCH8 = demo('sch-08');
const ENR1 = demo('enr-01');
const ENR2 = demo('enr-02');
const INS2 = demo('ins-02');

/** A Monday-Saturday date `ahead` days or more from today (Asia/Colombo), as YYYY-MM-DD. */
function workday(ahead) {
  const now = new Date(Date.now() + 5.5 * 3600_000);
  for (let d = ahead; ; d++) {
    const t = new Date(now.getTime() + d * 86400_000);
    if (t.getUTCDay() !== 0) return t.toISOString().slice(0, 10);
  }
}
const DAY3 = workday(3);
const DAY4 = workday(4);
const DAY5 = workday(5);
const at = (day, hhmm) => new Date(`${day}T${hhmm}:00+05:30`).toISOString().replace('.000Z', 'Z');

const login = (phone, save) => [
  { method: 'POST', path: '/auth/otp/request', body: { phone }, note: 'code for ' + phone },
  { method: 'POST', path: '/auth/otp/verify', body: { phone, code: '246810' }, saveToken: save, saveCookie: save, pick: (j) => ({ ...j, accessToken: '<jwt>' }) },
];

export const scenario = [
  /* ---------------------------------- foundation ---------------------------------- */
  { path: '/meta', pick: (j) => ({ ...j, now: '<now>' }) },
  { path: '/public/does-not-exist' },
  { method: 'DELETE', path: '/meta' },
  { path: '/me/portal', note: 'no token' },
  { path: '/me/portal', headers: { Authorization: 'Bearer not-a-real-token' } },
  { path: '/public/schools', headers: { Authorization: 'Bearer x.y.z' }, note: 'bad token on a public route' },
  { method: 'POST', path: '/public/leads', body: '{"name":', note: 'unreadable JSON' },
  { method: 'POST', path: '/public/leads', body: 'name=x', headers: { 'Content-Type': 'text/plain' }, note: 'wrong content type' },
  { method: 'POST', path: '/public/leads', body: { name: '', school: 'X', phone: 'abc', town: 'Galle' }, note: 'validation' },

  /* ---------------------------------- marketplace ---------------------------------- */
  { path: '/public/schools' },
  { path: '/public/schools?cls=b' },
  { path: '/public/schools?cls=A&sort=price' },
  { path: '/public/schools?town=Kottawa' },
  { path: '/public/schools?lang=ta&female=true' },
  { path: '/public/schools?sort=rating' },
  { path: '/public/schools?sort=pass' },
  { path: '/public/schools?sort=bogus' },
  { path: '/public/schools?cls=X' },
  { path: '/public/schools?female=maybe' },
  { path: '/public/schools/lanka-drive-academy' },
  { path: '/public/schools/LANKA-DRIVE-ACADEMY', note: 'slug case' },
  { path: '/public/schools/no-such-school' },
  { path: '/public/schools/lanka-drive-academy/reviews' },
  { path: '/public/schools/lanka-drive-academy/reviews?cls=B' },
  { path: '/public/reviews/featured' },
  { path: '/public/reviews/featured?limit=3' },
  { path: '/public/reviews/featured?limit=0' },
  { path: '/public/stats' },

  /* ---------------------------------- sign-in ---------------------------------- */
  { method: 'POST', path: '/auth/otp/request', body: { phone: '12345' } },
  { method: 'POST', path: '/auth/otp/request', body: { phone: '0771000001', purpose: 'hack' } },
  { method: 'POST', path: '/auth/otp/verify', body: { phone: '0771000001', code: '12' } },
  { method: 'POST', path: '/auth/otp/request', body: { phone: '0771000001' } },
  { method: 'POST', path: '/auth/otp/verify', body: { phone: '0771000001', code: '111111' }, note: 'wrong code' },
  ...login('077 100 0001', 'owner'),
  ...login('077 100 0003', 'desk'),
  ...login('077 100 0002', 'instructor'),
  ...login('072 564 8768', 'student'),
  { method: 'POST', path: '/auth/password', body: { email: 'admin@drivehub.lk', password: 'wrong-password' } },
  { method: 'POST', path: '/auth/password', body: { email: 'not-an-email', password: 'x' } },
  { method: 'POST', path: '/auth/password', body: { email: 'ADMIN@drivehub.lk', password: 'drivehub-admin' }, saveToken: 'admin', pick: (j) => ({ ...j, accessToken: '<jwt>' }) },
  { path: '/auth/me', as: 'owner' },
  { path: '/auth/me', as: 'student' },
  { path: '/auth/me', as: 'instructor' },
  { path: '/auth/me', as: 'admin' },
  { method: 'POST', path: '/auth/refresh', note: 'no cookie' },
  { method: 'POST', path: '/auth/refresh', cookie: 'owner', saveCookie: 'owner', pick: (j) => ({ ...j, accessToken: '<jwt>' }) },
  { path: '/auth/demo-accounts' },

  /* ---------------------------------- portals ---------------------------------- */
  { path: `/schools/${SCH1}/portal`, as: 'owner' },
  { path: `/schools/${SCH2}/portal`, as: 'owner', note: 'another school' },
  { path: '/me/portal', as: 'student' },
  { path: '/instructor/me/portal', as: 'instructor' },
  { path: '/admin/portal', as: 'admin', pick: (j) => ({ ...j, platform: { ...j.platform, smsSentThisMonth: '<n>' } }) },
  { path: '/admin/portal', as: 'owner', note: 'not an admin' },
  { path: `/me/enrolments/${ENR1}/slots?date=${DAY3}`, as: 'student', save: { free: (j) => j.find((s) => s.ok)?.start, free2: (j) => j.filter((s) => s.ok)[1]?.start } },
  { path: `/me/enrolments/${ENR1}/slots?date=${DAY4}`, as: 'student' },
  { path: `/me/enrolments/${ENR1}/slots`, as: 'student', note: 'missing date' },
  { path: `/me/enrolments/not-a-uuid/slots?date=${DAY4}`, as: 'student' },
  { path: '/instructor/me/availability', as: 'instructor' },
  { path: '/me/notification-prefs', as: 'student' },
  { path: '/admin/plans', as: 'admin' },
  { path: '/admin/licence-rules', as: 'admin' },
  { path: `/admin/schools/${SCH1}/licence-rules`, as: 'admin' },
  { path: '/admin/admins', as: 'admin' },

  /* ---------------------------------- bookings ---------------------------------- */
  { method: 'POST', path: '/me/lessons', as: 'student', body: (c) => ({ enrolmentId: ENR1, start: c.free }), save: { lesson: (j) => j.id, vehicle: (j) => j.vehicleId } },
  { method: 'POST', path: '/me/lessons', as: 'student', body: (c) => ({ enrolmentId: ENR1, start: c.free }), note: 'same slot again' },
  { method: 'POST', path: '/me/lessons', as: 'student', body: { enrolmentId: ENR1 }, note: 'no start' },
  { method: 'POST', path: '/me/lessons', as: 'student', body: { enrolmentId: ENR1, start: '2020-01-01T03:00:00Z' }, note: 'in the past' },
  { method: 'POST', path: `/schools/${SCH1}/lessons`, as: 'desk', body: (c) => ({ enrolmentId: ENR1, start: c.free2, instructorId: INS2, vehicleId: c.vehicle }), save: { lesson2: (j) => j.id } },
  { method: 'POST', path: `/schools/${SCH1}/lessons`, as: 'desk', body: (c) => ({ enrolmentId: ENR1, start: at(DAY5, '23:00'), vehicleId: c.vehicle }), note: 'outside instructor hours' },
  { method: 'POST', path: `/schools/${SCH2}/lessons`, as: 'desk', body: (c) => ({ enrolmentId: ENR1, start: c.free2, vehicleId: c.vehicle }), note: 'another school' },
  { method: 'POST', path: (c) => `/events/${c.lesson}/reschedule`, as: 'student', body: { start: at(DAY5, '09:30') } },
  { method: 'POST', path: (c) => `/events/${c.lesson2}/cancel`, as: 'student' },
  { method: 'POST', path: (c) => `/events/${c.lesson2}/attendance`, as: 'desk', body: { status: 'late' } },
  { method: 'POST', path: (c) => `/events/${c.lesson2}/attendance`, as: 'student', body: { status: 'completed' } },
  { method: 'POST', path: `/schools/${SCH1}/appointments`, as: 'desk', body: { type: 'written', enrolmentId: ENR2, start: at(DAY4, '09:00') }, save: { exam: (j) => j.id } },
  { method: 'POST', path: `/schools/${SCH1}/appointments`, as: 'desk', body: { type: 'party', enrolmentId: ENR2, start: at(DAY4, '09:00') } },
  { method: 'POST', path: `/schools/${SCH1}/appointments`, as: 'desk', body: { type: 'theory', branchId: demo('br-01'), start: at(DAY5, '15:00'), enrolmentIds: [ENR1, ENR2] } },
  { method: 'POST', path: (c) => `/events/${c.exam}/result`, as: 'desk', body: { passed: true } },
  { method: 'POST', path: (c) => `/instructor/me/lessons/${c.lesson}/complete`, as: 'instructor', body: { skills: { mirrors: 5, steering: 4 }, note: 'Good mirror checks.' } },
  { method: 'POST', path: (c) => `/instructor/me/lessons/${c.lesson}/complete`, as: 'instructor', body: { skills: { mirrors: 9 } }, note: 'already completed' },
  { path: `/schools/${SCH1}/portal`, as: 'owner', note: 'after bookings' },

  /* ---------------------------------- money ---------------------------------- */
  { method: 'POST', path: `/schools/${SCH1}/enrolments/${ENR1}/payments`, as: 'desk', body: { amount: 1000, method: 'cash' }, save: { } },
  { method: 'POST', path: `/schools/${SCH1}/enrolments/${ENR1}/payments`, as: 'desk', body: { amount: 99999999, method: 'cash' }, note: 'over balance' },
  { method: 'POST', path: `/schools/${SCH1}/enrolments/${ENR1}/payments`, as: 'desk', body: { amount: 0, method: 'cash' }, note: 'zero' },
  { method: 'POST', path: '/me/payments', as: 'student', body: { enrolmentId: ENR1, amount: 1500 }, save: { pay: (j) => j.paymentId } },
  { method: 'POST', path: (c) => `/me/payments/${c.pay}/complete-local`, as: 'student', body: { method: 'lankaqr' } },
  { method: 'POST', path: (c) => `/me/payments/${c.pay}/complete-local`, as: 'student', body: { method: 'lankaqr' }, note: 'twice' },
  { method: 'POST', path: `/schools/${SCH1}/payments/${demo('pay-1')}/refund`, as: 'owner', body: { reason: 'Recorded twice' } },
  { method: 'POST', path: `/schools/${SCH1}/payments/${demo('pay-1')}/refund`, as: 'desk', body: { reason: 'x' }, note: 'front desk may not refund' },
  { method: 'POST', path: `/schools/${SCH1}/payments/reminders`, as: 'desk' },
  { method: 'POST', path: `/schools/${SCH1}/enrolments/${ENR1}/reminder`, as: 'desk' },
  { path: '/me/portal', as: 'student', note: 'after payments' },

  /* ---------------------------------- enrolments ---------------------------------- */
  { method: 'POST', path: `/schools/${SCH1}/enrolments`, as: 'desk', body: { name: 'Nimal Perera', phone: '077 555 1212', nic: '200212345678', packageId: demo('pkg-01-1'), deposit: 5000, method: 'cash' }, save: { walkIn: (j) => j.enrolmentId } },
  { method: 'POST', path: `/schools/${SCH1}/enrolments`, as: 'desk', body: { name: 'Nimal Perera', phone: '077 555 1213', nic: '200212345678', packageId: demo('pkg-01-1') }, note: 'NIC used' },
  { method: 'POST', path: (c) => `/schools/${SCH1}/enrolments/${c.walkIn}/stage`, as: 'desk', body: { to: 'written' } },
  { method: 'POST', path: (c) => `/schools/${SCH1}/enrolments/${c.walkIn}/stage`, as: 'desk', body: { to: 'licensed' }, note: 'out of order' },
  { method: 'POST', path: (c) => `/schools/${SCH1}/enrolments/${c.walkIn}/result`, as: 'desk', body: { test: 'written', passed: false } },
  { method: 'PUT', path: (c) => `/schools/${SCH1}/enrolments/${c.walkIn}/package`, as: 'desk', body: { packageId: demo('pkg-01-2') } },
  { method: 'PUT', path: (c) => `/schools/${SCH1}/enrolments/${c.walkIn}/instructor`, as: 'desk', body: { instructorId: INS2 } },
  { method: 'POST', path: (c) => `/schools/${SCH1}/enrolments/${c.walkIn}/cancel`, as: 'desk', body: { reason: 'Moved abroad' } },
  { method: 'POST', path: (c) => `/schools/${SCH1}/enrolments/${c.walkIn}/cancel`, as: 'desk', body: { reason: 'Again' }, note: 'closed' },
  { method: 'PUT', path: `/schools/${SCH1}/students/${demo('stu-02')}`, as: 'desk', body: { name: 'Kasun  Jayasinghe ', town: 'Kohuwala' } },

  /* ---------------------------------- owner tools ---------------------------------- */
  { method: 'PUT', path: `/schools/${SCH1}/settings`, as: 'owner', body: { cancelCutoffHours: 24, depositPercent: 40, bookingBalanceLimit: 30000 } },
  { method: 'PUT', path: `/schools/${SCH1}/settings`, as: 'owner', body: { cancelCutoffHours: 3 } },
  { method: 'PUT', path: `/schools/${SCH1}/settings`, as: 'desk', body: { cancelCutoffHours: 24 }, note: 'owner only' },
  { method: 'PATCH', path: `/schools/${SCH1}/profile`, as: 'owner', body: { tagline: 'Calm instructors.', languages: ['en', 'si'], photos: ['road-1'] } },
  { method: 'PATCH', path: `/schools/${SCH1}/profile`, as: 'owner', body: { languages: [] } },
  { method: 'POST', path: `/schools/${SCH1}/branches`, as: 'owner', body: { name: 'Maharagama', address: '12 High Level Rd', town: 'Maharagama', location: '6.8480, 79.9265' } },
  { method: 'POST', path: `/schools/${SCH1}/branches`, as: 'owner', body: { name: 'Far', address: 'x', town: 'x', location: '51.5, -0.12' } },
  { method: 'POST', path: `/schools/${SCH1}/packages`, as: 'owner', body: { cls: 'B', name: 'Car — express', transmission: 'auto', lessons: 10, durationWeeks: 4, price: 45000 }, save: { pkg: (j) => j.id } },
  { method: 'POST', path: `/schools/${SCH1}/packages`, as: 'owner', body: { cls: 'B', name: 'X', transmission: 'auto', lessons: 10, durationWeeks: 4, price: 450.5 } },
  { method: 'PATCH', path: (c) => `/schools/${SCH1}/packages/${c.pkg}`, as: 'owner', body: { visible: false } },
  { method: 'POST', path: `/schools/${SCH1}/vehicles`, as: 'desk', body: { branchId: demo('br-01'), reg: 'wp cab-9999', model: 'Toyota Aqua', cls: 'B', transmission: 'auto', revenueExpiry: '2027-06-30', insuranceExpiry: '2027-06-30', emissionExpiry: '2027-06-30' }, save: { veh: (j) => j.id } },
  { method: 'POST', path: `/schools/${SCH1}/vehicles`, as: 'desk', body: { branchId: demo('br-01'), reg: 'WP CAB-9999', model: 'Dup', cls: 'B', transmission: 'auto', revenueExpiry: '2027-06-30', insuranceExpiry: '2027-06-30', emissionExpiry: '2027-06-30' }, note: 'duplicate' },
  { method: 'PATCH', path: (c) => `/schools/${SCH1}/vehicles/${c.veh}`, as: 'desk', body: { status: 'maintenance' } },
  { method: 'DELETE', path: (c) => `/schools/${SCH1}/vehicles/${c.veh}`, as: 'desk' },
  { method: 'POST', path: `/schools/${SCH1}/instructors`, as: 'owner', body: { branchId: demo('br-01'), name: 'Ruwan Silva', gender: 'male', phone: '077 123 0000', licenceNo: 'di-wp-9001', licenceExpiry: '2028-01-31', years: 3, languages: ['si'], classes: ['B'] }, save: { ins: (j) => j.id } },
  { method: 'DELETE', path: (c) => `/schools/${SCH1}/instructors/${c.ins}`, as: 'owner' },
  { method: 'DELETE', path: `/schools/${SCH1}/instructors/${INS2}`, as: 'owner', note: 'in use' },
  { method: 'POST', path: `/schools/${SCH1}/staff`, as: 'owner', body: { name: 'Anoma', phone: '077 765 4321', role: 'accountant' }, save: { staff: (j) => j.id } },
  { method: 'PUT', path: (c) => `/schools/${SCH1}/staff/${c.staff}`, as: 'owner', body: { name: 'Anoma P', role: 'front_desk' } },
  { method: 'DELETE', path: (c) => `/schools/${SCH1}/staff/${c.staff}`, as: 'owner' },
  { method: 'POST', path: '/instructor/me/leave', as: 'instructor', body: { date: DAY5, reason: 'Wedding' }, save: { leave: (j) => j.id } },
  { method: 'POST', path: '/instructor/me/leave', as: 'instructor', body: { date: DAY5 }, note: 'twice' },
  { method: 'POST', path: (c) => `/schools/${SCH1}/leave/${c.leave}/decision`, as: 'desk', body: { approve: true } },
  { method: 'PUT', path: '/instructor/me/availability', as: 'instructor', body: { open: [[true, true, false, false], [true, true, true, true], [true, true, true, true], [true, true, true, true], [true, true, true, true], [false, false, false, false]] } },
  { path: `/schools/${SCH1}/portal`, as: 'owner', note: 'after owner tools' },

  /* ---------------------------------- student account ---------------------------------- */
  { method: 'PUT', path: '/me/notification-prefs', as: 'student', body: { sms: false } },
  { method: 'PUT', path: '/me/notification-prefs', as: 'student', body: { sms: true, whatsapp: true } },
  { method: 'PUT', path: `/me/consents/${SCH2}`, as: 'student', body: { share: false } },
  { method: 'PATCH', path: '/me/profile', as: 'student', body: { town: 'Kohuwala', language: 'ta' } },
  { method: 'POST', path: `/me/enrolments/${ENR1}/review`, as: 'student', body: { rating: 5, text: 'Patient and clear instructors.' } },
  { method: 'POST', path: `/me/enrolments/${ENR1}/review`, as: 'student', body: { rating: 5, text: 'Patient and clear instructors.' }, note: 'twice' },
  { path: '/me/data-export', as: 'student', pick: (j) => ({ ...j, generatedAt: '<ts>' }) },
  { method: 'POST', path: '/me/data-requests', as: 'student', body: { type: 'export' } },
  { path: '/me/portal', as: 'student', note: 'after account changes' },

  /* ---------------------------------- admin ---------------------------------- */
  { method: 'PUT', path: '/admin/plans', as: 'admin', body: [{ code: 'growth', name: 'Growth', price: 10900, students: 250, sms: 1500, branches: 2 }] },
  { method: 'PUT', path: '/admin/licence-rules', as: 'admin', body: { noviceMonthlyCap: 45 } },
  { method: 'PUT', path: '/admin/licence-rules', as: 'admin', body: { noviceMonthlyCap: 0 } },
  { method: 'PUT', path: `/admin/schools/${SCH1}/licence-rules`, as: 'admin', body: { noviceMonthlyCap: 60, minAgeTrial: null } },
  { method: 'POST', path: '/public/leads', body: { name: 'Sunil', school: 'Galle Drive', phone: '091 222 3344', town: 'Galle' } },
  { method: 'POST', path: `/admin/schools/${SCH8}/status`, as: 'admin', body: { status: 'active' } },
  { method: 'POST', path: `/admin/schools/${SCH8}/status`, as: 'admin', body: { status: 'pending' }, note: 'invalid transition' },
  { method: 'POST', path: '/admin/admins', as: 'admin', body: { name: 'Second Admin', email: 'two@drivehub.lk', password: 'short' } },
  { path: '/admin/audit?limit=200', as: 'admin', pick: (j) => j.map((e) => ({ ...e, details: e.details == null ? null : JSON.parse(e.details) })) },
  { path: '/admin/portal', as: 'admin', note: 'after admin changes', pick: (j) => ({ ...j, platform: { ...j.platform, smsSentThisMonth: '<n>' } }) },
  { path: '/public/schools', note: 'after approval and profile changes' },

  /* ---------------------------------- new school ---------------------------------- */
  ...login('077 888 1111', 'applicant'),
  { method: 'POST', path: '/me/school-application', as: 'applicant', save: { newSchool: (j) => j.schoolId }, body: { name: 'Ruhunu Driving School', town: 'Matara', district: 'Matara', dmtReg: 'dmt/sp/ds/0099', phone: '041 222 3344', languages: ['si'], ownerName: 'Kamal', address: '1 Beach Rd', location: '5.9485, 80.5353' } },
  { method: 'POST', path: '/me/school-application', as: 'applicant', body: { name: 'Again', town: 'Matara', district: 'Matara', dmtReg: 'X', phone: '041 222 3344', languages: ['si'], ownerName: 'Kamal', address: '1', location: '5.9, 80.5' }, note: 'already owner (token without grant)' },


  /* ---------------------------------- more flows ---------------------------------- */
  { method: 'OPTIONS', path: '/meta', headers: { Origin: 'http://localhost:3000', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' }, note: 'CORS pre-flight', pick: () => null },
  { method: 'OPTIONS', path: '/meta', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET' }, note: 'CORS other origin', pick: () => null },
  { path: '/meta', headers: { Origin: 'https://evil.example' }, note: 'CORS actual request from another origin', pick: () => null },
  { method: 'OPTIONS', path: '/public/schools', note: 'plain OPTIONS', pick: () => null },
  ...login('076 333 4444', 'learner'),
  { path: '/auth/me', as: 'learner' },
  { method: 'POST', path: '/me/enrolments', as: 'learner', body: { schoolSlug: 'lanka-drive-academy', packageId: demo('pkg-01-1'), name: 'Ishara Perera', nic: '200512345678', dob: '2005-02-03', language: 'en', consent: true }, save: { onlinePay: (j) => j.payment?.paymentId, onlineEnr: (j) => j.enrolmentId } },
  { method: 'POST', path: '/me/enrolments', as: 'learner', body: { schoolSlug: 'lanka-drive-academy', packageId: demo('pkg-01-1'), name: 'Ishara', nic: '200512345678', dob: '2005-02-03', consent: true }, note: 'one-word name' },
  { method: 'POST', path: '/me/enrolments', as: 'learner', body: { schoolSlug: 'lanka-drive-academy', packageId: demo('pkg-01-1'), name: 'Young Learner', nic: '201212345678', dob: '2012-02-03', consent: true }, note: 'too young' },
  { method: 'POST', path: '/me/enrolments', as: 'learner', body: { packageId: demo('pkg-01-1') }, note: 'validation' },
  { method: 'POST', path: '/auth/refresh', cookie: 'learner', saveToken: 'learner', saveCookie: 'learner', pick: (j) => ({ ...j, accessToken: '<jwt>' }), note: 'refresh picks up the STUDENT grant' },
  { method: 'POST', path: (c) => `/me/payments/${c.onlinePay}/complete-local`, as: 'learner', body: { method: 'card' } },
  { path: '/me/portal', as: 'learner' },
  { method: 'POST', path: '/auth/logout', cookie: 'learner' },
  { method: 'POST', path: '/auth/refresh', cookie: 'learner', note: 'after logout' },
  ...login('071 222 3333', 'thief'),
  { method: 'POST', path: '/auth/refresh', cookie: 'thief', note: 'rotate once', pick: (j) => ({ ...j, accessToken: '<jwt>' }) },
  { method: 'POST', path: '/auth/refresh', cookie: 'thief', note: 'reuse the rotated token' },
  { method: 'PUT', path: `/schools/${SCH1}/students/${demo('stu-03')}`, as: 'desk', body: { guardianName: 'Sunethra Silva', guardianPhone: '077 909 8080', guardianRelation: 'Mother' } },
  ...login('077 909 8080', 'guardian'),
  { path: '/me/portal', as: 'guardian' },
  { method: 'POST', path: '/me/lessons', as: 'guardian', body: { enrolmentId: demo('enr-03'), start: at(DAY5, '10:30') }, note: 'guardian is read-only' },
  { method: 'POST', path: '/admin/admins', as: 'admin', body: { name: 'Second Admin', email: 'Two@DriveHub.lk', password: 'a-long-password-1' }, save: { admin2: (j) => j.id } },
  { method: 'POST', path: '/admin/admins', as: 'admin', body: { name: 'Again', email: 'two@drivehub.lk', password: 'a-long-password-1' }, note: 'email in use' },
  { path: '/admin/admins', as: 'admin' },
  { method: 'POST', path: '/auth/password', body: { email: 'two@drivehub.lk', password: 'a-long-password-1' }, saveToken: 'admin2', pick: (j) => ({ ...j, accessToken: '<jwt>' }) },
  { method: 'POST', path: '/auth/password/change', as: 'admin2', body: { current: 'wrong', next: 'another-long-password' } },
  { method: 'POST', path: '/auth/password/change', as: 'admin2', body: { current: 'a-long-password-1', next: 'another-long-password' } },
  { method: 'DELETE', path: (c) => `/admin/admins/${c.admin2}`, as: 'admin' },
  { method: 'DELETE', path: '/admin/admins/00000000-0000-0000-0000-000000000000', as: 'admin' },
  { method: 'PATCH', path: '/admin/leads/00000000-0000-0000-0000-000000000000', as: 'admin', body: { status: 'contacted' } },
  { method: 'POST', path: '/me/data-requests', as: 'student', body: { type: 'delete' }, pick: (j) => ({ ...j, dueAt: '<ts>' }) },
  { method: 'POST', path: '/me/data-requests', as: 'student', body: { type: 'delete' }, note: 'again', pick: (j) => ({ ...j, dueAt: '<ts>' }) },
  { path: '/me/portal', as: 'student', note: 'pending deletion', pick: (j) => ({ ...j, privacy: { ...j.privacy, deletionDue: j.privacy.deletionDue ? '<ts>' : null } }) },
  { method: 'POST', path: (c) => `/admin/schools/${c.newSchool}/status`, as: 'admin', body: { status: 'active' }, note: 'approve the applied school' },

  /* ---------------------------------- jobs and SMS ---------------------------------- */
  { path: '/dev/jobs' },
  { method: 'POST', path: '/dev/jobs/lesson-reminders' },
  { method: 'POST', path: '/dev/jobs/deadline-reminders' },
  { method: 'POST', path: '/dev/jobs/overdue-reminders' },
  { method: 'POST', path: '/dev/jobs/vehicle-document-alerts' },
  { method: 'POST', path: '/dev/jobs/instructor-licence-alerts' },
  { method: 'POST', path: '/dev/jobs/account-deletion' },
  {
    path: '/dev/outbox?limit=500',
    note: 'every SMS text',
    waitMs: 1500, // delivery runs right after commit in both backends; let it finish
    pick: (j) => j.map((m) => ({ phone: m.phone, kind: m.kind, template: m.template, locale: m.locale, status: m.status, note: m.note, text: m.text })).sort((a, b) => (a.template + a.phone + a.text).localeCompare(b.template + b.phone + b.text)),
  },
];
