"use client";
import { attempt } from "@/lib/data/attempt";
import Link from "next/link";
import { useDemo } from "@/lib/store";
import { PageHeader, StatusBadge } from "@/components/domain/portal";
import { SchoolMark } from "@/components/ui/Brand";
import { toast } from "@/components/ui/Toast";
import { PAGE_SIZE, Pagination, usePaged } from "@/components/ui/Pagination";
import { useCallback, useState } from "react";
import { Scale } from "lucide-react";
import { USE_API } from "@/lib/data/config";
import type { School } from "@/lib/types";
import { SchoolRulesDialog } from "../AdminDialogs";

export default function TenantsPage() {
  const data = useDemo((s) => s.data);
  const setStatus = useDemo((s) => s.setSchoolStatus);
  const [rules, setRules] = useState<{ school: School | null; n: number }>({ school: null, n: 0 });
  const closeRules = useCallback(() => setRules((r) => ({ ...r, school: null })), []);
  const paged = usePaged(data.schools, PAGE_SIZE.rows);
  return (
    <>
      <PageHeader eyebrow="Tenants" title="Schools" sub="Each school's data is isolated. Support can only open a school's account when the owner grants time-limited access." />
      <div id={paged.anchor} className="card-surface scroll-mt-24 divide-y divide-base-300 overflow-hidden">
        {paged.items.map((s) => {
          const students = data.enrolments.filter((e) => e.schoolId === s.id && e.status === "active").length;
          return (
            <div key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap sm:px-5">
              <SchoolMark monogram={s.monogram} hue={s.hue} size="sm" />
              <div className="min-w-[12rem] flex-1 sm:min-w-0">
                <Link href={`/schools/${s.slug}/`} className="block truncate font-semibold hover:underline">
                  {s.name}
                </Link>
                <p className="text-xs text-muted">
                  {s.town} · {s.plan} plan · {students} active {students === 1 ? "student" : "students"}
                </p>
              </div>
              <StatusBadge status={s.status} />
              {USE_API && (
                <button className="btn btn-text btn-sm btn-square rounded-lg" onClick={() => setRules((r) => ({ school: s, n: r.n + 1 }))} aria-label={`${s.name}: own licence rules`} title="Own licence rules">
                  <Scale className="size-4" aria-hidden />
                </button>
              )}
              {s.status === "active" ? (
                <button className="btn btn-text btn-sm rounded-lg text-error" onClick={async () => (await attempt(() => setStatus(s.id, "suspended"), "Couldn't update the school")) && toast("School suspended", "Its public listing is hidden; data is kept.", "warning")}>
                  Suspend
                </button>
              ) : (
                <button className="btn btn-primary btn-sm rounded-lg" onClick={async () => (await attempt(() => setStatus(s.id, "active"), "Couldn't update the school")) && toast("School activated", `${s.name} is live.`)}>
                  Activate
                </button>
              )}
            </div>
          );
        })}
      </div>
      <Pagination paged={paged} noun="schools" />
      <SchoolRulesDialog key={rules.n} open={!!rules.school} onClose={closeRules} school={rules.school} />
    </>
  );
}
