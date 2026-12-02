"use client";
import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import { useDemo } from "@/lib/store";
import { USE_API } from "@/lib/data/config";
import { bootstrapAuth } from "@/lib/data/auth";
import { RouteProgress } from "./RouteProgress";
import { Toaster } from "./ui/Toast";

export function Providers({ children }: { children: React.ReactNode }) {
  const theme = useDemo((s) => s.theme);
  const locale = useDemo((s) => s.locale);

  useEffect(() => {
    useDemo.persist.rehydrate();
    // api mode: restore the signed-in session from the refresh cookie (header shows "My dashboard").
    if (USE_API) bootstrapAuth();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      root.setAttribute("data-theme", dark ? "drivehub-dark" : "drivehub");
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <MotionConfig reducedMotion="user">
      <RouteProgress />
      {children}
      <Toaster />
    </MotionConfig>
  );
}
