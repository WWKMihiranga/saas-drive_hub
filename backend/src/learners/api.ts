/**
 * Learners: a student is a platform-level person (one profile across every school they join).
 * Schools reach a student only through an enrolment, and see PII only while consent is granted.
 * Public API for other modules.
 */
import type { Instant, LocalDate } from '@js-joda/core';

export interface GuardianRecord {
  name: string;
  phone: string;
  relation: string;
}

/** A student as other modules see it. `nicMasked` is the only NIC form that leaves this module. */
export interface StudentRecord {
  id: string;
  userId: string | null;
  name: string;
  nicMasked: string | null;
  dob: LocalDate | null;
  phone: string;
  email: string | null;
  language: string;
  gender: string | null;
  town: string;
  guardian: GuardianRecord | null;
}

/** Shown in place of details a student no longer shares with a school (or after deletion). */
export const WITHHELD = 'Not shared';

/** What a school sees once the student withdrew consent: name and language only. */
export function withheld(r: StudentRecord): StudentRecord {
  return { id: r.id, userId: r.userId, name: r.name, nicMasked: WITHHELD, dob: null, phone: WITHHELD, email: null, language: r.language, gender: null, town: '', guardian: null };
}

/** Details collected at enrolment. `phone` is E.164; `nic` is the raw NIC (or null), `gender` may be null. */
export interface NewStudent {
  name: string;
  nic: string | null;
  dob: LocalDate | null;
  phone: string;
  email: string | null;
  language: string;
  gender: string | null;
  town: string | null;
  guardian: GuardianRecord | null;
  userId: string | null;
}

/**
 * Corrected details, from the school office (student file) or the student (profile). Null fields
 * stay as they are. `guardian` replaces the guardian; `removeGuardian` clears it.
 */
export interface StudentChanges {
  name: string | null;
  nic: string | null;
  dob: LocalDate | null;
  phone: string | null;
  language: string | null;
  gender: string | null;
  town: string | null;
  guardian: { name: string | null; phone: string | null; relation: string | null } | null;
  removeGuardian: boolean;
}

/** What a student may change themselves: name, language and home town. */
export function ownChanges(name: string | null, language: string | null, town: string | null): StudentChanges {
  return { name, nic: null, dob: null, phone: null, language, gender: null, town, guardian: null, removeGuardian: false };
}

/** Everything the learners module holds about one student ("Download my data"). Includes the full NIC. */
export interface PersonalData {
  id: string;
  name: string;
  nic: string | null;
  dob: LocalDate | null;
  phone: string;
  email: string | null;
  language: string;
  gender: string | null;
  town: string;
  guardian: GuardianRecord | null;
  consents: { schoolId: string; grantedAt: Instant; withdrawnAt: Instant | null }[];
  requests: { type: string; status: string; requestedAt: Instant; dueAt: Instant | null; completedAt: Instant | null }[];
}

export abstract class Learners {
  /**
   * The student with this phone number, or a new one. Existing profiles are reused (a person has one
   * profile across schools) and are not overwritten. If `userId` is set the profile is linked to it.
   */
  abstract findOrCreate(details: NewStudent): Promise<string>;
  /** The full record (the student themself, or code that never shows it to a school). */
  abstract byId(id: string): Promise<StudentRecord | null>;
  abstract byIds(ids: Iterable<string>): Promise<StudentRecord[]>;
  /** Students as a school may see them: details withheld where the student withdrew consent. */
  abstract forSchool(ids: Iterable<string>, schoolId: string): Promise<StudentRecord[]>;
  /** Locks the student row until the transaction ends (booking: one lesson at a time per student). */
  abstract lock(studentId: string): Promise<void>;
  /** Records that the student shares their details with the school (given on the enrolment form). */
  abstract grantConsent(studentId: string, schoolId: string): Promise<void>;
  /** Whether the student currently shares their details with the school (true if never asked). */
  abstract sharesWith(studentId: string, schoolId: string): Promise<boolean>;
  /** Current sharing choice per school the student has enrolled with. */
  abstract sharingOf(studentId: string): Promise<Map<string, boolean>>;
  /** Profile, consent history and privacy requests, with the full NIC, for the student's own export. */
  abstract personalData(studentId: string): Promise<PersonalData>;
  /** Logs a completed "Download my data" request. */
  abstract recordExport(studentId: string): Promise<void>;
  /** When a pending account deletion will run, if one was requested. */
  abstract deletionDue(studentId: string): Promise<Instant | null>;
  /** Applies corrected details (validated here; 400 with the field). */
  abstract update(studentId: string, changes: StudentChanges): Promise<StudentRecord>;
}
