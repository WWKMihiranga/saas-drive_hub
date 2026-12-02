"use client";
import { useEffect, useRef, useState } from "react";

/** Counts up from 0 when visible; shows the final value immediately with reduced motion. */
export function CountUp({ value, prefix = "", suffix = "", duration = 1200, format }: { value: number; prefix?: string; suffix?: string; duration?: number; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(value);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.documentElement.classList.contains("reduce-motion")) return;
    let raf = 0;
    const reset = requestAnimationFrame(() => setN(0));
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        const t0 = performance.now();
        const tick = (t: number) => {
          const p = Math.min(1, (t - t0) / duration);
          const eased = 1 - Math.pow(1 - p, 3);
          setN(value * eased);
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      cancelAnimationFrame(reset);
    };
  }, [value, duration]);
  const shown = format ? format(n) : Math.round(n).toLocaleString("en-LK");
  return (
    <span ref={ref} className="tnum">
      {prefix}
      {shown}
      {suffix}
    </span>
  );
}
