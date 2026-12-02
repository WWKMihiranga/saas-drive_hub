import { Controller, Delete, Get, HttpCode, Inject, Req, Res } from '@nestjs/common';
import { Post } from '../../shared/web/routing.js';
import type { Request, Response } from 'express';
import { Duration, type Instant } from '@js-joda/core';
import { Db } from '../../shared/persistence/db.js';
import { AppClock } from '../../shared/time/time.js';
import { AuditTrail } from '../../shared/audit/audit-trail.js';
import { CONFIG } from '../../shared/config/token.js';
import type { AppConfig } from '../../shared/config/config.js';
import { ConflictException, InvalidParameterException, NotFoundException, UnauthorizedException } from '../../shared/error/errors.js';
import { currentUser } from '../../shared/web/http.js';
import { F, pathUuid, readBody, V, validate } from '../../shared/web/input.js';
import { remoteAddr } from '../../shared/web/rate-limit.js';
import { PhoneNumbers, strip } from '../../shared/domain/domain.js';
import { IdentityService, PasswordEncoder, TokenService, OtpService, type Issued } from './services.js';
import { MembershipRow, UserAccount, MembershipSchema, UserAccountSchema } from './entities.js';

export const REFRESH_COOKIE = 'dh_refresh';
const COOKIE_PATH = '/api/v1/auth';

/**
 * Sign-in. The access token is returned in the body (the frontend keeps it in memory); the refresh
 * token is an HttpOnly cookie scoped to /api/v1/auth, so scripts can't read it and it is only sent
 * to these endpoints.
 */
@Controller()
export class AuthController {
  constructor(
    private readonly identity: IdentityService,
    private readonly otp: OtpService,
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly clock: AppClock,
  ) {}

  /** Send a 6-digit sign-in code by SMS */
  @Post('auth/otp/request')
  @HttpCode(202)
  async requestOtp(@Req() req: Request) {
    const body = readBody(req, { phone: F.string(), purpose: F.string() });
    validate(body, { phone: [V.notBlank()], purpose: [V.pattern('login|enrol|claim')] });
    const phone = mobile(body.phone!);
    const ttl = await this.otp.request(phone, body.purpose ?? 'login', 'en', remoteAddr(req));
    return { phone: PhoneNumbers.display(phone), expiresInSeconds: ttl };
  }

  /** Verify the code and sign in (creates the account on first sign-in) */
  @Post('auth/otp/verify')
  async verifyOtp(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const body = readBody(req, { phone: F.string(), code: F.string() });
    validate(body, { phone: [V.notBlank()], code: [V.notBlank(), V.pattern('\\d{6}', 'Enter the 6-digit code.')] });
    const issued = await this.identity.signInWithOtp(mobile(body.phone!), body.code!, device(req));
    return this.session(issued, res);
  }

  /** Platform admins: sign in with email and password */
  @Post('auth/password')
  async password(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const body = readBody(req, { email: F.string(), password: F.string() });
    validate(body, { email: [V.notBlank(), V.email()], password: [V.notBlank()] });
    return this.session(await this.identity.signInWithPassword(strip(body.email!), body.password!, device(req)), res);
  }

  /** New access token from the refresh cookie (rotates the cookie) */
  @Post('auth/refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refresh = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (refresh == null || refresh.trim() === '') throw new UnauthorizedException('session-expired', 'Sign in to continue.');
    try {
      return await this.session(await this.identity.refresh(refresh, device(req)), res);
    } catch (e) {
      if (e instanceof UnauthorizedException) {
        res.status(401);
        res.setHeader('Set-Cookie', this.clearCookie());
        return undefined;
      }
      throw e;
    }
  }

  /** Sign out: revokes the refresh token family and clears the cookie */
  @Post('auth/logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refresh = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (refresh != null && refresh.trim() !== '') await this.identity.signOut(refresh);
    res.setHeader('Set-Cookie', this.clearCookie());
  }

  /** Who am I: account and memberships */
  @Get('auth/me')
  async me() {
    return this.meOf(currentUser().userId);
  }

  private async meOf(userId: string) {
    const u = await this.identity.user(userId);
    return { id: u.id, name: u.displayName, phone: PhoneNumbers.display(u.phone), email: u.email, locale: u.locale, grants: await this.identity.grantsOf(userId) };
  }

  private async session(issued: Issued, res: Response) {
    const maxAge = Duration.between(this.clock.instant(), issued.refreshExpiresAt);
    res.setHeader('Set-Cookie', cookie(REFRESH_COOKIE, issued.refreshToken, maxAge, this.config.auth.cookieSecure));
    res.setHeader('Cache-Control', 'no-store');
    return { accessToken: issued.accessToken, tokenType: 'Bearer', expiresIn: issued.expiresIn, user: await this.meOf(issued.userId) };
  }

  private clearCookie(): string {
    return cookie(REFRESH_COOKIE, '', Duration.ZERO, this.config.auth.cookieSecure);
  }
}

/** Spring's ResponseCookie#toString: name=value; Path; Max-Age; Expires; Secure; HttpOnly; SameSite. */
function cookie(name: string, value: string, maxAge: Duration, secure: boolean): string {
  const seconds = maxAge.seconds();
  const expires = seconds > 0 ? new Date(Date.now() + maxAge.toMillis()) : new Date(0);
  let s = `${name}=${value}; Path=${COOKIE_PATH}; Max-Age=${seconds}; Expires=${expires.toUTCString()}`;
  if (secure) s += '; Secure';
  s += '; HttpOnly; SameSite=Lax';
  return s;
}

function mobile(input: string): string {
  const m = PhoneNumbers.normalizeMobile(input);
  if (m === null) throw new InvalidParameterException('phone', 'Enter a Sri Lankan mobile number, e.g. 077 123 4567.');
  return m;
}

function device(req: Request): string | null {
  const ua = req.headers['user-agent'];
  return ua == null ? null : ua.substring(0, Math.min(120, ua.length));
}

/** Admin passwords: at least 12 characters (they can change any school's status). */
const MIN_PASSWORD = 12;

/** Admin "Team" page: the platform admins, adding and removing one, and changing your own password. */
@Controller()
export class AdminAccountsController {
  constructor(
    private readonly db: Db,
    private readonly passwords: PasswordEncoder,
    private readonly tokens: TokenService,
    private readonly audit: AuditTrail,
    private readonly clock: AppClock,
  ) {}

  /** Platform admins */
  @Get('admin/admins')
  async list() {
    const user = currentUser();
    user.requireAdmin();
    return this.db.tx(
      async () => {
        const admins = await this.db.repo(MembershipSchema).findMany({ where: { role: 'PLATFORM_ADMIN' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
        const out: { id: string; name: string; email: string | null; lastLoginAt: Instant | null; you: boolean }[] = [];
        for (const m of admins) {
          const u = await this.db.repo(UserAccountSchema).findUnique(m.userId);
          if (u) out.push({ id: u.id, name: u.displayName, email: u.email, lastLoginAt: u.lastLoginAt, you: u.id === user.userId });
        }
        return out;
      },
      { readOnly: true },
    );
  }

  /** Add a platform admin with a first password (they should change it) */
  @Post('admin/admins')
  @HttpCode(201)
  async add(@Req() req: Request) {
    const b = readBody(req, { name: F.string(), email: F.string(), password: F.string() });
    const user = currentUser();
    user.requireAdmin();
    return this.db.tx(async () => {
      const name = b.name == null ? '' : strip(b.name);
      if (name === '' || name.length > 120) throw new InvalidParameterException('name', 'Enter their name.');
      const email = b.email == null ? '' : strip(b.email).toLowerCase();
      if (!/^[^@ \t\n\x0B\f\r]+@[^@ \t\n\x0B\f\r]+\.[^@ \t\n\x0B\f\r]+$/.test(email) || email.length > 254) throw new InvalidParameterException('email', 'Enter their work email.');
      checkPassword('password', b.password);
      if (await this.db.repo(UserAccountSchema).findFirst({ where: { email } })) throw new ConflictException('email-in-use', `${email} already has an account.`);
      const u = this.db.persist(UserAccount.admin(email, this.passwords.encode(b.password!), name));
      this.db.persist(MembershipRow.admin(u.id, this.clock.instant()));
      await this.audit.record('admin.add', 'user', u.id, null, { email });
      return { id: u.id, name, email, lastLoginAt: null, you: false };
    });
  }

  /** Remove a platform admin (not yourself; one always remains) */
  @Delete('admin/admins/:userId')
  @HttpCode(204)
  async remove(@Req() req: Request) {
    const userId = pathUuid(req, 'userId');
    const user = currentUser();
    user.requireAdmin();
    await this.db.tx(async () => {
      if (userId === user.userId) throw new ConflictException('remove-self', "You can't remove yourself. Ask another admin.");
      const admins = await this.db.repo(MembershipSchema).findMany({ where: { role: 'PLATFORM_ADMIN' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
      const m = admins.find((x) => x.userId === userId);
      if (!m) throw new NotFoundException('admin', userId);
      this.db.remove(m);
      await this.tokens.revokeAllOf(userId, this.clock.instant());
      await this.audit.record('admin.remove', 'user', userId, null, {});
    });
  }

  /** Change my password (platform admins) */
  @Post('auth/password/change')
  @HttpCode(204)
  async changePassword(@Req() req: Request) {
    const b = readBody(req, { current: F.string(), next: F.string() });
    const user = currentUser();
    user.requireAdmin();
    await this.db.tx(async () => {
      const u = await this.db.repo(UserAccountSchema).findUnique(user.userId);
      if (!u) throw new UnauthorizedException('session-expired', 'Sign in again.');
      if (b.current == null || u.passwordHash == null || !this.passwords.matches(b.current, u.passwordHash)) {
        throw new InvalidParameterException('current', 'Your current password is wrong.');
      }
      checkPassword('next', b.next);
      u.passwordHash = this.passwords.encode(b.next!);
      await this.audit.record('admin.password', 'user', u.id, null, {});
    });
  }
}

function checkPassword(field: string, password: string | null) {
  if (password == null || password.length < MIN_PASSWORD || password.length > 200) {
    throw new InvalidParameterException(field, `Use at least ${MIN_PASSWORD} characters.`);
  }
}
