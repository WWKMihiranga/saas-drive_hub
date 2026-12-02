/** Expiry alerts to a school's owners (instructor licences, vehicle documents). */
import { ChronoUnit, type LocalDate } from '@js-joda/core';
import { PhoneNumbers } from '../shared/domain/domain.js';
import { Thresholds } from '../shared/jobs/jobs.js';
import type { SchoolDirectory } from '../tenancy/api.js';
import { Notifier, Sms } from './api.js';

/** The school's owners' mobiles (E.164), distinct, in roster order. */
export async function ownerPhones(schools: SchoolDirectory, schoolId: string): Promise<string[]> {
  const out: string[] = [];
  for (const s of await schools.staffOf(schoolId)) {
    if (s.role !== 'owner') continue;
    const m = PhoneNumbers.normalizeMobile(s.phone);
    if (m !== null && !out.includes(m)) out.push(m);
  }
  return out;
}

/**
 * Queues one alert per owner; the step (30/14/3 days, or "expired") makes it go once per expiry date.
 * The school's in-app notifications get it once (not once per owner), even with no owner mobile.
 */
export async function alert(
  notifier: Notifier,
  owners: string[],
  school: { id: string; name: string },
  template: string,
  expiry: LocalDate,
  today: LocalDate,
  key: string,
  steps: number[],
  params: (m: Sms) => Sms,
): Promise<number> {
  const days = today.until(expiry, ChronoUnit.DAYS);
  let step: string;
  if (days < 0) {
    if (days < -30) return 0; // long expired: the dashboard shows it; no more SMS
    step = 'expired';
    template = template + '.expired';
  } else {
    const s = Thresholds.step(days, ...steps);
    if (s === null) return 0;
    step = String(s);
  }
  const vehicle = template.startsWith('alert.vehicle');
  const sample = params(Sms.to('-', template)).param('school', school.name).param('date', expiry).param('days', days);
  await notifier.notice({
    audience: 'school',
    ownerId: school.id,
    kind: vehicle ? 'vehicle' : 'instructor',
    tone: step === 'expired' ? 'error' : 'warning',
    title: 'notice.' + template,
    template,
    params: sample.params,
    locale: 'en',
    dedupeKey: `notice:${key}:${expiry.toString()}:${step}`,
  });
  let n = 0;
  for (const phone of owners) {
    const m = params(Sms.to(phone, template))
      .param('school', school.name)
      .param('date', expiry)
      .param('days', days)
      .school(school.id)
      .withKind('STAFF')
      .dedupe(`${key}:${expiry.toString()}:${step}:${phone}`);
    if ((await notifier.sms(m)) === 'QUEUED') n++;
  }
  return n;
}
