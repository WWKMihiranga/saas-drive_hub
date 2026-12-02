"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, LazyMotion, domAnimation, m, useAnimate, stagger } from "motion/react";
import { useT } from "@/lib/i18n";
import { CarTopSvg } from "@/components/hero/CarTopSvg";

/** Shared with the boot script in app/layout.tsx and the "Replay intro" button in Footer. */
export const SPLASH_KEY = "dh-splash-seen";
const WORD = "DriveHub".split("");
/** Hard ceiling: whatever happens, the splash never blocks the page for longer than this. */
const FAILSAFE_MS = 4000;
const EASE = [0.65, 0, 0.35, 1] as const;

type Phase = "pending" | "playing" | "hidden";

class Cancelled extends Error {}

/**
 * "Lights, ring, go" (plan 5.4): signal lights → ring draws with a car on it →
 * wordmark → panel wipes up and the ring flies into the hero. ≤ 2.5 s,
 * once per session, skippable, reduced-motion aware.
 *
 * The overlay is part of the static HTML so it covers the very first paint
 * (no flash of the page before it). The boot script adds `html.splash-seen`
 * before paint when it already played this session, which hides it via CSS.
 *
 * Imperative `animate()` only targets plain DOM nodes: pointing it at `m.*`
 * components fights their own visual elements (and stalls under StrictMode).
 */
export function Splash() {
  const t = useT();
  const [phase, setPhase] = useState<Phase>("pending");
  const [run, setRun] = useState(0);
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const done = useRef(false);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    try {
      sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {}
    document.documentElement.classList.add("splash-seen");
    document.body.style.overflow = "";
    setPhase("hidden");
  }, []);

  // Decide once on mount whether to play, and listen for "Replay intro".
  useEffect(() => {
    let seen = document.documentElement.classList.contains("splash-seen");
    try {
      seen ||= sessionStorage.getItem(SPLASH_KEY) === "1";
    } catch {}
    done.current = seen;
    const id = requestAnimationFrame(() => setPhase(seen ? "hidden" : "playing"));

    const replay = () => {
      document.documentElement.classList.remove("splash-seen");
      done.current = false;
      setRun((r) => r + 1);
      setPhase("playing");
    };
    window.addEventListener("dh:replay-splash", replay);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("dh:replay-splash", replay);
    };
  }, []);

  // The sequence itself.
  useEffect(() => {
    if (phase !== "playing") return;
    const root = scope.current;
    if (!root) return;

    let cancelled = false;
    // Await anything thenable (motion animations included), then bail out if cancelled meanwhile.
    const guard = (p: { then: (resolve: () => void) => unknown }) =>
      new Promise<void>((r) => void p.then(r)).then(() => {
        if (cancelled) throw new Cancelled();
      });
    const wait = (ms: number) => guard(new Promise((r) => setTimeout(r, ms)));
    const q = <E extends Element = HTMLElement>(s: string) => root.querySelector<E>(s);
    const qa = (s: string) => Array.from(root.querySelectorAll<HTMLElement | SVGElement>(s));

    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && finish();
    window.addEventListener("keydown", onKey);
    const failsafe = window.setTimeout(finish, FAILSAFE_MS);
    const reduce = document.documentElement.classList.contains("reduce-motion");

    (async () => {
      if (reduce) {
        // Static composition (see globals.css), short hold, then fade on exit.
        await wait(650);
        return finish();
      }
      const dots = qa("[data-dot]");
      const [red, amber, green] = (["r", "a", "g"] as const).map((k) => q(`[data-dot='${k}']`)!);

      // 1. signal lights
      await guard(animate(dots, { opacity: [0, 0.25], scale: [0.6, 1] }, { duration: 0.25 }));
      for (const dot of [red, amber, green]) {
        animate(dot, { opacity: 1, scale: [1, 1.25, 1] }, { duration: 0.18 });
        await wait(190);
        if (dot !== green) animate(dot, { opacity: 0.25 }, { duration: 0.15 });
      }

      // 2. ring draws, car drives around it
      animate(q("[data-dots]")!, { opacity: 0, scale: 0.6 }, { duration: 0.25 });
      animate(q("[data-ring-svg]")!, { opacity: 1 }, { duration: 0.01 });
      animate(q<SVGCircleElement>("[data-ring-path]")!, { pathLength: [0, 1] }, { duration: 0.65, ease: EASE });
      animate(q("[data-orbit]")!, { rotate: [0, 360], opacity: [0, 1, 1, 0] }, { duration: 0.75, ease: EASE });
      await wait(380);

      // 3. wordmark
      animate(qa("[data-letter]"), { y: [28, 0], opacity: [0, 1] }, { duration: 0.42, delay: stagger(0.035), ease: [0.22, 1, 0.36, 1] });
      animate(q("[data-lk]")!, { scale: [0, 1.15, 1], opacity: [0, 1] }, { duration: 0.35, delay: 0.3 });
      await guard(animate(q("[data-tag]")!, { opacity: [0, 1], y: [8, 0] }, { duration: 0.35, delay: 0.32 }));
      await wait(220);

      // 4. hand-off: ring flies to the hero ring while the panel wipes up
      const ring = q("[data-ring]");
      const target = document.getElementById("hero-ring");
      if (ring && target) {
        const a = ring.getBoundingClientRect();
        const b = target.getBoundingClientRect();
        if (a.width > 0 && b.width > 0 && b.top < window.innerHeight && b.bottom > 0) {
          animate(
            ring,
            { x: b.left + b.width / 2 - (a.left + a.width / 2), y: b.top + b.height / 2 - (a.top + a.height / 2), scale: b.width / a.width, opacity: [1, 1, 0] },
            { duration: 0.55, ease: EASE },
          );
        }
      }
      animate(q("[data-word]")!, { opacity: 0, y: -12 }, { duration: 0.25 });
      animate(q("[data-skip]")!, { opacity: 0 }, { duration: 0.2 });
      await guard(animate(q("[data-panel]")!, { clipPath: ["inset(0% 0% 0% 0%)", "inset(0% 0% 100% 0%)"] }, { duration: 0.5, ease: EASE }));
      finish();
    })().catch((e) => {
      if (!(e instanceof Cancelled)) finish();
    });

    return () => {
      cancelled = true;
      window.clearTimeout(failsafe);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [phase, run, animate, scope, finish]);

  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence>
        {phase !== "hidden" && (
          <m.div
            ref={scope}
            key={`splash-${run}`}
            className="dh-splash fixed inset-0 z-[100] cursor-pointer select-none"
            role="status"
            aria-label="Loading DriveHub LK"
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            onClick={finish}
          >
            <div data-panel className="absolute inset-0 bg-[#161a2b]" />
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4">
              <div data-ring className="relative size-[min(56vw,15rem)]">
                <svg data-ring-svg viewBox="0 0 200 200" className="absolute inset-0 size-full" aria-hidden>
                  <defs>
                    <linearGradient id="sp-ring" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#ffc400" />
                      <stop offset="1" stopColor="#ff8a00" />
                    </linearGradient>
                  </defs>
                  <circle data-ring-path cx="100" cy="100" r="84" fill="none" stroke="url(#sp-ring)" strokeWidth="18" strokeLinecap="round" transform="rotate(-90 100 100)" />
                </svg>
                <div data-orbit className="absolute inset-0">
                  <CarTopSvg className="absolute left-1/2 top-0 h-[22%] -translate-x-1/2 -translate-y-[38%] rotate-90" learnerPlate={false} />
                </div>
                <div data-dots className="absolute inset-0 flex flex-col items-center justify-center gap-2.5">
                  <span data-dot="r" className="size-4 rounded-full bg-[#ef4444] shadow-[0_0_18px_#ef4444]" />
                  <span data-dot="a" className="size-4 rounded-full bg-[#ffb800] shadow-[0_0_18px_#ffb800]" />
                  <span data-dot="g" className="size-4 rounded-full bg-[#22c55e] shadow-[0_0_18px_#22c55e]" />
                </div>
              </div>
              <div data-word className="mt-8 flex flex-col items-center text-center">
                <p className="flex items-end overflow-hidden font-heading text-4xl font-extrabold tracking-tight text-white sm:text-5xl" aria-hidden>
                  {WORD.map((ch, i) => (
                    <span key={i} data-letter className="inline-block">
                      {ch}
                    </span>
                  ))}
                  <span data-lk className="mb-1 ml-2 rounded-[5px] bg-primary px-1.5 text-lg text-[#161a2b] sm:text-xl">
                    LK
                  </span>
                </p>
                <p data-tag className="t-eyebrow mt-3 text-white/70">
                  {t("splash.tag")}
                </p>
              </div>
            </div>
            <button
              data-skip
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                finish();
              }}
              className="absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-4 rounded-full border border-white/20 px-4 py-2 text-sm font-medium text-white/80 transition hover:bg-white/10 sm:right-6"
            >
              {t("splash.skip")}
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </LazyMotion>
  );
}
