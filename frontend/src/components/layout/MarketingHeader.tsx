"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu as MenuIcon, X, ArrowRight, LayoutDashboard } from "lucide-react";
import { Logo } from "@/components/ui/Brand";
import { InlinePreferences, LocaleSwitcher, ThemeToggle } from "./Controls";
import { useT } from "@/lib/i18n";
import { useDemo } from "@/lib/store";
import { USE_API } from "@/lib/data/config";
import { areasOf, useAuth } from "@/lib/data/auth";
import { cn } from "@/lib/format";

export function MarketingHeader() {
  const t = useT();
  const path = usePathname();
  const demoRole = useDemo((s) => s.session.role);
  const me = useAuth((x) => x.me);
  // api mode: the signed-in account decides where "My dashboard" goes.
  const role = USE_API ? (areasOf(me)[0] ?? "visitor") : demoRole;
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setOpen(false);
  }

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const links = [
    { href: "/schools/", label: t("nav.find") },
    { href: "/licence-guide/", label: t("nav.guide") },
    { href: "/for-schools/", label: t("nav.forSchools") },
  ];
  const home = role === "student" ? "/student/" : role === "owner" ? "/school/" : role === "instructor" ? "/instructor/" : role === "admin" ? "/admin/" : null;

  return (
    <>
      <header
        className={cn(
          "sticky top-0 z-40 transition-[background-color,box-shadow,backdrop-filter] duration-300",
          open ? "bg-page shadow-[0_1px_0_var(--color-base-300)]" : scrolled ? "bg-page/85 shadow-[0_1px_0_var(--color-base-300)] backdrop-blur-md" : "bg-transparent",
        )}
      >
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-[#161a2b]">
          Skip to content
        </a>
        <div className="mx-auto flex h-16 max-w-[75rem] items-center gap-1 px-4 min-[380px]:gap-2 sm:px-6 lg:gap-4 lg:px-8">
          {/* Menu button sits on the left on phones and tablets, matching the portal header */}
          <button
            className="btn btn-text btn-circle -ml-2 size-10 shrink-0 lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-5" /> : <MenuIcon className="size-5" />}
          </button>
          <Link href="/" className="-ml-1 shrink-0 rounded-lg p-1" aria-label="DriveHub LK home">
            <Logo />
          </Link>
          <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label="Main">
            {links.map((l) => {
              const active = path.startsWith(l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={cn(
                    "t-eyebrow rounded-[4px] px-3 py-2 transition-colors",
                    active ? "bg-primary text-[#161a2b]" : "text-base-content/80 hover:text-base-content",
                  )}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <div className="hidden sm:flex sm:items-center sm:gap-1">
              <LocaleSwitcher />
              <ThemeToggle />
            </div>
            {home ? (
              <Link href={home} className="btn btn-primary btn-sm h-10 rounded-full px-3 min-[360px]:px-4" aria-label={t("nav.dashboard")}>
                {/* Icon-only below 360px so the header fits a 320px phone */}
                <LayoutDashboard className="size-4 min-[360px]:hidden" aria-hidden />
                <span className="hidden min-[360px]:inline">{t("nav.dashboard")}</span>
                <ArrowRight className="hidden size-4 min-[360px]:block" aria-hidden />
              </Link>
            ) : (
              <Link href="/login/" className="btn btn-secondary btn-sm h-10 rounded-full px-4">
                {t("nav.login")}
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Mobile menu: full-height sheet. Rendered outside <header> on purpose: once scrolled, the
          header's backdrop-filter makes it the containing block for fixed children, which would
          collapse this sheet to the header's 64px and let the page show through. */}
      <div
        id="mobile-menu"
        className={cn(
          "fixed inset-x-0 bottom-0 top-16 z-40 flex flex-col overflow-y-auto overscroll-contain bg-page px-6 pb-8 pt-4 transition-[opacity,transform] duration-300 lg:hidden",
          open ? "visible translate-y-0 opacity-100" : "invisible -translate-y-2 opacity-0",
        )}
      >
        <nav className="flex flex-col" aria-label="Mobile">
          {[{ href: "/", label: "Home" }, ...links].map((l, i) => (
            <Link
              key={l.href}
              href={l.href}
              className="flex items-center justify-between border-b border-base-300 py-5 font-heading text-2xl font-extrabold uppercase"
              style={{ transitionDelay: `${i * 40}ms` }}
            >
              {l.label}
              <ArrowRight className="size-5 text-accent" aria-hidden />
            </Link>
          ))}
        </nav>
        <InlinePreferences className="mt-auto pt-8" />
      </div>
    </>
  );
}
