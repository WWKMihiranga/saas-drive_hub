import { ForbiddenException } from '../error/errors.js';

/** What a membership lets a user act as. Stored in `membership.role`. */
export type Role = 'STUDENT' | 'GUARDIAN' | 'SCHOOL_OWNER' | 'FRONT_DESK' | 'ACCOUNTANT' | 'INSTRUCTOR' | 'PLATFORM_ADMIN';

export const ROLES: readonly Role[] = ['STUDENT', 'GUARDIAN', 'SCHOOL_OWNER', 'FRONT_DESK', 'ACCOUNTANT', 'INSTRUCTOR', 'PLATFORM_ADMIN'];

export const Roles = {
  /** Roles that work inside one school (membership has a school_id). */
  SCHOOL_STAFF: new Set<Role>(['SCHOOL_OWNER', 'FRONT_DESK', 'ACCOUNTANT', 'INSTRUCTOR']),
  /** Staff who run the front office (calendar, enrolments, payments). */
  OFFICE: new Set<Role>(['SCHOOL_OWNER', 'FRONT_DESK', 'ACCOUNTANT']),
  /** Staff who see what the school spends: expenses, pay terms and salaries. */
  MONEY: new Set<Role>(['SCHOOL_OWNER', 'ACCOUNTANT']),
};

/** One membership, as carried in the access token. Unused ids are null. */
export interface Grant {
  role: Role;
  schoolId: string | null;
  studentId: string | null;
  instructorId: string | null;
}

/**
 * The signed-in caller, built from the access token. Services take it as a parameter and use the
 * `require*` methods, so every tenant check happens on the server from the token, never from ids
 * in the request body.
 */
export class CurrentUser {
  constructor(
    readonly userId: string,
    readonly name: string | null,
    readonly grants: readonly Grant[],
  ) {}

  has(role: Role): boolean {
    return this.grants.some((g) => g.role === role);
  }

  /** The caller's student profile; 403 if they have none. */
  requireStudent(): string {
    const id = this.studentId();
    if (id === null) throw new ForbiddenException('This needs a student account.');
    return id;
  }

  /** Whose student app the caller may view: their own profile, else the child they are guardian of. */
  requireStudentOrGuardian(): string {
    const own = this.studentId();
    if (own !== null) return own;
    const g = this.grants.find((x) => x.role === 'GUARDIAN');
    if (!g || g.studentId === null) throw new ForbiddenException('This needs a student or guardian account.');
    return g.studentId;
  }

  /** Optional.map(Grant::studentId) semantics: the first STUDENT grant's student id (may be null). */
  studentId(): string | null {
    const g = this.grants.find((x) => x.role === 'STUDENT');
    return g ? g.studentId : null;
  }

  /** Asserts the caller works at `schoolId` in one of `roles`; 403 otherwise. */
  /** Whether the caller has one of these roles at this school. */
  canAt(schoolId: string, roles: ReadonlySet<Role>): boolean {
    return this.grants.some((g) => schoolId === g.schoolId && roles.has(g.role));
  }

  requireSchool(schoolId: string, roles: ReadonlySet<Role>): void {
    const ok = this.canAt(schoolId, roles);
    if (!ok) throw new ForbiddenException("You don't have access to this school.");
  }

  /** The caller's instructor grant (first one if they teach at several schools); 403 if none. */
  requireInstructor(): Grant {
    const g = this.grants.find((x) => x.role === 'INSTRUCTOR');
    if (!g) throw new ForbiddenException('This needs an instructor account.');
    return g;
  }

  requireAdmin(): void {
    if (!this.has('PLATFORM_ADMIN')) throw new ForbiddenException('This needs a platform admin account.');
  }
}
