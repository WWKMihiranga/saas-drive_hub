/** Small helpers for controllers. */
import type { Response } from 'express';
import type { CurrentUser } from '../security/current-user.js';
import { RequestContext } from './request-context.js';

/**
 * @AuthenticationPrincipal CurrentUser. Only used on routes that require sign-in (the auth
 * middleware has already answered 401 otherwise); on a public route Spring injected null and the
 * controller failed with a 500, which this mirrors by throwing.
 */
export function currentUser(): CurrentUser {
  const u = RequestContext.user();
  if (!u) throw new Error('No signed-in user on this request');
  return u;
}

/** ResponseEntity.noContent(): 204 with no body. */
export function noContent(res: Response) {
  res.status(204);
}

/** CacheControl.noStore() */
export function noStore(res: Response) {
  res.setHeader('Cache-Control', 'no-store');
}
