/**
 * Identity: user accounts, sign-in (SMS one-time codes; password for platform admins), access and
 * refresh tokens, and memberships (what a user may act as). Public API for other modules.
 */

/** Lets other modules grant roles to users (e.g. learners grants STUDENT when a profile is linked). */
export abstract class Memberships {
  /** Idempotent: does nothing if the user already has a STUDENT membership. */
  abstract grantStudent(userId: string, studentId: string): Promise<void>;
  /** The user account for a phone number (E.164), creating it if needed. */
  abstract userForPhone(phoneE164: string, displayName: string): Promise<string>;
  abstract userIdForPhone(phoneE164: string): Promise<string | null>;
  /** The verified phone (E.164) of an account. */
  abstract phoneOf(userId: string): Promise<string | null>;
  /**
   * Account deletion: signs the user out everywhere (refresh tokens revoked; access tokens lapse
   * within 15 minutes), removes their roles and personal details. The phone can register again.
   */
  abstract closeAccount(userId: string): Promise<void>;
  /** Replaces a placeholder display name (the phone number) with a real one. */
  abstract nameIfUnnamed(userId: string, displayName: string | null): Promise<void>;
  /** A student's guardian can sign in with their phone and follow the student's progress, read-only. */
  abstract grantGuardian(phoneE164: string, name: string, studentId: string): Promise<void>;
  abstract revokeGuardian(phoneE164: string, studentId: string): Promise<void>;
  /** The app language the user chose (en, si, ta). */
  abstract setLocale(userId: string, locale: string): Promise<void>;
}

/**
 * Published (synchronously, inside the sign-in transaction) after a user proves they own a phone
 * number. Listeners may link records to the user (e.g. a walk-in student claiming their account)
 * and add memberships; the access token issued right after includes them.
 */
export class PhoneVerified {
  constructor(
    readonly userId: string,
    readonly phone: string,
  ) {}
}
