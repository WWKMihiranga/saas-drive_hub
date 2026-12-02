/** Which page buttons a paged list shows (pure, so it is tested). */

/** 1 … 4 5 6 … 12: the first, the last and the pages around the current one. */
export function pageWindow(page: number, pages: number): (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const around = [page - 1, page, page + 1].filter((p) => p > 1 && p < pages);
  if (page <= 3) around.push(2, 3, 4);
  if (page >= pages - 2) around.push(pages - 3, pages - 2, pages - 1);
  const mid = [...new Set(around)].filter((p) => p > 1 && p < pages).sort((a, b) => a - b);
  const out: (number | "gap")[] = [1];
  for (const p of mid) {
    if (p - (out.at(-1) as number) > 1) out.push("gap");
    out.push(p);
  }
  if (pages - (out.at(-1) as number) > 1) out.push("gap");
  out.push(pages);
  return out;
}
