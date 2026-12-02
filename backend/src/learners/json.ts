/** JSON shape of StudentRecord (null fields left out by the response writer). */
import type { StudentRecord } from './api.js';

export function learnerJson(r: StudentRecord) {
  return { id: r.id, userId: r.userId, name: r.name, nicMasked: r.nicMasked, dob: r.dob, phone: r.phone, email: r.email, language: r.language, gender: r.gender, town: r.town, guardian: r.guardian };
}
