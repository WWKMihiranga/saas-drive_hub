import type { Instant } from '@js-joda/core';
import { BaseEntity, baseProperties } from '../../shared/persistence/base-entity.js';
import { uuidv7 } from '../../shared/persistence/uuid.js';
import { isBlank, strip } from '../../shared/domain/domain.js';
import type { Grant, Role } from '../../shared/security/current-user.js';
import { defineEntity, Col } from '../../shared/persistence/entity.js';

export class UserAccount extends BaseEntity {
  phone: string | null = null;
  email: string | null = null;
  passwordHash: string | null = null;
  totpSecret: Buffer | null = null;
  displayName!: string;
  locale = 'si';
  status = 'active';
  lastLoginAt: Instant | null = null;

  /** A platform admin: signs in with email and password. */
  static admin(email: string, passwordHash: string, displayName: string): UserAccount {
    const u = new UserAccount();
    u.email = email;
    u.passwordHash = passwordHash;
    u.displayName = displayName;
    u.locale = 'en';
    return u;
  }

  static withPhone(phone: string, displayName: string): UserAccount {
    const u = new UserAccount();
    u.phone = phone;
    u.displayName = displayName;
    return u;
  }

  setLocale(locale: string) {
    if (['en', 'si', 'ta'].includes(locale)) this.locale = locale;
  }

  nameIfUnnamed(name: string | null) {
    if (name != null && !isBlank(name) && (this.displayName == null || this.displayName === this.phone)) this.displayName = strip(name);
  }

  /** Account deletion: no way to sign in, no personal details left. The phone can sign up again. */
  close() {
    this.phone = null;
    this.email = `deleted-${this.id}@deleted.invalid`;
    this.passwordHash = null;
    this.totpSecret = null;
    this.displayName = 'Deleted user';
    this.status = 'disabled';
  }

  isActive(): boolean {
    return this.status === 'active';
  }

  signedIn(at: Instant) {
    this.lastLoginAt = at;
  }
}

export const UserAccountSchema = defineEntity(UserAccount, 'userAccount', {
  ...baseProperties(),
  phone: Col.plain,
  email: Col.plain,
  passwordHash: Col.plain,
  totpSecret: Col.bytes,
  displayName: Col.plain,
  locale: Col.plain,
  status: Col.plain,
  lastLoginAt: Col.instant,
});

export class MembershipRow {
  id: string = uuidv7();
  userId!: string;
  role!: Role;
  schoolId: string | null = null;
  studentId: string | null = null;
  instructorId: string | null = null;
  createdAt!: Instant;

  private static make(userId: string, role: Role, now: Instant): MembershipRow {
    const m = new MembershipRow();
    m.userId = userId;
    m.role = role;
    m.createdAt = now;
    return m;
  }

  static student(userId: string, studentId: string, now: Instant) {
    const m = MembershipRow.make(userId, 'STUDENT', now);
    m.studentId = studentId;
    return m;
  }

  static admin(userId: string, now: Instant) {
    return MembershipRow.make(userId, 'PLATFORM_ADMIN', now);
  }

  static guardian(userId: string, studentId: string, now: Instant) {
    const m = MembershipRow.make(userId, 'GUARDIAN', now);
    m.studentId = studentId;
    return m;
  }

  static school(userId: string, role: Role, schoolId: string, instructorId: string | null, now: Instant) {
    const m = MembershipRow.make(userId, role, now);
    m.schoolId = schoolId;
    m.instructorId = instructorId;
    return m;
  }

  linkInstructor(instructorId: string | null) {
    this.instructorId = instructorId;
  }

  toGrant(): Grant {
    return { role: this.role, schoolId: this.schoolId, studentId: this.studentId, instructorId: this.instructorId };
  }
}

export const MembershipSchema = defineEntity(MembershipRow, 'membership', {
  id: { ...Col.plain, primary: true },
  userId: Col.plain,
  role: Col.plain,
  schoolId: Col.plain,
  studentId: Col.plain,
  instructorId: Col.plain,
  createdAt: Col.instant,
});

export class OtpChallenge {
  id: string = uuidv7();
  phone!: string;
  purpose!: string;
  codeHash!: string;
  attempts = 0;
  expiresAt!: Instant;
  consumedAt: Instant | null = null;
  requestedIp: string | null = null;
  createdAt!: Instant;

  static create(phone: string, purpose: string, codeHash: string, now: Instant, expiresAt: Instant, ip: string | null): OtpChallenge {
    const c = new OtpChallenge();
    c.phone = phone;
    c.purpose = purpose;
    c.codeHash = codeHash;
    c.createdAt = now;
    c.expiresAt = expiresAt;
    c.requestedIp = ip;
    return c;
  }

  usable(now: Instant, maxAttempts: number): boolean {
    return this.consumedAt == null && now.isBefore(this.expiresAt) && this.attempts < maxAttempts;
  }

  failedAttempt() {
    this.attempts++;
  }

  consume(now: Instant) {
    this.consumedAt = now;
  }
}

export const OtpChallengeSchema = defineEntity(OtpChallenge, 'otpChallenge', {
  id: { ...Col.plain, primary: true },
  phone: Col.plain,
  purpose: Col.plain,
  codeHash: Col.plain,
  attempts: Col.plain,
  expiresAt: Col.instant,
  consumedAt: Col.instant,
  requestedIp: Col.plain,
  createdAt: Col.instant,
});

/** Opaque, rotating refresh token. Only its SHA-256 is stored. */
export class RefreshToken {
  id: string = uuidv7();
  userId!: string;
  tokenHash!: string;
  familyId!: string;
  device: string | null = null;
  expiresAt!: Instant;
  revokedAt: Instant | null = null;
  createdAt!: Instant;

  static create(userId: string, tokenHash: string, familyId: string, device: string | null, now: Instant, expiresAt: Instant): RefreshToken {
    const t = new RefreshToken();
    t.userId = userId;
    t.tokenHash = tokenHash;
    t.familyId = familyId;
    t.device = device;
    t.createdAt = now;
    t.expiresAt = expiresAt;
    return t;
  }

  active(now: Instant): boolean {
    return this.revokedAt == null && now.isBefore(this.expiresAt);
  }

  revoked(): boolean {
    return this.revokedAt != null;
  }

  revoke(now: Instant) {
    if (this.revokedAt == null) this.revokedAt = now;
  }
}

export const RefreshTokenSchema = defineEntity(RefreshToken, 'refreshToken', {
  id: { ...Col.plain, primary: true },
  userId: Col.plain,
  tokenHash: Col.plain,
  familyId: Col.plain,
  device: Col.plain,
  expiresAt: Col.instant,
  revokedAt: Col.instant,
  createdAt: Col.instant,
});
