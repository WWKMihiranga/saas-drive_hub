"use client";
import { create } from "zustand";
import { AnimatePresence, m, LazyMotion, domAnimation } from "motion/react";
import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";

type Tone = "success" | "info" | "warning";
interface ToastItem {
  id: number;
  title: string;
  body?: string;
  tone: Tone;
}
const useToasts = create<{ items: ToastItem[]; push: (t: Omit<ToastItem, "id">) => void; remove: (id: number) => void }>((set) => ({
  items: [],
  push: (t) => {
    const id = Date.now() + Math.random();
    set((s) => ({ items: [...s.items.slice(-2), { ...t, id }] }));
    setTimeout(() => set((s) => ({ items: s.items.filter((x) => x.id !== id) })), 4200);
  },
  remove: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
}));

export const toast = (title: string, body?: string, tone: Tone = "success") => useToasts.getState().push({ title, body, tone });

const ICON = { success: CheckCircle2, info: Info, warning: TriangleAlert };
const COLOR = { success: "text-success", info: "text-info", warning: "text-warning" };

export function Toaster() {
  const items = useToasts((s) => s.items);
  const remove = useToasts((s) => s.remove);
  return (
    <LazyMotion features={domAnimation}>
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[80] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end sm:px-6"
      >
        <AnimatePresence initial={false}>
          {items.map((t) => {
            const Icon = ICON[t.tone];
            return (
              <m.div
                key={t.id}
                layout
                initial={{ opacity: 0, y: 16, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, transition: { duration: 0.15 } }}
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="card-surface pointer-events-auto flex w-full max-w-sm items-start gap-3 p-4"
              >
                <Icon className={`mt-0.5 size-5 shrink-0 ${COLOR[t.tone]}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{t.title}</p>
                  {t.body && <p className="mt-0.5 text-sm text-muted">{t.body}</p>}
                </div>
                <button className="-m-1 rounded-md p-1 text-muted hover:text-base-content" onClick={() => remove(t.id)} aria-label="Dismiss">
                  <X className="size-4" />
                </button>
              </m.div>
            );
          })}
        </AnimatePresence>
      </div>
    </LazyMotion>
  );
}
