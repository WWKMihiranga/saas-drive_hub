"use client";
import Link from "next/link";
import { isGuardianOnly, useAuth } from "@/lib/data/auth";
import { Card } from "./portal";

/** Pages only the student uses (booking, account settings): a guardian sees why, not an error. */
export function GuardianGate({ what, children }: { what: string; children: React.ReactNode }) {
  const guardian = useAuth((s) => isGuardianOnly(s.me));
  if (!guardian) return <>{children}</>;
  return (
    <Card>
      <p className="font-semibold">Only the student can {what}.</p>
      <p className="mt-1 text-sm text-muted">As their guardian you can follow their lessons, progress and payments.</p>
      <Link href="/student/" className="btn btn-primary mt-4 h-11 rounded-xl">
        Back to their home
      </Link>
    </Card>
  );
}

export const useIsGuardian = () => useAuth((s) => isGuardianOnly(s.me));
