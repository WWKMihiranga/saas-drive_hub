/** JSON shape of EnrolmentView (skills as an object in SKILL_KEYS order). */
import type { EnrolmentView } from './api.js';

export function enrolmentJson(e: EnrolmentView) {
  return { ...e };
}
