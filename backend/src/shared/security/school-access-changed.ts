import type { Role } from './current-user.js';

/**
 * A school gave or took away someone's sign-in for a role (staff added or removed, an instructor's
 * phone changed, a school approved). Published inside the change's transaction; the identity module
 * creates the account for the phone if needed and adds or removes the membership, so the person
 * signs in with the usual SMS code. Lives in shared so tenancy and instructors can publish it
 * without depending on identity.
 */
export class SchoolAccessChanged {
  constructor(
    readonly schoolId: string,
    readonly role: Role,
    /** mobile in E.164; the event is only published when there is one */
    readonly phoneE164: string,
    readonly name: string | null,
    /** set for INSTRUCTOR, else null */
    readonly instructorId: string | null,
    readonly granted: boolean,
  ) {}

  static grant(schoolId: string, role: Role, phoneE164: string, name: string | null, instructorId: string | null) {
    return new SchoolAccessChanged(schoolId, role, phoneE164, name, instructorId, true);
  }

  static revoke(schoolId: string, role: Role, phoneE164: string) {
    return new SchoolAccessChanged(schoolId, role, phoneE164, null, null, false);
  }
}
