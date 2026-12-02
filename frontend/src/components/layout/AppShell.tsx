"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell, BookOpenCheck, Building2, CalendarDays, Car, ChartColumn, CirclePlus, ClipboardList, CreditCard, Gauge, GraduationCap,
  Home, LayoutDashboard, ListChecks, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, Route, Settings,
  UserRound, Users, Wallet, X, Clock3, Scale,
} from "lucide-react";
import { Logo, PersonAvatar } from "@/components/ui/Brand";
import { InlinePreferences, LocaleSwitcher, RoleSwitcher, ThemeToggle } from "./Controls";
import { USE_API } from "@/lib/data/config";
import { isGuardianOnly, useAuth } from "@/lib/data/auth";
import { usePortalSync } from "@/lib/data/usePortalSync";
import { useDemo } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/format";
import type { Role } from "@/lib/types";
import { Skeleton } from "@/components/ui/Skeleton";

type Area = Exclude<Role, "visitor">;
interface NavItem {
  href: string;
  label: string;
  icon: typeof Home;
  tab?: boolean;
  primary?: boolean;
}

function useNav(area: Area): NavItem[] {
  const t = useT();
  const guardian = useAuth((s) => isGuardianOnly(s.me));
  switch (area) {
    case "student":
      // A guardian follows progress read-only: no booking, no account settings.
      if (guardian)
        return [
          { href: "/student/", label: t("tabs.home"), icon: Home, tab: true },
          { href: "/student/calendar/", label: t("tabs.calendar"), icon: CalendarDays, tab: true },
          { href: "/student/progress/", label: t("tabs.progress"), icon: Gauge, tab: true },
          { href: "/student/payments/", label: t("tabs.pay"), icon: Wallet, tab: true },
          { href: "/student/journey/", label: "Licence journey", icon: Route },
        ];
      return [
        { href: "/student/", label: t("tabs.home"), icon: Home, tab: true },
        { href: "/student/calendar/", label: t("tabs.calendar"), icon: CalendarDays, tab: true },
        { href: "/student/book/", label: t("tabs.book"), icon: CirclePlus, tab: true, primary: true },
        { href: "/student/progress/", label: t("tabs.progress"), icon: Gauge, tab: true },
        { href: "/student/payments/", label: t("tabs.pay"), icon: Wallet, tab: true },
        { href: "/student/journey/", label: "Licence journey", icon: Route },
        { href: "/student/profile/", label: "Profile and privacy", icon: UserRound },
      ];
    case "owner":
      return [
        { href: "/school/", label: "Dashboard", icon: LayoutDashboard },
        { href: "/school/calendar/", label: "Calendar", icon: CalendarDays },
        { href: "/school/students/", label: "Students", icon: Users },
        { href: "/school/enrol/", label: "Enrol walk-in", icon: CirclePlus },
        { href: "/school/payments/", label: "Payments", icon: CreditCard },
        { href: "/school/packages/", label: "Packages", icon: ClipboardList },
        { href: "/school/instructors/", label: "Instructors", icon: GraduationCap },
        { href: "/school/vehicles/", label: "Vehicles", icon: Car },
        { href: "/school/reports/", label: "Reports", icon: ChartColumn },
        { href: "/school/settings/", label: "Settings", icon: Settings },
      ];
    case "instructor":
      return [
        { href: "/instructor/", label: t("tabs.today"), icon: ListChecks, tab: true },
        { href: "/instructor/week/", label: "Week", icon: CalendarDays, tab: true },
        { href: "/instructor/availability/", label: t("tabs.availability"), icon: Clock3, tab: true },
      ];
    case "admin":
      return [
        { href: "/admin/", label: "Overview", icon: LayoutDashboard },
        { href: "/admin/tenants/", label: "Schools", icon: Building2 },
        { href: "/admin/plans/", label: "Plans", icon: BookOpenCheck },
        { href: "/admin/rules/", label: "Licence rules", icon: Scale },
        { href: "/admin/team/", label: "Team", icon: Users },
      ];
  }
}

const AREA_TITLE: Record<Area, string> = { student: "Student", owner: "Lanka Drive Academy", instructor: "Instructor", admin: "Platform admin" };

export function AppShell({ area, children }: { area: Area; children: React.ReactNode }) {
  const portalReady = usePortalSync(area);
  const meName = useAuth((s) => s.me?.name);
  const path = usePathname();
  const nav = useNav(area);
  const role = useDemo((s) => s.session.role);
  const setRole = useDemo((s) => s.setRole);
  const hydrated = useDemo((s) => s.hydrated);
  const data = useDemo((s) => s.data);
  const session = useDemo((s) => s.session);
  const [collapsed, setCollapsed] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setSheet(false);
  }

  // Opening a portal URL directly switches the demo role to match (mock mode; api mode checks the sign-in).
  useEffect(() => {
    if (!USE_API && hydrated && role !== area) setRole(area);
  }, [hydrated, role, area, setRole]);
  const ready = USE_API ? portalReady : hydrated;
  const guardian = useAuth((s) => isGuardianOnly(s.me));
  const pendingSchool = USE_API && area === "owner" && data.schools[0] && data.schools[0].status !== "active" ? data.schools[0] : null;
  const viewedStudent = data.students.find((s) => s.id === session.studentId);
  const areaTitle = USE_API && area === "owner" ? (data.schools[0]?.name ?? AREA_TITLE.owner) : AREA_TITLE[area];

  const isActive = (href: string) => (href.split("/").filter(Boolean).length === 1 ? path === href || path === href.slice(0, -1) : path.startsWith(href));
  const hasTabs = area === "student" || area === "instructor";
  const who = USE_API
    ? (meName ?? "")
    : area === "student"
      ? data.students.find((s) => s.id === session.studentId)?.name ?? "Student"
      : area === "instructor"
        ? data.instructors.find((i) => i.id === session.instructorId)?.name ?? "Instructor"
        : area === "owner"
          ? "Pradeep Rodrigo"
          : "Nadia (DriveHub)";

  const renderNav = (onNavigate?: () => void) => (
    <nav className="flex flex-col gap-1" aria-label={`${areaTitle} navigation`}>
      {nav.map((n) => {
        const active = isActive(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            title={collapsed ? n.label : undefined}
            className={cn(
              "group flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors md:max-xl:justify-center md:max-xl:px-0",
              active ? "bg-primary text-[#161a2b]" : "text-base-content/75 hover:bg-base-200 hover:text-base-content",
              collapsed && "xl:justify-center xl:px-0",
            )}
          >
            <n.icon className={cn("size-[1.15rem] shrink-0", !active && "group-hover-wiggle")} aria-hidden />
            <span className={cn("truncate whitespace-nowrap md:max-xl:sr-only", collapsed && "xl:sr-only")}>{n.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-base-200">
      {/* Sidebar (tablet and small laptop: icon rail, xl desktop: full and collapsible) */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col overflow-x-hidden overflow-y-auto border-r border-base-300 bg-base-100 px-3 py-4 transition-[width] duration-300 md:flex",
          // Full sidebar from xl only (icon rail on tablets and small laptops). Mutually exclusive: two xl:w-* utilities at once resolve by stylesheet order, not class order.
          "md:w-[72px]",
          collapsed ? "xl:w-[72px]" : "xl:w-[264px]",
        )}
      >
        <Link href="/" className="mb-6 flex h-10 items-center px-2" aria-label="DriveHub LK home">
          <span className={cn("md:hidden", !collapsed && "xl:inline")}>
            <Logo />
          </span>
          <span className={cn("hidden md:inline", !collapsed && "xl:hidden")}>
            <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
              <circle cx="16" cy="16" r="11.5" fill="none" stroke="#ffb800" strokeWidth="5" strokeDasharray="56 16" strokeLinecap="round" transform="rotate(-40 16 16)" />
              <circle cx="16" cy="16" r="3.2" fill="currentColor" />
            </svg>
          </span>
        </Link>
        <div className={cn("hidden", !collapsed && "xl:block")}>
          <p className="t-eyebrow mb-2 px-3 text-muted">{areaTitle}</p>
        </div>
        {renderNav()}
        <div className="mt-auto space-y-2">
          <button
            onClick={() => setCollapsed((c) => !c)}
            className={cn(
              "hidden h-10 w-full items-center gap-3 rounded-xl px-3 text-sm text-muted transition-colors hover:bg-base-200 hover:text-base-content xl:flex",
              collapsed && "justify-center px-0",
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            title={collapsed ? "Expand sidebar" : undefined}
          >
            {collapsed ? <PanelLeftOpen className="size-5 shrink-0" aria-hidden /> : <PanelLeftClose className="size-5 shrink-0" aria-hidden />}
            {!collapsed && <span className="whitespace-nowrap">Collapse</span>}
          </button>
          <div className={cn("flex items-center justify-center gap-3 rounded-2xl", !collapsed && "xl:justify-start xl:bg-base-200 xl:p-2.5")}>
            <PersonAvatar name={who} size="sm" />
            <div className={cn("hidden min-w-0 leading-tight", !collapsed && "xl:block")}>
              <p className="truncate text-sm font-semibold">{who}</p>
              <p className="truncate text-xs text-muted">{areaTitle}</p>
            </div>
          </div>
        </div>
      </aside>

      <div className={cn("transition-[padding] duration-300 md:pl-[72px]", collapsed ? "xl:pl-[72px]" : "xl:pl-[264px]")}>
        {/* Top bar */}
        <header className="sticky top-0 z-20 border-b border-base-300 bg-base-100/90 backdrop-blur-md">
          <div className="flex h-16 items-center gap-1 px-3 min-[380px]:gap-2 min-[380px]:px-4 sm:px-6">
            {!hasTabs && (
              <button className="btn btn-text btn-circle size-10 md:hidden" aria-label="Open menu" onClick={() => setSheet(true)}>
                <MenuIcon className="size-5" />
              </button>
            )}
            <Link href="/" className="md:hidden" aria-label="DriveHub LK home">
              <Logo />
            </Link>
            <div className="ml-auto flex shrink-0 items-center gap-0.5 min-[380px]:gap-1">
              <RoleSwitcher />
              <span className="hidden sm:contents">
                <LocaleSwitcher compact />
                <ThemeToggle />
              </span>
              <NotificationsBell area={area} />
            </div>
          </div>
        </header>

        <main id="main" className={cn("mx-auto w-full max-w-[80rem] px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8", hasTabs && "pb-28 md:pb-8")}>
          {ready && guardian && area === "student" && (
            <p className="mb-5 rounded-xl border border-info/30 bg-info/10 px-4 py-3 text-sm text-base-content">
              You&apos;re following {viewedStudent?.name ?? "your child"}&apos;s lessons as their guardian. You can see everything here; only they and the school can change it.
            </p>
          )}
          {ready && pendingSchool && (
            <p className="mb-5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-base-content">
              {pendingSchool.status === "pending"
                ? "Your school is waiting for DriveHub's approval. Add your branches, instructors, vehicles and packages now; learners can find you once it's approved."
                : `Your school is ${pendingSchool.status}, so learners can't find it. Contact DriveHub to sort it out.`}
            </p>
          )}
          {ready ? children : <PageSkeleton />}
        </main>
      </div>

      {/* Bottom tabs (student & instructor phones) */}
      {hasTabs && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-base-300 bg-base-100/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden" aria-label="Tabs">
          <ul className="mx-auto flex max-w-md items-stretch justify-around px-2">
            {nav
              .filter((n) => n.tab)
              .map((n) => {
                const active = isActive(n.href);
                return (
                  <li key={n.href} className="flex-1">
                    <Link
                      href={n.href}
                      aria-current={active ? "page" : undefined}
                      className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[0.68rem] font-medium", active ? "text-base-content" : "text-muted")}
                    >
                      {n.primary ? (
                        <span className="-mt-6 flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-content shadow-float">
                          <n.icon className="size-6" aria-hidden />
                        </span>
                      ) : (
                        <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-primary text-primary-content")}>
                          <n.icon className={cn("size-5", active && "icon-pop")} aria-hidden />
                        </span>
                      )}
                      <span className="leading-none">{n.label}</span>
                    </Link>
                  </li>
                );
              })}
          </ul>
        </nav>
      )}

      {/* Mobile sheet nav (school & admin) */}
      {sheet && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-[#0e111b]/50" onClick={() => setSheet(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col overflow-y-auto overscroll-contain bg-base-100 p-4 shadow-float">
            <div className="mb-4 flex items-center justify-between">
              <Logo />
              <button className="btn btn-text btn-circle size-10" onClick={() => setSheet(false)} aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            {renderNav(() => setSheet(false))}
            <InlinePreferences className="mt-auto pt-6" />
          </div>
        </div>
      )}
    </div>
  );
}

function NotificationsBell({ area }: { area: Area }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Close on outside press / Escape. (A fixed click-catcher can't be used here: the header's
  // backdrop-filter would confine it to the header's own box.)
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const items =
    area === "student"
      ? [
          { t: "Lesson confirmed", b: "Tomorrow, 7.30 am with Chandani", tone: "bg-info" },
          { t: "Earliest trial date is near", b: "You can sit your trial from next fortnight", tone: "bg-warning" },
        ]
      : area === "owner"
        ? [
            { t: "Insurance expiring", b: "WP CAX-1094 — within 3 weeks", tone: "bg-warning" },
            { t: "3 instalments overdue", b: "Reminders sent by SMS", tone: "bg-error" },
            { t: "New online enrolment", b: "Car — automatic package", tone: "bg-success" },
          ]
        : area === "admin"
          ? [{ t: "New school application", b: "Pearl City Heavy Vehicle School", tone: "bg-info" }]
          : [{ t: "Today: lessons scheduled", b: "First pickup at 6.30 am", tone: "bg-info" }];
  return (
    <div ref={ref} className="relative">
      <button className="btn btn-text btn-circle relative size-10" aria-label={`Notifications, ${items.length} new`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Bell className="icon-hover-wiggle size-5" aria-hidden />
        <span className="absolute right-2 top-2 size-2 rounded-full bg-accent ring-2 ring-base-100" aria-hidden />
      </button>
      {open && (
        <>
          <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-base-300 bg-base-100 p-2 shadow-float">
            <p className="px-3 py-2 text-sm font-semibold">Notifications</p>
            <ul>
              {items.map((n) => (
                <li key={n.t} className="flex gap-3 rounded-xl px-3 py-2.5 hover:bg-base-200">
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.tone)} aria-hidden />
                  <div>
                    <p className="text-sm font-medium">{n.t}</p>
                    <p className="text-xs text-muted">{n.b}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-9 w-56" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}
