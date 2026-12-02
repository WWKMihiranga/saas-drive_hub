"use client";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, LazyMotion, domAnimation, m } from "motion/react";
import { X } from "lucide-react";
import { cn } from "@/lib/format";

/**
 * Accessible dialog: centred on tablet/desktop, bottom drawer on phones (plan 5.3).
 * Focus moves in on open and returns on close; Esc and backdrop close it.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => panel.current?.querySelector<HTMLElement>("[data-autofocus],button,input,select")?.focus(), 30);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      clearTimeout(t);
      prev?.focus?.();
    };
  }, [open, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6">
            <m.div
              className="absolute inset-0 bg-[#0e111b]/55 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
            />
            <m.div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              aria-describedby={description ? descId : undefined}
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24, transition: { duration: 0.15 } }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
              className={cn(
                "relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-base-100 shadow-float sm:rounded-3xl",
                size === "sm" && "sm:max-w-md",
                size === "md" && "sm:max-w-lg",
                size === "lg" && "sm:max-w-2xl",
              )}
            >
              <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-base-300 sm:hidden" aria-hidden />
              <div className="flex items-start gap-4 px-5 pb-4 pt-4 sm:px-6 sm:pt-6">
                <div className="min-w-0 flex-1">
                  <h2 id={titleId} className="t-h3">{title}</h2>
                  {description && <p id={descId} className="mt-1 text-sm text-muted">{description}</p>}
                </div>
                <button onClick={onClose} className="btn btn-circle btn-text btn-sm -mr-2" aria-label="Close">
                  <X className="size-5" />
                </button>
              </div>
              <div className="overflow-y-auto px-5 pb-5 sm:px-6">{children}</div>
              {footer && <div className="border-t border-base-300 bg-base-100 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:px-6">{footer}</div>}
            </m.div>
          </div>
        )}
      </AnimatePresence>
    </LazyMotion>,
    document.body,
  );
}
