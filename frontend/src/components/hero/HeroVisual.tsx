"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { CalendarClock, ShieldCheck } from "lucide-react";
import { canRun3D } from "@/lib/device";
import { CarTopSvg } from "./CarTopSvg";
import { cn } from "@/lib/format";

const CarScene = dynamic(() => import("./CarScene"), { ssr: false });

/** R1-style hero: soft grey disc, yellow→orange ring, car inside, two floating product cards. */
export function HeroVisual() {
  const [use3D, setUse3D] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Wait until the page is idle so 3D never competes with first paint.
    const go = () => setUse3D(canRun3D());
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(go, { timeout: 2500 });
      return () => (window as unknown as { cancelIdleCallback?: (i: number) => void }).cancelIdleCallback?.(id);
    }
    const t = setTimeout(go, 1200);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="group/hv relative mx-auto aspect-square w-full max-w-[34rem]" id="hero-visual">
      {/* grey disc */}
      <div className="absolute inset-[4%] rounded-full bg-base-200" aria-hidden />
      {/* gradient ring */}
      <svg viewBox="0 0 200 200" className="ring-spin absolute inset-[12%]" aria-hidden id="hero-ring">
        <defs>
          <linearGradient id="hero-ring-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--ring-a)" />
            <stop offset="1" stopColor="var(--ring-b)" />
          </linearGradient>
        </defs>
        <circle cx="100" cy="100" r="84" fill="none" stroke="url(#hero-ring-g)" strokeWidth="22" strokeDasharray="400 128" strokeLinecap="round" transform="rotate(-30 100 100)" />
      </svg>

      {/* car: SVG first (instant), 3D cross-fades in when ready */}
      <div className={cn("absolute inset-0 flex items-center justify-center transition-opacity duration-700", ready ? "opacity-0" : "opacity-100")}>
        <CarTopSvg className="h-[62%] -rotate-[28deg] drop-shadow-xl" />
      </div>
      {use3D && <CarScene className={cn("absolute inset-0 transition-opacity duration-700", ready ? "opacity-100" : "opacity-0")} onReady={() => setReady(true)} />}

      {/* Two product cards, pinned to opposite corners of the disc (top-left / bottom-right) so they balance
          rather than crowd the car. Compact on phones. */}
      <div className="card-surface pointer-events-none absolute left-0 top-[8%] flex items-center gap-2.5 px-3 py-2 sm:gap-3 sm:px-4 sm:py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-content sm:size-9">
          <CalendarClock className="size-4 sm:size-5" aria-hidden />
        </span>
        <div className="leading-tight">
          <p className="text-[0.65rem] font-medium uppercase tracking-wide text-muted sm:text-[0.7rem]">Next lesson</p>
          <p className="whitespace-nowrap text-xs font-semibold sm:text-sm">Tomorrow · 7.30 am</p>
        </div>
      </div>
      <div className="card-surface pointer-events-none absolute bottom-[6%] right-0 flex items-center gap-2.5 px-3 py-2 sm:gap-3 sm:px-4 sm:py-3">
        <span className="radial-progress shrink-0 text-success [--size:2.1rem] sm:[--size:2.5rem]" style={{ "--value": 82, "--thickness": "4px" } as React.CSSProperties} role="progressbar" aria-valuenow={82} aria-label="Trial readiness 82%">
          <span className="text-[0.6rem] font-bold text-base-content sm:text-[0.65rem]">82%</span>
        </span>
        <div className="leading-tight">
          <p className="text-[0.65rem] font-medium uppercase tracking-wide text-muted sm:text-[0.7rem]">Trial readiness</p>
          <p className="flex items-center gap-1 whitespace-nowrap text-xs font-semibold sm:text-sm">
            <ShieldCheck className="size-3.5 text-success sm:size-4" aria-hidden /> Reverse parking done
          </p>
        </div>
      </div>
      {/* Interaction hint only while hovering (pointer devices), so it never clutters the composition */}
      {use3D && ready && (
        <p className="pointer-events-none absolute left-1/2 top-[3%] hidden -translate-x-1/2 rounded-full bg-base-100/90 px-2.5 py-1 text-[0.7rem] text-muted opacity-0 shadow-card transition-opacity duration-300 group-hover/hv:opacity-100 lg:block">
          Drag to spin
        </p>
      )}
    </div>
  );
}
