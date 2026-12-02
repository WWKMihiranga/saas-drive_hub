/**
 * next/image loader for the static export.
 * Local photos have an 800 px and a 480 px WebP; Unsplash URLs get imgix sizing params.
 * next/image does not add `basePath` to `src`, so local paths get it here (GitHub Pages
 * serves the site from /drivehub_lk/).
 */
const BASE = process.env.NEXT_PUBLIC_BASE_PATH?.replace(/\/$/, "") || "";

export default function imageLoader({ src, width, quality }: { src: string; width: number; quality?: number }) {
  if (src.startsWith("https://images.unsplash.com")) return `${src}?w=${width}&q=${quality ?? 70}&auto=format&fit=crop`;
  const local = src.startsWith("/photos/") && src.endsWith(".webp") && width <= 640 ? src.replace(/\.webp$/, "-480.webp") : src;
  return local.startsWith("/") && BASE && !local.startsWith(`${BASE}/`) ? `${BASE}${local}` : local;
}
