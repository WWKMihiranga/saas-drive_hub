"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useDemo } from "@/lib/store";
import { toast } from "@/components/ui/Toast";
import { USE_API } from "./config";
import { areasOf, bootstrapAuth, useAuth } from "./auth";
import { loadPortal, sessionFor, type Area } from "./portal";

export const AREA_HOME: Record<Area, string> = { student: "/student/", owner: "/school/", instructor: "/instructor/", admin: "/admin/" };

/**
 * api mode: make sure the user is signed in and may open `area`, then load the area's snapshot
 * into the store. Signed out: go to /login (and come back). Wrong area: go to one they can open.
 * Returns true when the portal can render. In mock mode it is always true.
 */
export function usePortalSync(area: Area): boolean {
  const router = useRouter();
  const path = usePathname();
  const status = useAuth((s) => s.status);
  const me = useAuth((s) => s.me);
  const [loaded, setLoaded] = useState<string | null>(null);

  useEffect(() => {
    if (!USE_API) return;
    if (status === "unknown") {
      bootstrapAuth();
      return;
    }
    if (status === "signedOut") {
      router.replace(`/login/?next=${encodeURIComponent(path)}`);
      return;
    }
    const session = sessionFor(area, me);
    if (!session) {
      const other = areasOf(me)[0];
      router.replace(other ? AREA_HOME[other] : "/login/");
      return;
    }
    const key = `${me?.id}:${area}:${session.schoolId}`;
    if (loaded === key) return;
    let cancelled = false;
    loadPortal(session)
      .then((data) => {
        if (cancelled) return;
        useDemo.setState({ data, session, hydrated: true });
        setLoaded(key);
      })
      .catch((e: Error) => !cancelled && toast("Couldn't load your data", e.message, "warning"));
    return () => {
      cancelled = true;
    };
  }, [status, me, area, path, router, loaded]);

  if (!USE_API) return true;
  const session = sessionFor(area, me);
  return status === "signedIn" && !!session && loaded === `${me?.id}:${area}:${session.schoolId}`;
}
