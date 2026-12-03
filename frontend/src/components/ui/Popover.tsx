"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/format";

/** Small accessible menu button (FlyonUI dropdown styling, React state). */
export function Menu({
  label,
  button,
  children,
  align = "end",
  className,
  buttonClassName,
}: {
  label: string;
  button: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: "start" | "end";
  className?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();
  // Keep the open menu inside the screen: anchored to one edge of its button, it can run off the other
  // side when the button sits near a screen edge (an "end"-aligned Export button at the left on a phone).
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!open || !el) return;
    const fit = () => {
      el.style.translate = "";
      const r = el.getBoundingClientRect();
      const b = ref.current!.getBoundingClientRect();
      const gap = 8;
      const vw = document.documentElement.clientWidth;
      // Off one side: flip to the button's other edge, then nudge in if it still doesn't fit.
      const left = r.left < gap ? Math.max(gap, Math.min(b.left, vw - gap - r.width)) : r.right > vw - gap ? Math.max(gap, Math.min(b.right - r.width, vw - gap - r.width)) : r.left;
      const dx = left - r.left;
      if (dx) el.style.translate = `${Math.round(dx)}px 0`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={buttonClassName}
      >
        {button}
      </button>
      {open && (
        <div
          ref={menuRef}
          id={id}
          role="menu"
          className={cn(
            "absolute top-full z-50 mt-2 w-max min-w-44 max-w-[calc(100vw-2rem)] origin-top rounded-xl border border-base-300 bg-base-100 p-1 shadow-float",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Plain list row: grey hover, and the selected option marked by a check (no tinted fill or dot). */
export function MenuItem({ children, onClick, active, icon }: { children: React.ReactNode; onClick: () => void; active?: boolean; icon?: React.ReactNode }) {
  return (
    <button
      role="menuitemradio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none transition-colors hover:bg-base-200 focus-visible:bg-base-200",
        active ? "font-semibold text-base-content" : "text-base-content/80",
      )}
    >
      {icon && <span className="shrink-0 text-muted">{icon}</span>}
      <span className="min-w-0 flex-1">{children}</span>
      <Check className={cn("size-4 shrink-0", active ? "opacity-100" : "opacity-0")} aria-hidden />
    </button>
  );
}

/** An action in a Menu (no selected state): grey hover; `danger` for destructive ones. */
export function MenuAction({ children, onClick, icon, danger }: { children: React.ReactNode; onClick: () => void; icon?: React.ReactNode; danger?: boolean }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none transition-colors hover:bg-base-200 focus-visible:bg-base-200",
        danger ? "text-error" : "text-base-content/80",
      )}
    >
      {icon && <span className={cn("shrink-0", danger ? "text-error" : "text-muted")}>{icon}</span>}
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  );
}
