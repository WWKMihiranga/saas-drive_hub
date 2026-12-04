"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell, BookOpenCheck, Building2, CalendarDays, Car, ChartColumn, CirclePlus, ClipboardList, CreditCard, Gauge, GraduationCap,
  Home, LayoutDashboard, ListChecks, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, Route, Settings,
  UserRound, Users, Wallet, X, Clock3, Scale, AlarmClock, BellOff, CalendarClock, FileWarning, Flag, IdCard, ReceiptText, BookOpenText,
} from "lucide-react";
import { Logo, PersonAvatar } from "@/components/ui/Brand";
import { InlinePreferences, LocaleSwitcher, RoleSwitcher, ThemeToggle } from "./Controls";
import { USE_API } from "@/lib/data/config";
import { isGuardianOnly, useAuth } from "@/lib/data/auth";
import { usePortalSync } from "@/lib/data/usePortalSync";
import { useDemo } from "@/lib/store";
import { useMoneyAccess } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/format";
import type { Notice, NoticeKind, Role } from "@/lib/types";
import { ago, noticeHref } from "@/lib/notices";
import { useNotices } from "@/lib/useNotices";
import { Skeleton } from "@/components/ui/Skeleton";

type Area = Exclude<Role, "visitor">;
interface NavItem {
  href: string;
  label: string;
  icon: typeof Home;
  tab?: boolean;
  primary?: boolean;
  /** Sidebar section heading this item starts (school portal). */
  section?: string;
}

function useNav(area: Area): NavItem[] {
  const t = useT();
  const guardian = useAuth((s) => isGuardianOnly(s.me));
  // Expenses: the owner and accountant only (the API sends them no data otherwise).
  const money = useMoneyAccess();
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
        { href: "/school/students/", label: "Students", icon: Users, section: "Students" },
        { href: "/school/enrol/", label: "Enrol walk-in", icon: CirclePlus },
        { href: "/school/payments/", label: "Payments", icon: CreditCard, section: "Money" },
        ...(money
          ? [
              { href: "/school/expenses/", label: "Expenses", icon: ReceiptText },
              { href: "/school/cashbook/", label: "Cash book", icon: BookOpenText },
            ]
          : []),
        { href: "/school/packages/", label: "Packages", icon: ClipboardList, section: "School" },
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

  const renderNav = (onNavigate?: () => void, rail = true) => (
    <nav className="flex flex-col gap-0.5" aria-label={`${areaTitle} navigation`}>
      {nav.map((n) => {
        const active = isActive(n.href);
        const link = (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            title={collapsed ? n.label : undefined}
            className={cn(
              "group flex h-10 shrink-0 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
              rail && "md:max-xl:justify-center md:max-xl:px-0",
              active ? "bg-primary text-[#161a2b]" : "text-base-content/75 hover:bg-base-200 hover:text-base-content",
              rail && collapsed && "xl:justify-center xl:px-0",
            )}
          >
            <n.icon className={cn("size-[1.15rem] shrink-0", !active && "group-hover-wiggle")} aria-hidden />
            <span className={cn("truncate whitespace-nowrap", rail && "md:max-xl:sr-only", rail && collapsed && "xl:sr-only")}>{n.label}</span>
          </Link>
        );
        if (!n.section) return link;
        // A short heading in the full sidebar; a thin divider on the icon rail.
        const label = rail ? cn("md:max-xl:hidden", collapsed && "xl:hidden") : "";
        const line = rail ? cn("hidden md:max-xl:block", collapsed && "xl:block") : "hidden";
        return (
          <div key={n.href} className="contents">
            <p className={cn("t-eyebrow mb-1 mt-4 px-3 text-[0.68rem] text-muted", label)}>{n.section}</p>
            <span className={cn("mx-3 my-2 h-px shrink-0 bg-base-300", line)} aria-hidden />
            {link}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-base-200">
      {/* Sidebar (tablet and small laptop: icon rail, xl desktop: full and collapsible) */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col overflow-hidden border-r border-base-300 bg-base-100 py-4 transition-[width] duration-300 md:flex",
          // Full sidebar from xl only (icon rail on tablets and small laptops). Mutually exclusive: two xl:w-* utilities at once resolve by stylesheet order, not class order.
          "md:w-[72px]",
          collapsed ? "xl:w-[72px]" : "xl:w-[264px]",
        )}
      >
        <Link href="/" className="mx-3 mb-5 flex h-10 shrink-0 items-center px-2" aria-label="DriveHub LK home">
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
        <div className={cn("hidden shrink-0 px-3", !collapsed && "xl:block")}>
          <p className="t-eyebrow mb-2 truncate px-3 text-muted">{areaTitle}</p>
        </div>
        {/* Only the menu scrolls; the logo and the profile stay put. */}
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden pl-3 pr-1.5">{renderNav()}</div>
        <div className="mx-3 mt-3 shrink-0 space-y-2 border-t border-base-300 pt-3">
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
            {/* Desktop: notifications first and the account menu at the far right; phones and tablets keep account, then bell. */}
            <div className="ml-auto flex shrink-0 items-center gap-0.5 min-[380px]:gap-1">
              <RoleSwitcher className="lg:order-last" />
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
            {renderNav(() => setSheet(false), false)}
            <InlinePreferences className="mt-auto pt-6" />
          </div>
        </div>
      )}
    </div>
  );
}

/** What each kind of notification shows: solid tone chip with a contrasting icon (never a tint of its own colour). */
const NOTICE_ICON: Record<NoticeKind, typeof Bell> = {
  general: Bell,
  exam: CalendarClock,
  lesson: Car,
  deadline: AlarmClock,
  trial: Flag,
  payment: Wallet,
  vehicle: FileWarning,
  instructor: IdCard,
};
const TONE_CHIP: Record<Notice["tone"], string> = {
  info: "bg-info text-info-content",
  warning: "bg-warning text-warning-content",
  success: "bg-success text-success-content",
  error: "bg-error text-error-content",
};

/** Instructor and platform admin: no stored notifications yet (fixed reminders, as before). */
const STATIC_NOTICES: Partial<Record<Area, Notice[]>> = {
  admin: [{ id: "a1", audience: "school", ownerId: "", kind: "general", tone: "info", title: "New school application", body: "Pearl City Heavy Vehicle School", date: "", read: false }],
  instructor: [{ id: "i1", audience: "school", ownerId: "", kind: "lesson", tone: "info", title: "Today: lessons scheduled", body: "First pickup at 6.30 am", date: "", read: false }],
};

function NotificationsBell({ area }: { area: Area }) {
  const stored = useNotices(area === "student" ? "student" : "owner");
  const own = area === "student" || area === "owner";
  const items = own ? stored.items : (STATIC_NOTICES[area] ?? []);
  const unread = own ? stored.unread : items.length;
  const [open, setOpen] = useState(false);
  // Unread when the panel opened: they keep their marker until it closes, then show as read.
  const [fresh, setFresh] = useState<Set<string>>(new Set());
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
  const toggle = () => {
    if (!open) {
      setFresh(new Set(items.filter((n) => !n.read).map((n) => n.id)));
      if (own) stored.markRead();
    }
    setOpen((o) => !o);
  };
  const isNew = (n: Notice) => (open ? fresh.has(n.id) : !n.read);

  return (
    <div ref={ref} className="relative lg:order-first">
      <button className="btn btn-text btn-circle relative size-10" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} aria-expanded={open} aria-haspopup="dialog" onClick={toggle}>
        <Bell className="icon-hover-wiggle size-5" aria-hidden />
        {unread > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-accent ring-2 ring-base-100" aria-hidden />}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 top-full z-50 mt-2 w-[22rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-base-300 bg-base-100 shadow-float">
          <div className="flex items-center justify-between gap-3 border-b border-base-300 px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            {fresh.size > 0 && <span className="rounded-full bg-base-200 dark:bg-base-300 px-2 py-0.5 text-xs font-medium tnum">{fresh.size} new</span>}
          </div>
          {items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-base-200 dark:bg-base-300">
                <BellOff className="size-5 text-muted" aria-hidden />
              </span>
              <p className="text-sm font-semibold">You&apos;re all caught up</p>
              <p className="text-xs text-muted">{area === "student" ? "Exam dates, deadlines and payment reminders show up here." : "Document expiry and school alerts show up here."}</p>
            </div>
          ) : (
            <ul className="max-h-[min(70vh,26rem)] overflow-y-auto overscroll-contain p-1.5">
              {items.map((n) => {
                const Icon = NOTICE_ICON[n.kind ?? "general"];
                const href = own ? noticeHref(area === "student" ? "student" : "owner", n.kind) : undefined;
                const body = (
                  <>
                    <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg", TONE_CHIP[n.tone])}>
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className={cn("text-sm leading-snug", isNew(n) ? "font-semibold" : "font-medium")}>{n.title}</span>
                        {isNew(n) && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-label="New" />}
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-muted">{n.body}</span>
                      {n.date && <span className="mt-1 block text-[0.7rem] text-muted">{ago(n.date)}</span>}
                    </span>
                  </>
                );
                return (
                  <li key={n.id}>
                    {href ? (
                      <Link href={href} onClick={() => setOpen(false)} className="flex gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-base-200 focus-visible:bg-base-200">
                        {body}
                      </Link>
                    ) : (
                      <div className="flex gap-3 rounded-xl px-2.5 py-2.5">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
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
