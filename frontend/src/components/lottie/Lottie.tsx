"use client";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/format";
import { prefersReducedMotion } from "@/lib/device";

type LottieAnim = { destroy: () => void; goToAndStop: (f: number, isFrame?: boolean) => void; totalFrames: number };
type LottieLib = {
  loadAnimation: (o: { container: Element; renderer: "svg"; loop: boolean; autoplay: boolean; animationData: unknown; rendererSettings?: Record<string, unknown> }) => LottieAnim;
};

/**
 * Lightweight Lottie player. The light build of lottie-web is loaded on demand
 * (only on screens that show an animation). Reduced motion → final frame only.
 */
export function Lottie({ data, loop = false, className, label }: { data: unknown; loop?: boolean; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let anim: LottieAnim | null = null;
    let cancelled = false;
    import("lottie-web/build/player/lottie_light").then((mod) => {
      const lottie = (mod as unknown as { default: LottieLib }).default;
      if (cancelled || !ref.current) return;
      const reduce = prefersReducedMotion() || document.documentElement.classList.contains("reduce-motion");
      anim = lottie.loadAnimation({
        container: ref.current,
        renderer: "svg",
        loop: reduce ? false : loop,
        autoplay: !reduce,
        animationData: JSON.parse(JSON.stringify(data)),
        rendererSettings: { preserveAspectRatio: "xMidYMid meet", progressiveLoad: true },
      });
      if (reduce) anim.goToAndStop(anim.totalFrames - 1, true);
    });
    return () => {
      cancelled = true;
      anim?.destroy();
    };
  }, [data, loop]);
  return <div ref={ref} className={cn("aspect-square", className)} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
