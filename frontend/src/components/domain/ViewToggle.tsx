"use client";
import { useSyncExternalStore } from "react";
import { Grid2x2, Grid3x3, Table2 } from "lucide-react";
import { cn } from "@/lib/format";

export type ViewMode = "cards" | "grid" | "table";
const MODES: ViewMode[] = ["cards", "grid", "table"];

const KEY = (page: string) => `drivehub-view:${page}`;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => (listeners.delete(fn), window.removeEventListener("storage", fn));
};
const read = (page: string): ViewMode => {
  try {
    const m = localStorage.getItem(KEY(page)) as ViewMode | null;
    return m && MODES.includes(m) ? m : "cards";
  } catch {
    return "cards";
  }
};

/** A page's Cards/Grid/Table choice, remembered on this device (Cards until changed, and on the server render). */
export function useViewMode(page: string): [ViewMode, (m: ViewMode) => void] {
  const mode = useSyncExternalStore(subscribe, () => read(page), () => "cards" as const);
  const set = (m: ViewMode) => {
    try {
      localStorage.setItem(KEY(page), m);
    } catch {
      /* private mode: the choice lasts until the page reloads */
    }
    listeners.forEach((fn) => fn());
  };
  return [mode, set];
}

/**
 * Cards (the full detail cards), Grid (compact tiles, more to a row) or Table (one row each, to
 * compare at a glance). Same pill as the calendar's Week/List switch; icons only on phones.
 * `label` names what is shown, e.g. "Vehicles view".
 */
export function ViewToggle({ mode, onChange, label, className }: { mode: ViewMode; onChange: (m: ViewMode) => void; label: string; className?: string }) {
  return (
    // White pill with a soft outline: it sits on the grey page, not inside a card like the calendar's.
    <div className={cn("flex h-11 shrink-0 items-center gap-0.5 rounded-full border border-base-300 bg-base-100 p-1", className)} role="radiogroup" aria-label={label}>
      {(
        [
          ["cards", Grid2x2, "Cards"],
          ["grid", Grid3x3, "Grid"],
          ["table", Table2, "Table"],
        ] as const
      ).map(([m, I, l]) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => onChange(m)} title={l} className={cn("flex h-9 min-w-10 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-sm transition-colors", mode === m ? "bg-base-200 font-semibold dark:bg-base-300" : "text-muted hover:text-base-content")}>
          <I className="size-4 shrink-0" aria-hidden />
          <span className="sr-only sm:not-sr-only">{l}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * The bar between a page's header and its list: a short status line (what needs attention) on the
 * left, the Cards/Grid/Table switch on the right. Keeps the header to its title and main action.
 */
export function ViewBar({ children, mode, onChange, label }: { children?: React.ReactNode; mode: ViewMode; onChange: (m: ViewMode) => void; label: string }) {
  return (
    <div className="mb-5 flex items-center justify-between gap-4 border-t border-base-300 pt-5">
      <p className="min-w-0 text-sm text-muted">{children}</p>
      <ViewToggle mode={mode} onChange={onChange} label={label} />
    </div>
  );
}

/**
 * The Table view's frame: the Students table's look (tinted header, row dividers, hover). Columns that
 * matter less are hidden on smaller screens by the page; anything still too wide scrolls sideways.
 * `head`: the header cells.
 */
export function ViewTable({ head, children, label }: { head: React.ReactNode; children: React.ReactNode; label: string }) {
  return (
    <div className="card-surface overflow-x-auto">
      <table className="w-full text-sm" aria-label={label}>
        <thead className="bg-base-200 text-left text-xs uppercase tracking-wide text-muted [&_th]:px-3 [&_th]:py-3 sm:[&_th]:px-4 [&_th]:font-semibold [&_th]:whitespace-nowrap">
          <tr>{head}</tr>
        </thead>
        <tbody className="divide-y divide-base-300 [&_td]:px-3 [&_td]:py-3 sm:[&_td]:px-4 [&_td]:align-middle [&_tr]:hover:bg-base-200/60">{children}</tbody>
      </table>
    </div>
  );
}

/** A row's icon actions in the Table view (edit, hide, retire...), right-aligned; buttons take ROW_BTN. */
export function RowActions({ children }: { children: React.ReactNode }) {
  return <div className="flex justify-end gap-0.5">{children}</div>;
}
export const ROW_BTN = "btn btn-text btn-square btn-sm size-9 rounded-lg";
