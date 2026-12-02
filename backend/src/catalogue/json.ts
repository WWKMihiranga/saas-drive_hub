/** JSON shapes of the catalogue views (BigDecimal price as a JSON number). */
import { num } from '../shared/domain/domain.js';
import type { PackageView, ReviewView } from './api.js';

export function packageJson(p: PackageView) {
  return {
    id: p.id,
    schoolId: p.schoolId,
    cls: p.cls,
    categories: p.categories,
    name: p.name,
    transmission: p.transmission,
    lessons: p.lessons,
    theoryHours: p.theoryHours,
    durationWeeks: p.durationWeeks,
    price: num(p.price),
    instalments: p.instalments,
    trialVehicle: p.trialVehicle,
    popular: p.popular,
    visible: p.visible,
  };
}

export function reviewJson(r: ReviewView) {
  return { id: r.id, schoolId: r.schoolId, enrolmentId: r.enrolmentId, author: r.author, town: r.town, rating: r.rating, text: r.text, date: r.date, cls: r.cls };
}
