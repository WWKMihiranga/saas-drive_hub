import type { NextConfig } from "next";

/**
 * Sub-path the site is served from. Empty for local dev and root hosts (e.g. Vercel);
 * "/drivehub_lk" on GitHub Pages, set by the deploy workflow. Inlined at build time.
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.replace(/\/$/, "") || "";

/**
 * "mock" (default) builds the static demo (GitHub Pages / any static host).
 * "api" talks to drivehub-api, so pages render on a Node server (`next start`).
 */
const useApi = process.env.NEXT_PUBLIC_DATA_SOURCE === "api";

const nextConfig: NextConfig = {
  ...(useApi ? {} : { output: "export" as const }),
  basePath,
  trailingSlash: true,
  images: { loader: "custom", loaderFile: "./src/lib/image-loader.ts" },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
