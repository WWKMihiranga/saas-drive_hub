/**
 * Minimal JSON client for drivehub-api. Errors are RFC 7807 problem details with a stable
 * `code`; they are thrown as ApiError so callers can branch on `code` or `status`.
 */
import { unstable_rethrow } from "next/navigation";
import { PUBLIC_API_URL, SERVER_API_URL } from "./config";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly problem?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const base = () => (typeof window === "undefined" ? SERVER_API_URL : PUBLIC_API_URL);

/** Supplies the signed-in user's access token (browser only); see auth.ts. */
let tokenSource: { token: () => string | null; refresh: () => Promise<boolean> } | null = null;
export function setTokenSource(source: typeof tokenSource) {
  tokenSource = source;
}

type ApiInit = RequestInit & {
  query?: Record<string, string | undefined>;
  /**
   * Server only. Seconds Next.js may reuse the response (ISR pages such as school profiles).
   * Omit for per-request data (the default: no caching).
   */
  revalidate?: number;
  /** Browser only: send the Bearer token (and retry once after a refresh on 401). Default true. */
  auth?: boolean;
};

export async function apiFetch<T>(path: string, { query, revalidate, auth = true, ...init }: ApiInit = {}): Promise<T> {
  const browser = typeof window !== "undefined";
  const send = () => request<T>(path, { query, revalidate, auth: auth && browser, ...init });
  try {
    return await send();
  } catch (e) {
    if (auth && browser && e instanceof ApiError && e.status === 401 && tokenSource && tokenSource.token() && (await tokenSource.refresh())) {
      return send();
    }
    throw e;
  }
}

/** Browser only: downloads a file the API serves as an attachment (e.g. "Download my data"). */
export async function apiDownload(path: string): Promise<{ blob: Blob; filename: string }> {
  const get = () =>
    fetch(PUBLIC_API_URL + path, {
      cache: "no-store",
      credentials: "include",
      headers: tokenSource?.token() ? { Authorization: `Bearer ${tokenSource.token()}` } : {},
    });
  let res = await get().catch((e: Error) => {
    throw new ApiError(0, "unreachable", `DriveHub API is not reachable at ${PUBLIC_API_URL} (${e.message})`);
  });
  if (res.status === 401 && tokenSource?.token() && (await tokenSource.refresh())) res = await get();
  if (!res.ok) {
    const problem = (await res.json().catch(() => undefined)) as Record<string, unknown> | undefined;
    throw new ApiError(res.status, String(problem?.code ?? "error"), String(problem?.detail ?? res.statusText), problem);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "drivehub-data.json";
  return { blob: await res.blob(), filename: name };
}

async function request<T>(path: string, { query, revalidate, auth, ...init }: ApiInit): Promise<T> {
  const url = new URL(base() + path);
  for (const [k, v] of Object.entries(query ?? {})) if (v) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, {
      ...(revalidate === undefined ? { cache: "no-store" as const } : { next: { revalidate } }),
      // The refresh cookie lives on the API origin; the browser only sends it with credentials.
      ...(typeof window !== "undefined" ? { credentials: "include" as const } : {}),
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(auth && tokenSource?.token() ? { Authorization: `Bearer ${tokenSource.token()}` } : {}),
        ...init.headers,
      },
    });
  } catch (e) {
    unstable_rethrow(e); // Next.js signals "render this route per request" by throwing from fetch
    throw new ApiError(0, "unreachable", `DriveHub API is not reachable at ${base()} (${(e as Error).message})`);
  }
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
  const problem = (await res.json().catch(() => undefined)) as Record<string, unknown> | undefined;
  throw new ApiError(res.status, String(problem?.code ?? "error"), String(problem?.detail ?? res.statusText), problem);
}
