"use client";
import { setPackageVisible } from "@/lib/data/owner";
import { attempt } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";
import { useState } from "react";
import { ClipboardList, Eye, EyeOff, Pencil, Plus, Users } from "lucide-react";
import { useSchoolView } from "@/lib/hooks";
import { Card, PageHeader } from "@/components/domain/portal";
import { PackageCard } from "@/components/domain/PackageCard";
import { ROW_BTN, RowActions, ViewBar, ViewTable, useViewMode } from "@/components/domain/ViewToggle";
import { ClassIcon } from "@/components/domain/bits";
import { CategoryIcon } from "@/components/domain/CategoryIcon";
import { HEAVY, categoriesOf, isHeavy, packageTitle } from "@/lib/licence";
import { cn, rs } from "@/lib/format";
import { toast } from "@/components/ui/Toast";
import type { Package } from "@/lib/types";
import { PackageDialog } from "./PackageDialog";

export default function PackagesPage() {
  const { packages, enrolments } = useSchoolView();
  const [localHidden, setHidden] = useState<Record<string, boolean>>({});
  // api mode: visibility is saved on the package; mock mode: local to this page.
  const hidden: Record<string, boolean> = USE_API ? Object.fromEntries(packages.map((p) => [p.id, p.visible === false])) : localHidden;
  // `n` remounts the form on every open, so it starts from the package's current values.
  const [dialog, setDialog] = useState<{ open: boolean; pkg?: Package; n: number }>({ open: false, n: 0 });
  const openDialog = (pkg?: Package) => setDialog((d) => ({ open: true, pkg, n: d.n + 1 }));
  const [view, setView] = useViewMode("packages");
  const students = (p: Package) => enrolments.filter((e) => e.packageId === p.id).length;
  const toggleHidden = async (p: Package) => {
    if (USE_API && !(await attempt(() => setPackageVisible(p.id, !!hidden[p.id]), "Couldn't update the package"))) return;
    setHidden((h) => ({ ...h, [p.id]: !h[p.id] }));
    toast(hidden[p.id] ? "Package visible" : "Package hidden", hidden[p.id] ? "Learners can enrol online again." : "Existing students are not affected.", "info");
  };
  return (
    <>
      <PageHeader
        eyebrow="Shown on your public profile"
        title="Packages and pricing"
        sub="Prices in LKR. Deposits are 30% by default; instalments up to three."
        actions={
          <button className="btn btn-primary h-11 rounded-xl" onClick={() => openDialog()}>
            <Plus className="size-4" aria-hidden /> Add package
          </button>
        }
      />
      {packages.length === 0 && (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-base-200 dark:bg-base-300">
            <ClipboardList className="size-6" aria-hidden />
          </span>
          <p className="font-semibold">No packages yet</p>
          <p className="max-w-sm text-sm text-muted">Add the courses you sell. They show on your public profile, where learners can enrol online.</p>
          <button className="btn btn-primary mt-2 h-11 rounded-xl" onClick={() => openDialog()}>
            <Plus className="size-4" aria-hidden /> Add package
          </button>
        </Card>
      )}
      {packages.length > 0 && (
        <ViewBar mode={view} onChange={setView} label="Packages view">
          {(() => {
            const off = packages.filter((p) => hidden[p.id]).length;
            return off ? `${packages.length - off} shown on your public profile, ${off} hidden` : `All ${packages.length} shown on your public profile`;
          })()}
        </ViewBar>
      )}
      {view === "grid" ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {packages.map((p) => (
            <li key={p.id}>
              <PackageTile pkg={p} hidden={!!hidden[p.id]} students={students(p)} onEdit={() => openDialog(p)} onToggle={() => toggleHidden(p)} />
            </li>
          ))}
        </ul>
      ) : view === "table" && packages.length > 0 ? (
        <ViewTable
          label="Packages"
          head={
            <>
              <th>Package</th>
              <th className="hidden xl:table-cell">Licence</th>
              <th className="hidden lg:table-cell">Course</th>
              <th className="text-right">Price</th>
              <th className="hidden text-right sm:table-cell">Students</th>
              <th className="hidden lg:table-cell">On profile</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </>
          }
        >
          {packages.map((p) => (
            <tr key={p.id} className={cn(hidden[p.id] && "text-muted")}>
              <td>
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-pkg-tint">
                    {isHeavy(p) ? <CategoryIcon code={categoriesOf(p).find((c) => HEAVY.includes(c)) ?? "C1"} className="size-5 text-pkg-ink" /> : <ClassIcon cls={p.cls} className="size-5 text-pkg-ink" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold sm:whitespace-nowrap">
                      {packageTitle(p)} {p.transmission === "auto" ? "Auto" : "Manual"}
                      {p.popular && <span className="ml-2 hidden rounded-[4px] sm:inline bg-[#161a2b] px-1.5 py-0.5 align-middle text-[0.6rem] font-bold uppercase tracking-wider text-primary dark:bg-primary dark:text-[#0e111b]">Most chosen</span>}
                    </span>
                    <span className="block truncate text-xs text-muted">{p.name}</span>
                  </span>
                </div>
              </td>
              <td className="hidden xl:table-cell">{categoriesOf(p).join(", ")}</td>
              <td className="hidden whitespace-nowrap lg:table-cell tnum">
                {p.lessons} lessons, {p.theoryHours} h theory
                <span className="block text-xs text-muted">{p.durationWeeks} weeks{p.instalments ? ", instalments" : ""}</span>
              </td>
              <td className="whitespace-nowrap text-right font-semibold tnum">{rs(p.price)}</td>
              <td className="hidden text-right sm:table-cell tnum">{students(p)}</td>
              <td className="hidden lg:table-cell">
                <span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium", hidden[p.id] ? "bg-base-200 dark:bg-base-300" : "bg-success text-success-content")}>{hidden[p.id] ? "Hidden" : "Shown"}</span>
              </td>
              <td>
                <RowActions>
                  <button className={ROW_BTN} onClick={() => openDialog(p)} aria-label={`Edit ${p.name}`} title="Edit">
                    <Pencil className="size-4" aria-hidden />
                  </button>
                  <button className={ROW_BTN} onClick={() => toggleHidden(p)} aria-label={`${hidden[p.id] ? "Show" : "Hide"} ${p.name}`} title={hidden[p.id] ? "Show on your profile" : "Hide from your profile"}>
                    {hidden[p.id] ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
                  </button>
                </RowActions>
              </td>
            </tr>
          ))}
        </ViewTable>
      ) : (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {packages.map((p) => (
          <div key={p.id} className={hidden[p.id] ? "opacity-50" : ""}>
            <PackageCard pkg={p} />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 px-1 text-sm">
              <span className="text-muted">{students(p)} students</span>
              <div className="flex">
                <button className="btn btn-text btn-sm rounded-lg" onClick={() => openDialog(p)} aria-label={`Edit ${p.name}`}>
                  <Pencil className="size-4" aria-hidden /> Edit
                </button>
                <button className="btn btn-text btn-sm rounded-lg" onClick={() => toggleHidden(p)}>
                  {hidden[p.id] ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
                  {hidden[p.id] ? "Show" : "Hide"}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      )}
      <PackageDialog key={dialog.n} open={dialog.open} pkg={dialog.pkg} onClose={() => setDialog((d) => ({ ...d, open: false }))} />
    </>
  );
}

/** Grid view: a compact tile with what tells packages apart (course, gearbox, price, students) and its actions. */
function PackageTile({ pkg, hidden, students, onEdit, onToggle }: { pkg: Package; hidden: boolean; students: number; onEdit: () => void; onToggle: () => void }) {
  const icon = "size-6 text-pkg-ink";
  return (
    <article className={cn("card-surface flex h-full flex-col p-4", hidden && "opacity-60")}>
      <div className="flex items-start justify-between gap-2">
        {/* The same brand tint as the full card. */}
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-pkg-tint">
          {isHeavy(pkg) ? <CategoryIcon code={categoriesOf(pkg).find((c) => HEAVY.includes(c)) ?? "C1"} className={icon} /> : <ClassIcon cls={pkg.cls} className={icon} />}
        </span>
        {hidden ? <span className="badge badge-sm rounded-full border-transparent bg-base-200 text-base-content">Hidden</span> : pkg.popular && <span className="rounded-[4px] bg-[#161a2b] px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-primary dark:bg-primary dark:text-[#0e111b]">Most chosen</span>}
      </div>
      <p className="mt-3 font-heading text-sm font-bold uppercase leading-tight break-words">
        {packageTitle(pkg)} <span className="font-extrabold">{pkg.transmission === "auto" ? "Auto" : "Manual"}</span>
      </p>
      <p className="mt-0.5 truncate text-xs text-muted" title={pkg.name}>
        {pkg.name}
      </p>
      <p className="mt-3 font-heading text-lg font-extrabold leading-none tnum">{rs(pkg.price)}</p>
      <p className="mt-1 text-xs text-muted tnum">
        {pkg.lessons} lessons, {pkg.durationWeeks} wks
      </p>
      <div className="min-h-3 flex-1" aria-hidden />
      <div className="flex items-center justify-between gap-1 border-t border-base-300 pt-2.5">
        <span className="flex items-center gap-1 text-xs text-muted tnum" title={`${students} students`}>
          <Users className="size-3.5" aria-hidden />
          {students}
          <span className="sr-only"> students</span>
        </span>
        <span className="flex">
          <button className="btn btn-text btn-square btn-sm size-9 rounded-lg" onClick={onEdit} aria-label={`Edit ${pkg.name}`} title="Edit">
            <Pencil className="size-4" aria-hidden />
          </button>
          <button className="btn btn-text btn-square btn-sm size-9 rounded-lg" onClick={onToggle} aria-label={`${hidden ? "Show" : "Hide"} ${pkg.name}`} title={hidden ? "Show on your profile" : "Hide from your profile"}>
            {hidden ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
          </button>
        </span>
      </div>
    </article>
  );
}
