/** JSON shapes of the tenancy views (BigDecimal fields as JSON numbers, DayOfWeek as its name). */
import { num } from '../shared/domain/domain.js';
import type { BranchView, SchoolSettingsView } from './api.js';

export function branchJson(b: BranchView) {
  return { id: b.id, schoolId: b.schoolId, name: b.name, address: b.address, town: b.town, lat: num(b.lat), lon: num(b.lon), hours: b.hours };
}

export function settingsJson(s: SchoolSettingsView) {
  return {
    cancelCutoffHours: s.cancelCutoffHours,
    depositPercent: s.depositPercent,
    depositRoundTo: num(s.depositRoundTo),
    bookingBalanceLimit: num(s.bookingBalanceLimit),
    lessonMinutes: s.lessonMinutes,
    closedDays: s.closedDays.map((d) => d.name()),
    maxInstalments: s.maxInstalments,
  };
}
