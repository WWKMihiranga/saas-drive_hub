/**
 * Access tokens: HS256 JWTs signed with drivehub.auth.jwt-secret, the same secret and claims as
 * the Spring backend (issuer, sub = user id, iat, exp, name, grants), so tokens issued by either
 * backend are accepted by the other during a cut-over.
 */
import { jwtVerify, SignJWT } from 'jose';
import type { AppConfig } from '../config/config.js';
import { CurrentUser, ROLES, type Grant, type Role } from './current-user.js';
import { javaUuidFromString } from '../persistence/uuid.js';

/** Custom claim names in DriveHub access tokens. */
export const TokenClaims = { NAME: 'name', GRANTS: 'grants' } as const;

export class JwtKeys {
  readonly key: Uint8Array;
  readonly issuer: string;

  constructor(config: AppConfig) {
    const secret = config.auth.jwtSecret;
    const bytes = new TextEncoder().encode(secret ?? '');
    if (!secret || secret.trim() === '' || bytes.length < 32) {
      throw new Error('drivehub.auth.jwt-secret must be set to at least 32 bytes');
    }
    this.key = bytes;
    this.issuer = config.auth.issuer;
  }

  async sign(claims: { sub: string; iat: number; exp: number; name: string | null; grants: Record<string, string>[] }): Promise<string> {
    const jwt = new SignJWT({ [TokenClaims.NAME]: claims.name, [TokenClaims.GRANTS]: claims.grants })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(this.issuer)
      .setSubject(claims.sub)
      .setIssuedAt(claims.iat)
      .setExpirationTime(claims.exp);
    return jwt.sign(this.key);
  }

  /**
   * NimbusJwtDecoder + JwtValidators.createDefaultWithIssuer: HS256 only, issuer must match,
   * exp / nbf checked with 60 s clock skew. Returns null for any invalid token.
   */
  async verify(token: string, nowMillis: number): Promise<CurrentUser | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ['HS256'],
        issuer: this.issuer,
        clockTolerance: 60,
        currentDate: new Date(nowMillis),
      });
      const sub = typeof payload.sub === 'string' ? javaUuidFromString(payload.sub) : null;
      if (sub === null) return null;
      const grants: Grant[] = [];
      const raw = payload[TokenClaims.GRANTS];
      if (Array.isArray(raw)) {
        for (const o of raw) {
          if (o && typeof o === 'object' && !Array.isArray(o)) {
            const m = o as Record<string, unknown>;
            const role = String(m.role) as Role;
            if (!ROLES.includes(role)) return null;
            grants.push({ role, schoolId: uuidClaim(m.schoolId), studentId: uuidClaim(m.studentId), instructorId: uuidClaim(m.instructorId) });
          }
        }
      }
      const name = payload[TokenClaims.NAME];
      return new CurrentUser(sub, name == null ? null : String(name), Object.freeze(grants));
    } catch {
      return null;
    }
  }
}

function uuidClaim(v: unknown): string | null {
  return v == null ? null : javaUuidFromString(String(v));
}
