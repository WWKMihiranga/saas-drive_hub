"use client";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/format";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  /** Second line (e.g. "15 lessons · Rs 38,500"). */
  hint?: string;
  /** Leading visual (icon, avatar). */
  icon?: React.ReactNode;
  disabled?: boolean;
}

/** Phones get a bottom sheet (like Dialog); tablets and up a floating list. */
const PHONE = "(max-width: 639px)";
const subscribeMq = (fn: () => void) => {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
};
const usePhone = () => useSyncExternalStore(subscribeMq, () => window.matchMedia(PHONE).matches, () => false);

const SIZE = {
  /** Calendar and list filters: a pill. */
  sm: "h-9 rounded-full px-3.5 text-sm",
  /** Forms (the app's 48px fields). */
  md: "h-12 px-3.5 text-base",
};

/**
 * The app's dropdown (replaces native selects). Closed it looks like the other fields; open it is a
 * list with the choice ticked, type-to-search for long lists, full keyboard support, and on phones
 * a bottom sheet with large rows. Rendered in a portal so dialogs never clip it.
 * Pair with <Field id=…> for the label; pass `invalid`/`describedBy` for errors.
 */
export function Select<T extends string>({
  value,
  onChange,
  options,
  label,
  id,
  placeholder = "Choose…",
  icon,
  size = "md",
  className,
  searchable,
  disabled,
  invalid,
  describedBy,
  autoFocus,
}: {
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  /** Accessible name and the phone sheet's title. */
  label: string;
  id?: string;
  placeholder?: string;
  /** Leading icon inside the field. */
  icon?: React.ReactNode;
  size?: keyof typeof SIZE;
  /** Extra classes for the field (height, radius, width). */
  className?: string;
  /** Default: on for more than 8 options. */
  searchable?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
}) {
  const phone = usePhone();
  const uid = useId().replace(/:/g, "");
  const listId = `${uid}-list`;
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const typed = useRef({ text: "", at: 0 });
  const canSearch = searchable ?? options.length > 8;
  const selected = options.find((o) => o.value === value);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q) || o.hint?.toLowerCase().includes(q)) : options;
  }, [options, query]);

  const show = () => {
    if (disabled) return;
    setQuery("");
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };
  const pick = (o: SelectOption<T> | undefined) => {
    if (!o || o.disabled) return;
    if (o.value !== value) onChange(o.value);
    close();
  };
  const move = (by: number) => {
    if (!shown.length) return;
    let i = active;
    for (let n = 0; n < shown.length; n++) {
      i = (i + by + shown.length) % shown.length;
      if (!shown[i].disabled) break;
    }
    setActive(i);
  };

  // Place the floating list under the field (or above, when there's no room), and keep it there.
  useEffect(() => {
    if (!open || phone) return;
    const place = () => {
      const t = trigger.current?.getBoundingClientRect();
      const p = panel.current;
      if (!t || !p) return;
      const width = Math.max(t.width, 224);
      const left = Math.min(Math.max(8, t.left), window.innerWidth - width - 8);
      const below = window.innerHeight - t.bottom - 8;
      const height = Math.min(p.scrollHeight, 336);
      const up = below < Math.min(height, 240) && t.top > below;
      p.style.width = `${width}px`;
      p.style.left = `${left}px`;
      p.style.maxHeight = `${Math.max(160, Math.min(336, (up ? t.top : below) - 8))}px`;
      p.style.top = up ? "" : `${t.bottom + 6}px`;
      p.style.bottom = up ? `${window.innerHeight - t.top + 6}px` : "";
      p.dataset.side = up ? "top" : "bottom";
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, phone, shown.length]);

  // Focus the search box (or the list) on open; close on a press outside.
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => (canSearch && !phone ? search.current : (list.current ?? search.current))?.focus({ preventScroll: true }), 20);
    const outside = (e: PointerEvent) => {
      const n = e.target as Node;
      if (!panel.current?.contains(n) && !trigger.current?.contains(n)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    let unlock = () => {};
    if (phone) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      unlock = () => (document.body.style.overflow = prev);
    }
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", outside);
      unlock();
    };
  }, [open, phone, canSearch]);

  // Keep the highlighted option in view.
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const onListKey = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (k === "ArrowDown") move(1);
    else if (k === "ArrowUp") move(-1);
    else if (k === "Home") setActive(0);
    else if (k === "End") setActive(shown.length - 1);
    else if (k === "Enter" || (k === " " && e.currentTarget === list.current)) pick(shown[active]);
    else if (k === "Escape") close();
    else if (k === "Tab") close();
    else if (e.currentTarget === list.current && k.length === 1 && !e.metaKey && !e.ctrlKey) {
      // Type-to-jump when there's no search box.
      const now = e.timeStamp;
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + k.toLowerCase(), at: now };
      const i = shown.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (i >= 0) setActive(i);
    } else return;
    e.preventDefault();
    // Esc and Enter stop here: a surrounding Dialog listens on the document and would close too.
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
  };

  const onTriggerKey = (e: React.KeyboardEvent) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      show();
    }
  };

  const activeId = shown[active] ? `${uid}-o-${active}` : undefined;
  const items = (
    <ul ref={list} id={listId} role="listbox" aria-label={label} tabIndex={-1} aria-activedescendant={canSearch ? undefined : activeId} onKeyDown={onListKey} className={cn("dh-list overflow-y-auto overscroll-contain", phone ? "px-3 pb-[calc(1rem+env(safe-area-inset-bottom))]" : "p-1")}>
      {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">No matches</li>}
      {shown.map((o, i) => {
        const on = o.value === value;
        return (
          <li
            key={o.value}
            id={`${uid}-o-${i}`}
            data-i={i}
            role="option"
            aria-selected={on}
            aria-disabled={o.disabled || undefined}
            onPointerMove={() => i !== active && setActive(i)}
            onClick={() => pick(o)}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-lg px-2.5 transition-colors",
              phone ? "min-h-12 py-2.5 text-base" : "min-h-10 py-2 text-sm",
              i === active && "bg-base-200",
              on ? "font-semibold text-base-content" : "text-base-content/85",
              o.disabled && "cursor-not-allowed opacity-50",
            )}
          >
            {o.icon && <span className="flex shrink-0 items-center text-muted">{o.icon}</span>}
            <span className="min-w-0 flex-1">
              <span className="block truncate">{o.label}</span>
              {o.hint && <span className="block truncate text-xs font-normal text-muted">{o.hint}</span>}
            </span>
            <Check className={cn("size-4 shrink-0", on ? "opacity-100" : "opacity-0")} aria-hidden />
          </li>
        );
      })}
    </ul>
  );

  const searchBox = canSearch && (
    <label className={cn("relative block", phone ? "mx-3 mb-2" : "m-1 mb-0")}>
      <span className="sr-only">Search {label.toLowerCase()}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input
        ref={search}
        value={query}
        onChange={(e) => (setQuery(e.target.value), setActive(0))}
        onKeyDown={onListKey}
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={activeId}
        aria-autocomplete="list"
        placeholder="Search…"
        autoComplete="off"
        className={cn("dh-search w-full rounded-lg bg-base-200 pl-9 pr-3 text-sm text-base-content placeholder:text-muted", phone ? "h-11 text-base" : "h-10")}
      />
    </label>
  );

  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={id ? undefined : label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        autoFocus={autoFocus}
        data-autofocus={autoFocus || undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={onTriggerKey}
        className={cn(
          "select field-border flex w-full min-w-0 items-center gap-2 bg-none text-left disabled:cursor-not-allowed disabled:opacity-60",
          SIZE[size],
          open && "border-base-content",
          className,
        )}
      >
        {icon && <span className="flex shrink-0 items-center text-muted">{icon}</span>}
        <span className={cn("min-w-0 flex-1 truncate", !selected && "text-muted")}>{selected?.label ?? placeholder}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden />
      </button>
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          phone ? (
            <div className="fixed inset-0 z-[90] flex items-end" role="presentation">
              <div className="dh-fade absolute inset-0 bg-[#0e111b]/55" onClick={() => close()} aria-hidden />
              <div ref={panel} role="dialog" aria-modal="true" aria-label={label} className="dh-sheet relative flex max-h-[80dvh] w-full flex-col rounded-t-3xl bg-base-100 shadow-float">
                <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-base-300" aria-hidden />
                <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-3">
                  <p className="t-h3">{label}</p>
                  <button type="button" onClick={() => close()} className="btn btn-circle btn-text btn-sm -mr-2" aria-label="Close">
                    <X className="size-5" />
                  </button>
                </div>
                {searchBox}
                {items}
              </div>
            </div>
          ) : (
            <div ref={panel} className="dh-pop fixed z-[90] flex flex-col overflow-hidden rounded-xl border border-base-300 bg-base-100 shadow-float">
              {searchBox}
              {items}
            </div>
          ),
          document.body,
        )}
    </>
  );
}
