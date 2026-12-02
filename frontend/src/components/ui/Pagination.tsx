"use client";
/**
 * Page-by-page lists: one hook for the slicing and one control for moving between pages, so every
 * long list in the app pages the same way. The data is already in the browser; this only limits
 * how much is drawn at once.
 */
import { useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/format";
import { prefersReducedMotion } from "@/lib/device";
import { pageWindow } from "@/lib/pagination";

/** Rows per page: tables and plain lists, card grids (fits 2, 3 and 4 columns), short side lists. */
export const PAGE_SIZE = { rows: 20, cards: 12, short: 8 } as const;

export interface Paged<T> {
  items: T[];
  page: number;
  pages: number;
  total: number;
  size: number;
  setPage: (page: number) => void;
  /** Give the element at the top of the list this id: changing page brings it back into view. */
  anchor: string;
}

/**
 * The page of `all` to show. Back to the first page whenever `resetKey` changes (filters, search,
 * sort), and never past the last page when the list shrinks. `fromEnd` opens on the last page
 * instead, for lists kept oldest first (a ledger with its running balance).
 */
export function usePaged<T>(all: T[], size: number, resetKey = "", { fromEnd = false } = {}): Paged<T> {
  const [at, setAt] = useState<{ key: string; page: number | null }>({ key: resetKey, page: null });
  const anchor = useId();
  const pages = Math.max(1, Math.ceil(all.length / size));
  const chosen = at.key === resetKey ? at.page : null;
  const page = Math.min(chosen ?? (fromEnd ? pages : 1), pages);
  const setPage = (p: number) => {
    setAt({ key: resetKey, page: Math.min(Math.max(1, p), pages) });
    const el = document.getElementById(anchor);
    if (el && el.getBoundingClientRect().top < 72) el.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };
  return { items: all.slice((page - 1) * size, page * size), page, pages, total: all.length, size, setPage, anchor };
}

// Shape, then colours: idle buttons, and the current page in the same dark pill as the filter chips.
const step = "flex h-10 min-w-10 items-center justify-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-40";
const idle = "border-base-300 bg-base-100 hover:bg-base-200";
const current = "border-transparent bg-[#161a2b] font-semibold text-white dark:bg-primary dark:text-[#0e111b]";

/**
 * "Showing 21–40 of 142 payments" with previous / pages / next. Nothing when it all fits on one
 * page. `compact` keeps the phone layout (stacked, "2 / 8") at every width, for narrow cards.
 */
export function Pagination({ paged, noun = "items", compact = false, className }: { paged: Paged<unknown>; noun?: string; compact?: boolean; className?: string }) {
  const { page, pages, total, size, setPage } = paged;
  if (pages <= 1) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  return (
    <nav aria-label={`Pages of ${noun}`} className={cn("mt-4 flex flex-col items-center gap-3", !compact && "sm:flex-row sm:justify-between", className)}>
      <p className="text-sm text-muted tnum" aria-live="polite">
        Showing <span className="font-semibold text-base-content">{from}–{to}</span> of <span className="font-semibold text-base-content">{total}</span> {noun}
      </p>
      <div className="flex items-center gap-1.5">
        <button type="button" className={cn(step, idle)} onClick={() => setPage(page - 1)} disabled={page === 1} aria-label="Previous page">
          <ChevronLeft className="size-4" aria-hidden />
          <span className={cn("hidden pe-1", !compact && "lg:inline")}>Previous</span>
        </button>
        {/* Phones: just where you are. Wider screens: the page numbers. */}
        <span className={cn("px-2 text-sm font-semibold tnum", !compact && "sm:hidden")}>
          {page} / {pages}
        </span>
        <ul className={cn("hidden items-center gap-1.5", !compact && "sm:flex")}>
          {pageWindow(page, pages).map((p, i) =>
            p === "gap" ? (
              <li key={`gap-${i}`} className="w-6 text-center text-sm text-muted" aria-hidden>
                …
              </li>
            ) : (
              <li key={p}>
                <button
                  type="button"
                  onClick={() => setPage(p)}
                  aria-current={p === page ? "page" : undefined}
                  aria-label={`Page ${p}`}
                  className={cn(step, "tnum", p === page ? current : idle)}
                >
                  {p}
                </button>
              </li>
            ),
          )}
        </ul>
        <button type="button" className={cn(step, idle)} onClick={() => setPage(page + 1)} disabled={page === pages} aria-label="Next page">
          <span className={cn("hidden ps-1", !compact && "lg:inline")}>Next</span>
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
    </nav>
  );
}
