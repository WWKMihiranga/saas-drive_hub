/**
 * Per-request state that Spring kept in thread-locals: the request id (logging MDC "requestId")
 * and the signed-in user (SecurityContextHolder). Jobs run outside any request: no id, no user.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { CurrentUser } from '../security/current-user.js';

export interface RequestState {
  requestId?: string;
  user?: CurrentUser;
}

const storage = new AsyncLocalStorage<RequestState>();

export const RequestContext = {
  run<T>(state: RequestState, fn: () => T): T {
    return storage.run(state, fn);
  },
  current(): RequestState | undefined {
    return storage.getStore();
  },
  requestId(): string | undefined {
    return storage.getStore()?.requestId;
  },
  user(): CurrentUser | undefined {
    return storage.getStore()?.user;
  },
  setUser(user: CurrentUser | undefined) {
    const s = storage.getStore();
    if (s) s.user = user;
  },
  /** Runs `fn` with no request state (background jobs, the SMS dispatcher). */
  detached<T>(fn: () => T): T {
    return storage.run({}, fn);
  },
};
