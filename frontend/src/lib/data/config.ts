/**
 * Where data comes from.
 * - "mock" (default): the in-browser demo (src/lib/seed.ts + store.ts). Static export, GitHub Pages.
 * - "api": drivehub-api. Next.js runs as a server (`pnpm build:api && pnpm start:api`).
 * Inlined at build time, so the choice is fixed per build.
 */
export const DATA_SOURCE: "mock" | "api" = process.env.NEXT_PUBLIC_DATA_SOURCE === "api" ? "api" : "mock";
export const USE_API = DATA_SOURCE === "api";

/** API base for the browser (CORS must allow this site's origin). */
export const PUBLIC_API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080/api/v1").replace(/\/$/, "");

/** API base for server components; can be an internal address. Falls back to the public URL. */
export const SERVER_API_URL = (process.env.API_URL ?? PUBLIC_API_URL).replace(/\/$/, "");
