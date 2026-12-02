/** JSON shapes of the instructor views (BigDecimal rating as a JSON number). */
import { num } from '../shared/domain/domain.js';
import type { InstructorView } from './api.js';

export function instructorJson(i: InstructorView) {
  return {
    id: i.id,
    schoolId: i.schoolId,
    branchId: i.branchId,
    name: i.name,
    gender: i.gender,
    languages: i.languages,
    classes: i.classes,
    licenceNo: i.licenceNo,
    licenceExpiry: i.licenceExpiry,
    rating: num(i.rating),
    years: i.years,
    phone: i.phone,
    active: i.active,
  };
}
