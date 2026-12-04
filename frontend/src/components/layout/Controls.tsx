"use client";
import { useRouter } from "next/navigation";
import { Building2, GraduationCap, Languages, Laptop, LogOut, Moon, ShieldCheck, Sun, UserRound, Car, ChevronDown } from "lucide-react";
import { useDemo, type ThemePref } from "@/lib/store";
import { LOCALE_LABEL, LOCALE_SHORT } from "@/lib/i18n";
import type { Locale, Role } from "@/lib/types";
import { Menu, MenuItem } from "@/components/ui/Popover";
import { cn } from "@/lib/format";
import { USE_API } from "@/lib/data/config";
import { areaLabel, areasOf, signOut, useAuth } from "@/lib/data/auth";
import { AREA_HOME } from "@/lib/data/usePortalSync";
import { PersonAvatar } from "@/components/ui/Brand";

export function LocaleSwitcher({ compact }: { compact?: boolean }) {
  const locale = useDemo((s) => s.locale);
  const setLocale = useDemo((s) => s.setLocale);
  return (
    <Menu
      label="Change language"
      buttonClassName="btn btn-text btn-sm h-10 gap-1.5 rounded-full px-3"
      button={
        <>
          <Languages className="size-4" aria-hidden />
          <span className={cn("text-sm font-semibold", compact && "sr-only")}>{LOCALE_SHORT[locale]}</span>
        </>
      }
    >
      {(close) =>
        (Object.keys(LOCALE_LABEL) as Locale[]).map((l) => (
          <MenuItem key={l} active={l === locale} onClick={() => (setLocale(l), close())}>
            <span lang={l}>{LOCALE_LABEL[l]}</span>
          </MenuItem>
        ))
      }
    </Menu>
  );
}

const THEME_ICON = { system: Laptop, light: Sun, dark: Moon };
const THEME_LABEL = { system: "Match my device", light: "Light", dark: "Dark" };
/** The desktop theme button's rotation: device, then light, then dark, then back to device. */
const THEME_NEXT: Record<ThemePref, ThemePref> = { system: "light", light: "dark", dark: "system" };

/**
 * Header theme switch. Desktop: a single button that rotates device → light → dark → device.
 * Tablets: three icons in one pill, the current one raised (same style as the mobile menu settings).
 */
export function ThemeToggle() {
  const theme = useDemo((s) => s.theme);
  const setTheme = useDemo((s) => s.setTheme);
  const next = THEME_NEXT[theme];
  const I = THEME_ICON[theme];
  return (
    <>
      {/* Desktop: one button that steps through device, light and dark (its icon shows the current one). */}
      <button
        type="button"
        onClick={() => setTheme(next)}
        aria-label={`Theme: ${THEME_LABEL[theme]}. Switch to ${THEME_LABEL[next].toLowerCase()}`}
        title={`Theme: ${THEME_LABEL[theme]} (click for ${THEME_LABEL[next].toLowerCase()})`}
        className="btn btn-text btn-circle hidden size-10 lg:inline-flex"
      >
        <I key={theme} className="theme-cycle-icon size-5" aria-hidden />
      </button>
      <ThemeSegments theme={theme} setTheme={setTheme} />
    </>
  );
}

/** Tablets: the three icons in one pill, the current one raised. */
function ThemeSegments({ theme, setTheme }: { theme: ThemePref; setTheme: (t: ThemePref) => void }) {
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex h-9 items-center gap-0.5 rounded-full border border-base-300 bg-base-200 p-0.5 lg:hidden">
      {(["system", "light", "dark"] as ThemePref[]).map((t) => {
        const I = THEME_ICON[t];
        const on = t === theme;
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={THEME_LABEL[t]}
            title={THEME_LABEL[t]}
            onClick={() => setTheme(t)}
            className={cn("flex size-7 items-center justify-center rounded-full transition-colors", on ? "bg-base-100 text-base-content shadow-card" : "text-muted hover:text-base-content")}
          >
            <I className="size-3.5" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}

/**
 * Language and theme as inline segmented controls, for the mobile menu sheets.
 * (Dropdowns opened from the bottom of a sheet spill off-screen on phones.)
 * Same look as the home page vehicle picker.
 */
export function InlinePreferences({ className }: { className?: string }) {
  const locale = useDemo((s) => s.locale);
  const setLocale = useDemo((s) => s.setLocale);
  const theme = useDemo((s) => s.theme);
  const setTheme = useDemo((s) => s.setTheme);
  return (
    <div className={cn("space-y-4", className)}>
      <Segmented
        label="Language"
        value={locale}
        onChange={setLocale}
        options={(Object.keys(LOCALE_LABEL) as Locale[]).map((l) => ({ value: l, label: <span lang={l}>{LOCALE_LABEL[l]}</span> }))}
      />
      <Segmented
        label="Theme"
        value={theme}
        onChange={setTheme}
        options={(["system", "light", "dark"] as ThemePref[]).map((t) => {
          const I = THEME_ICON[t];
          return { value: t, label: <><I className="size-4" aria-hidden /> {t === "system" ? "Device" : t === "light" ? "Light" : "Dark"}</> };
        })}
      />
    </div>
  );
}

function Segmented<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[] }) {
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <div className="grid grid-cols-3 gap-1 rounded-[0.9rem] bg-base-200 p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-[0.65rem] px-2 text-sm font-semibold transition-colors",
              o.value === value ? "bg-base-100 text-base-content shadow-card" : "text-muted hover:text-base-content",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export const ROLE_META: Record<Exclude<Role, "visitor">, { label: string; home: string; icon: typeof UserRound; who: string }> = {
  student: { label: "Student", home: "/student/", icon: GraduationCap, who: "Dilini Fernando" },
  owner: { label: "School owner", home: "/school/", icon: Building2, who: "Lanka Drive Academy" },
  instructor: { label: "Instructor", home: "/instructor/", icon: Car, who: "Chandani Perera" },
  admin: { label: "Platform admin", home: "/admin/", icon: ShieldCheck, who: "DriveHub team" },
};

/** Header control: the demo role picker (mock mode) or the signed-in account menu (api mode). */
export function RoleSwitcher({ className }: { className?: string }) {
  return USE_API ? <AccountMenu className={className} /> : <DemoRoleSwitcher className={className} />;
}

/** api mode: who is signed in, the portals they can open, and sign out. Same look as the demo picker. */
function AccountMenu({ className }: { className?: string }) {
  const me = useAuth((s) => s.me);
  const role = useDemo((s) => s.session.role);
  const router = useRouter();
  if (!me) return null;
  const areas = areasOf(me);
  return (
    <Menu
      label="Account"
      className={className}
      buttonClassName="btn btn-sm h-10 gap-1.5 rounded-full border-base-300 bg-base-100 px-1.5 font-semibold min-[380px]:gap-2 min-[380px]:pr-3"
      button={
        <>
          <PersonAvatar name={me.name} size="xs" />
          <span className="hidden max-w-[10rem] truncate text-sm md:inline">{me.name.split(" ")[0]}</span>
          <ChevronDown className="hidden size-4 opacity-60 min-[380px]:block" aria-hidden />
        </>
      }
    >
      {(close) => (
        <>
          <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-muted">{me.phone ?? me.email}</p>
          {areas.length > 1 &&
            areas.map((r) => {
              const M = ROLE_META[r];
              return (
                <MenuItem key={r} active={r === role} icon={<M.icon className="size-4" aria-hidden />} onClick={() => (close(), router.push(AREA_HOME[r]))}>
                  {areaLabel(r, me) ?? M.label}
                </MenuItem>
              );
            })}
          <MenuItem
            icon={<LogOut className="size-4" aria-hidden />}
            onClick={async () => {
              close();
              await signOut();
              useDemo.setState({ session: { role: "visitor", studentId: "", schoolId: "", instructorId: "" } });
              router.push("/");
            }}
          >
            Sign out
          </MenuItem>
        </>
      )}
    </Menu>
  );
}

/** Demo control: jump between the four roles without logging out (plan 1.1). */
function DemoRoleSwitcher({ className }: { className?: string }) {
  const role = useDemo((s) => s.session.role);
  const setRole = useDemo((s) => s.setRole);
  const setSession = useDemo((s) => s.setSession);
  const router = useRouter();
  const current = role === "visitor" ? null : ROLE_META[role];
  return (
    <Menu
      label="Switch demo role"
      className={className}
      buttonClassName="btn btn-sm h-10 gap-1.5 rounded-full border-base-300 bg-base-100 px-2.5 font-semibold min-[380px]:gap-2 min-[380px]:px-3"
      button={
        <>
          <span className="rounded-[4px] bg-primary px-1.5 py-px text-[0.6rem] font-extrabold uppercase tracking-wider text-[#161a2b]">Demo</span>
          <span className="hidden text-sm md:inline">{current ? current.label : "Choose a role"}</span>
          <ChevronDown className="hidden size-4 opacity-60 min-[380px]:block" aria-hidden />
        </>
      }
    >
      {(close) => (
        <>
          <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-muted">View the demo as</p>
          {(Object.keys(ROLE_META) as (keyof typeof ROLE_META)[]).map((r) => {
            const M = ROLE_META[r];
            return (
              <MenuItem
                key={r}
                active={r === role}
                icon={<M.icon className="size-4" aria-hidden />}
                onClick={() => {
                  setRole(r);
                  if (r === "student") setSession({ studentId: "stu-01" });
                  close();
                  router.push(M.home);
                }}
              >
                <span className="block leading-tight">
                  {M.label}
                  <span className="block text-xs font-normal text-muted">{M.who}</span>
                </span>
              </MenuItem>
            );
          })}
        </>
      )}
    </Menu>
  );
}
