import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Instant } from '@js-joda/core';
import { Db } from '../../shared/persistence/db.js';
import { dbValue } from '../../shared/persistence/entity.js';
import { AppClock } from '../../shared/time/time.js';
import { Events } from '../../shared/events.js';
import { CONFIG } from '../../shared/config/token.js';
import type { AppConfig } from '../../shared/config/config.js';
import { JwtKeys } from '../../shared/security/jwt.js';
import { TooManyRequestsException, UnauthorizedException } from '../../shared/error/errors.js';
import type { Grant } from '../../shared/security/current-user.js';
import { SchoolAccessChanged } from '../../shared/security/school-access-changed.js';
import { uuid4 } from '../../shared/persistence/uuid.js';
import { PasswordEncoder } from '../../shared/security/password.js';
import { Notifier, Sms } from '../../notifications/api.js';
import { Memberships, PhoneVerified } from '../api.js';
import { MembershipRow, OtpChallenge, RefreshToken, UserAccount, MembershipSchema, OtpChallengeSchema, RefreshTokenSchema, UserAccountSchema } from './entities.js';


export const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

/**
 * Six-digit SMS codes. Stored as HMAC-SHA256 (never in clear), valid for 5 minutes, 5 attempts,
 * at most 3 requests per phone per 10 minutes. With drivehub.auth.otp.fixed-code set (local only)
 * the code is always that value; the SMS is still "sent" through the log gateway.
 */
@Injectable()
export class OtpService {
  private readonly hmacKey: Buffer;

  constructor(
    private readonly db: Db,
    private readonly sms: Notifier,
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly clock: AppClock,
  ) {
    this.hmacKey = Buffer.from('otp:' + config.auth.jwtSecret, 'utf8');
  }

  async request(phone: string, purpose: string, locale: string, ip: string | null): Promise<number> {
    return this.db.tx(async () => {
      const now = this.clock.instant();
      const otp = this.config.auth.otp;
      const recent = await this.db.repo(OtpChallengeSchema).count({ where: { phone, createdAt: { gt: dbValue.instant(now.minus(otp.window)) } } });
      if (recent >= otp.maxPerWindow) {
        throw new TooManyRequestsException('otp-rate-limited', 'Too many codes requested. Try again in a few minutes.', otp.window.seconds());
      }
      const code = otp.fixedCode && otp.fixedCode.trim() !== '' ? otp.fixedCode : String(randomInt(1_000_000)).padStart(6, '0');
      this.db.persist(OtpChallenge.create(phone, purpose, this.hash(phone, code), now, now.plus(otp.ttl), ip));
      await this.sms.sms(Sms.to(phone, 'auth.otp').withLocale(locale).param('code', code).param('minutes', otp.ttl.toMinutes()));
      return otp.ttl.seconds();
    });
  }

  /** Consumes the latest code for this phone, or throws 401. Wrong attempts are counted. */
  async verify(phone: string, code: string): Promise<void> {
    await this.db.tx(
      async () => {
        const now = this.clock.instant();
        const latest = await this.db.repo(OtpChallengeSchema).findFirst({ where: { phone }, orderBy: [{ createdAt: 'desc' }] });
        if (!latest || !latest.usable(now, this.config.auth.otp.maxAttempts)) {
          throw new UnauthorizedException('otp-expired', 'That code has expired. Request a new one.');
        }
        const a = Buffer.from(latest.codeHash, 'utf8');
        const b = Buffer.from(this.hash(phone, code), 'utf8');
        if (a.length !== b.length || !timingSafeEqual(a, b)) {
          latest.failedAttempt();
          throw new UnauthorizedException('otp-invalid', "That code doesn't match.");
        }
        latest.consume(now);
      },
      { noRollbackFor: [UnauthorizedException] },
    );
  }

  private hash(phone: string, code: string): string {
    return createHmac('sha256', this.hmacKey).update(phone + ':' + code, 'utf8').digest('hex');
  }
}

export interface Issued {
  userId: string;
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Instant;
}

/**
 * Access tokens: JWT, 15 minutes, grants re-read from the database on every issue.
 * Refresh tokens: opaque, 30 days, rotated on every use; presenting an already-rotated token
 * revokes its whole family (stolen-token detection).
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly db: Db,
    private readonly keys: JwtKeys,
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly clock: AppClock,
  ) {}

  /** Revokes a valid refresh token so a successor can be issued in the same family. */
  async rotate(presented: string): Promise<{ userId: string; familyId: string }> {
    return this.db.tx(
      async () => {
        const now = this.clock.instant();
        const token = await this.db.repo(RefreshTokenSchema).findFirst({ where: { tokenHash: sha256(presented) } });
        if (!token) throw new UnauthorizedException('session-expired', 'Your session has ended. Sign in again.');
        if (token.revoked()) {
          await this.revokeFamily(token.familyId, now); // reuse of a rotated token
          throw new UnauthorizedException('session-expired', 'Your session has ended. Sign in again.');
        }
        if (!token.active(now)) throw new UnauthorizedException('session-expired', 'Your session has ended. Sign in again.');
        token.revoke(now);
        return { userId: token.userId, familyId: token.familyId };
      },
      { noRollbackFor: [UnauthorizedException] },
    );
  }

  async issue(user: UserAccount, family: string = uuid4(), device: string | null = null): Promise<Issued> {
    return this.db.tx(async () => {
      const now = this.clock.instant();
      const grants = (await this.db.repo(MembershipSchema).findMany({ where: { userId: user.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })).map((m) => claim(m.toGrant()));
      const ttl = this.config.auth.accessTokenTtl;
      const access = await this.keys.sign({
        sub: user.id,
        iat: now.epochSecond(),
        exp: now.plus(ttl).epochSecond(),
        name: user.displayName,
        grants,
      });
      const refresh = randomBytes(32).toString('base64url');
      const refreshExpires = now.plus(this.config.auth.refreshTokenTtl);
      this.db.persist(RefreshToken.create(user.id, sha256(refresh), family, device, now, refreshExpires));
      return { userId: user.id, accessToken: access, expiresIn: ttl.seconds(), refreshToken: refresh, refreshExpiresAt: refreshExpires };
    });
  }

  async revoke(presented: string): Promise<void> {
    await this.db.tx(async () => {
      const t = await this.db.repo(RefreshTokenSchema).findFirst({ where: { tokenHash: sha256(presented) } });
      if (t) await this.revokeFamily(t.familyId, this.clock.instant());
    });
  }

  /** update RefreshToken t set t.revokedAt = :now where t.familyId = :family and t.revokedAt is null */
  async revokeFamily(family: string, now: Instant): Promise<number> {
    return this.db.update('UPDATE refresh_token SET revoked_at = ? WHERE family_id = ?::uuid AND revoked_at IS NULL', [now, family]);
  }

  async revokeAllOf(userId: string, now: Instant): Promise<number> {
    return this.db.update('UPDATE refresh_token SET revoked_at = ? WHERE user_id = ?::uuid AND revoked_at IS NULL', [now, userId]);
  }
}

function claim(g: Grant): Record<string, string> {
  const m: Record<string, string> = { role: g.role };
  if (g.schoolId != null) m.schoolId = g.schoolId;
  if (g.studentId != null) m.studentId = g.studentId;
  if (g.instructorId != null) m.instructorId = g.instructorId;
  return m;
}

@Injectable()
export class IdentityService extends Memberships implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly passwords: PasswordEncoder,
    private readonly events: Events,
    private readonly clock: AppClock,
  ) {
    super();
  }

  onModuleInit() {
    this.events.on(SchoolAccessChanged, (e) => this.onSchoolAccessChanged(e));
  }

  async findByPhone(phone: string): Promise<UserAccount | null> {
    return this.db.tx(async () => this.db.repo(UserAccountSchema).findFirst({ where: { phone } }));
  }

  /** Verifies the code, finds or creates the account, lets other modules link records, issues tokens. */
  async signInWithOtp(phone: string, code: string, device: string | null): Promise<Issued> {
    return this.db.tx(
      async () => {
        await this.otp.verify(phone, code);
        const user = (await this.db.repo(UserAccountSchema).findFirst({ where: { phone } })) ?? this.db.persist(UserAccount.withPhone(phone, phone));
        if (!user.isActive()) throw new UnauthorizedException('account-disabled', 'This account is disabled.');
        await this.events.publish(new PhoneVerified(user.id, phone));
        user.signedIn(this.clock.instant());
        return this.tokens.issue(user, uuid4(), device);
      },
      { noRollbackFor: [UnauthorizedException] },
    );
  }

  async signInWithPassword(email: string, password: string, device: string | null): Promise<Issued> {
    return this.db.tx(async () => {
      const found = await this.db.repo(UserAccountSchema).findFirst({ where: { email } });
      const user = found && found.passwordHash != null && this.passwords.matches(password, found.passwordHash) && found.isActive() ? found : null;
      if (!user) throw new UnauthorizedException('bad-credentials', 'Email or password is wrong.');
      user.signedIn(this.clock.instant());
      return this.tokens.issue(user, uuid4(), device);
    });
  }

  async refresh(refreshToken: string, device: string | null): Promise<Issued> {
    return this.db.tx(
      async () => {
        const rotated = await this.tokens.rotate(refreshToken);
        const user = await this.user(rotated.userId);
        if (!user.isActive()) throw new UnauthorizedException('account-disabled', 'This account is disabled.');
        return this.tokens.issue(user, rotated.familyId, device);
      },
      { noRollbackFor: [UnauthorizedException] },
    );
  }

  async signOut(refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
  }

  async user(id: string): Promise<UserAccount> {
    return this.db.tx(async () => {
      const u = await this.db.repo(UserAccountSchema).findUnique(id);
      if (!u) throw new UnauthorizedException('session-expired', 'Sign in again.');
      return u;
    });
  }

  async grantsOf(userId: string): Promise<Grant[]> {
    return this.db.tx(async () => (await this.db.repo(MembershipSchema).findMany({ where: { userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })).map((m) => m.toGrant()), { readOnly: true });
  }

  async grantStudent(userId: string, studentId: string): Promise<void> {
    await this.db.tx(async () => {
      if ((await this.db.repo(MembershipSchema).count({ where: { userId, role: 'STUDENT' } })) === 0) {
        this.db.persist(MembershipRow.student(userId, studentId, this.clock.instant()));
      }
    });
  }

  async userForPhone(phoneE164: string, displayName: string): Promise<string> {
    return this.db.tx(async () => ((await this.db.repo(UserAccountSchema).findFirst({ where: { phone: phoneE164 } })) ?? this.db.persist(UserAccount.withPhone(phoneE164, displayName))).id);
  }

  async phoneOf(userId: string): Promise<string | null> {
    return this.db.tx(async () => (await this.db.repo(UserAccountSchema).findUnique(userId))?.phone ?? null, { readOnly: true });
  }

  async nameIfUnnamed(userId: string, displayName: string | null): Promise<void> {
    await this.db.tx(async () => {
      (await this.db.repo(UserAccountSchema).findUnique(userId))?.nameIfUnnamed(displayName);
    });
  }

  async closeAccount(userId: string): Promise<void> {
    await this.db.tx(async () => {
      const u = await this.db.repo(UserAccountSchema).findUnique(userId);
      if (!u) return;
      await this.tokens.revokeAllOf(userId, this.clock.instant());
      await this.db.update('DELETE FROM membership WHERE user_id = ?::uuid', [userId]);
      u.close();
    });
  }

  /**
   * A school added, changed or removed someone (staff, instructor, an approved school's owner).
   * Synchronous and in the caller's transaction, so a failure rolls the school's change back. Grants
   * are read again on every token refresh, so a removed role ends within the access-token lifetime.
   */
  async onSchoolAccessChanged(e: SchoolAccessChanged): Promise<void> {
    await this.db.tx(async () => {
      if (e.granted) {
        const user = await this.userForPhone(e.phoneE164, e.name!);
        await this.nameIfUnnamed(user, e.name);
        const existing = await this.db.repo(MembershipSchema).findFirst({ where: { userId: user, role: e.role, schoolId: e.schoolId } });
        if (existing) existing.linkInstructor(e.instructorId);
        else this.db.persist(MembershipRow.school(user, e.role, e.schoolId, e.instructorId, this.clock.instant()));
      } else {
        const u = await this.db.repo(UserAccountSchema).findFirst({ where: { phone: e.phoneE164 } });
        const m = u ? await this.db.repo(MembershipSchema).findFirst({ where: { userId: u.id, role: e.role, schoolId: e.schoolId } }) : null;
        if (m) this.db.remove(m);
      }
    });
  }

  async grantGuardian(phoneE164: string, name: string, studentId: string): Promise<void> {
    await this.db.tx(async () => {
      const user = await this.userForPhone(phoneE164, name);
      await this.nameIfUnnamed(user, name);
      if (!(await this.db.repo(MembershipSchema).findFirst({ where: { userId: user, role: 'GUARDIAN' } }))) {
        this.db.persist(MembershipRow.guardian(user, studentId, this.clock.instant()));
      }
    });
  }

  async revokeGuardian(phoneE164: string, studentId: string): Promise<void> {
    await this.db.tx(async () => {
      const u = await this.db.repo(UserAccountSchema).findFirst({ where: { phone: phoneE164 } });
      const m = u ? await this.db.repo(MembershipSchema).findFirst({ where: { userId: u.id, role: 'GUARDIAN' } }) : null;
      if (m && m.studentId === studentId) this.db.remove(m);
    });
  }

  async setLocale(userId: string, locale: string): Promise<void> {
    await this.db.tx(async () => {
      (await this.db.repo(UserAccountSchema).findUnique(userId))?.setLocale(locale);
    });
  }

  async userIdForPhone(phoneE164: string): Promise<string | null> {
    return this.db.tx(async () => (await this.db.repo(UserAccountSchema).findFirst({ where: { phone: phoneE164 } }))?.id ?? null, { readOnly: true });
  }
}

export { PasswordEncoder };
