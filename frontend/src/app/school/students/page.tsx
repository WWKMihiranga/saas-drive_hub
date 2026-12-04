"use client";
import { packageTitle } from "@/lib/licence";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronRight, Search, UserPlus, Users } from "lucide-react";
import { useSchoolView } from "@/lib/hooks";
import { EmptyState, PageHeader, ReadinessBadge } from "@/components/domain/portal";
import { PersonAvatar } from "@/components/ui/Brand";
import { PAGE_SIZE, Pagination, usePaged } from "@/components/ui/Pagination";
import { STAGES, balance } from "@/lib/rules";
import { useT, type I18nKey } from "@/lib/i18n";
import { cn, rs } from "@/lib/format";
import type { Stage } from "@/lib/types";

export default function StudentsPage() {
  const t = useT();
  const { data, enrolments } = useSchoolView();
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<Stage | "">("");
  const rows = useMemo(
    () =>
      enrolments
        .map((e) => ({ e, s: data.students.find((x) => x.id === e.studentId)!, p: data.packages.find((x) => x.id === e.packageId)! }))
        .filter(({ s, e }) => (!stage || e.stage === stage) && (!q || s.name.toLowerCase().includes(q.toLowerCase()) || s.phone.replace(/\s/g, "").includes(q.replace(/\s/g, ""))))
        .sort((a, b) => a.s.name.localeCompare(b.s.name)),
    [enrolments, data, q, stage],
  );
  const paged = usePaged(rows, PAGE_SIZE.rows, `${q}|${stage}`);

  return (
    <>
      <PageHeader
        eyebrow={`${enrolments.length} enrolments`}
        title="Students"
        actions={
          <Link href="/school/enrol/" className="btn btn-primary h-11 rounded-xl">
            <UserPlus className="size-4" aria-hidden /> Enrol walk-in
          </Link>
        }
      />
      <div id={paged.anchor} className="mb-4 flex scroll-mt-24 flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Search students</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input className="input field-border h-11 rounded-xl ps-10" placeholder="Search by name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {(["", ...STAGES] as const).map((s) => (
            <button key={s || "all"} onClick={() => setStage(s)} aria-pressed={stage === s} className={cn("h-11 shrink-0 rounded-full border px-4 text-sm", stage === s ? "border-transparent bg-[#161a2b] font-semibold text-white dark:bg-primary dark:text-[#0e111b]" : "border-base-300 bg-base-100")}>
              {s ? t(`stage.${s}` as I18nKey) : "All"}
            </button>
          ))}
        </div>
      </div>

      {/* Table on tablet/desktop */}
      <div className={cn("card-surface hidden overflow-hidden", rows.length > 0 && "md:block")}>
        <table className="w-full text-sm">
          <thead className="bg-base-200 text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Student</th>
              <th className="px-4 py-3 font-semibold">Package</th>
              <th className="px-4 py-3 font-semibold">Stage</th>
              <th className="hidden px-4 py-3 font-semibold lg:table-cell">Readiness</th>
              <th className="px-4 py-3 text-right font-semibold">Balance</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody className="divide-y divide-base-300">
            {paged.items.map(({ e, s, p }) => (
              <tr key={e.id} className="group hover:bg-base-200/60">
                <td className="px-4 py-3">
                  <Link href={`/school/student/?id=${e.id}`} className="flex items-center gap-3">
                    <PersonAvatar name={s.name} size="sm" />
                    <span>
                      <span className="block font-semibold">{s.name}</span>
                      <span className="block text-xs text-muted">{s.phone}</span>
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-3">
                  {packageTitle(p)} ({p.transmission})
                </td>
                <td className="px-4 py-3">
                  <span className="whitespace-nowrap rounded-full bg-base-200 dark:bg-base-300 px-2.5 py-1 text-xs font-medium">{t(`stage.${e.stage}` as I18nKey)}</span>
                </td>
                <td className="hidden px-4 py-3 lg:table-cell">{e.permitDate ? <ReadinessBadge skills={e.skills} licensed={e.stage === "licensed"} /> : <span className="text-xs text-muted">No permit yet</span>}</td>
                <td className={cn("px-4 py-3 text-right font-semibold tnum", balance(e) > 0 && data.payments.some((x) => x.enrolmentId === e.id && x.status === "overdue") && "text-error")}>{rs(balance(e))}</td>
                <td className="pr-3">
                  <Link href={`/school/student/?id=${e.id}`} aria-label={`Open ${s.name}`}>
                    <ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards on phones */}
      <ul className="space-y-2 md:hidden">
        {paged.items.map(({ e, s, p }) => (
          <li key={e.id}>
            <Link href={`/school/student/?id=${e.id}`} className="card-surface flex items-center gap-3 p-4">
              <PersonAvatar name={s.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{s.name}</p>
                <p className="text-xs text-muted">
                  {packageTitle(p)}, {t(`stage.${e.stage}` as I18nKey)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold tnum">{rs(balance(e))}</p>
                <p className="text-[0.68rem] text-muted">balance</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <Pagination paged={paged} noun="students" />
      {rows.length === 0 &&
        (enrolments.length ? (
          <EmptyState icon={Search} title="No students match">
            Try another name, phone number or stage.
          </EmptyState>
        ) : (
          <EmptyState
            icon={Users}
            title="No students yet"
            action={
              <Link href="/school/enrol/" className="btn btn-primary h-11 rounded-xl">
                <UserPlus className="size-4" aria-hidden /> Enrol walk-in
              </Link>
            }
          >
            Learners who enrol online from your public profile, and walk-ins you add here, show up in this list.
          </EmptyState>
        ))}
    </>
  );
}
