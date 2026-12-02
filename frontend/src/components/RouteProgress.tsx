"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Thin yellow bar at the top during page changes (plan 5.4). */
export function RouteProgress() {
  const path = usePathname();
  const first = useRef(true);
  const [key, setKey] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // Show briefly after each navigation (static pages arrive almost instantly).
    const start = setTimeout(() => {
      setKey((k) => k + 1);
      setVisible(true);
    }, 0);
    const t = setTimeout(() => setVisible(false), 420);
    return () => {
      clearTimeout(start);
      clearTimeout(t);
    };
  }, [path]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[90] h-[3px]">
      {visible && (
        <div
          key={key}
          className="h-full origin-left bg-primary"
          style={{ animation: "progress-grow 400ms cubic-bezier(.22,1,.36,1) forwards" }}
        />
      )}
    </div>
  );
}
