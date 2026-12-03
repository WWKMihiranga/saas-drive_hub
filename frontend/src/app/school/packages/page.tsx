"use client";
import { setPackageVisible } from "@/lib/data/owner";
import { attempt } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";
import { useState } from "react";
import { ClipboardList, Eye, EyeOff, Pencil, Plus } from "lucide-react";
import { useSchoolView } from "@/lib/hooks";
import { Card, PageHeader } from "@/components/domain/portal";
import { PackageCard } from "@/components/domain/PackageCard";
import { toast } from "@/components/ui/Toast";
import type { Package } from "@/lib/types";
import { PackageDialog } from "./PackageDialog";

export default function PackagesPage() {
  const { school, packages, enrolments } = useSchoolView();
  const [localHidden, setHidden] = useState<Record<string, boolean>>({});
  // api mode: visibility is saved on the package; mock mode: local to this page.
  const hidden: Record<string, boolean> = USE_API ? Object.fromEntries(packages.map((p) => [p.id, p.visible === false])) : localHidden;
  // `n` remounts the form on every open, so it starts from the package's current values.
  const [dialog, setDialog] = useState<{ open: boolean; pkg?: Package; n: number }>({ open: false, n: 0 });
  const openDialog = (pkg?: Package) => setDialog((d) => ({ open: true, pkg, n: d.n + 1 }));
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {packages.map((p) => (
          <div key={p.id} className={hidden[p.id] ? "opacity-50" : ""}>
            <PackageCard pkg={p} hue={school.hue} />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 px-1 text-sm">
              <span className="text-muted">{enrolments.filter((e) => e.packageId === p.id).length} students</span>
              <div className="flex">
                <button className="btn btn-text btn-sm rounded-lg" onClick={() => openDialog(p)} aria-label={`Edit ${p.name}`}>
                  <Pencil className="size-4" aria-hidden /> Edit
                </button>
                <button
                  className="btn btn-text btn-sm rounded-lg"
                  onClick={async () => {
                    if (USE_API && !(await attempt(() => setPackageVisible(p.id, !!hidden[p.id]), "Couldn't update the package"))) return;
                    setHidden((h) => ({ ...h, [p.id]: !h[p.id] }));
                    toast(hidden[p.id] ? "Package visible" : "Package hidden", hidden[p.id] ? "Learners can enrol online again." : "Existing students are not affected.", "info");
                  }}
                >
                  {hidden[p.id] ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
                  {hidden[p.id] ? "Show" : "Hide"}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <PackageDialog key={dialog.n} open={dialog.open} pkg={dialog.pkg} onClose={() => setDialog((d) => ({ ...d, open: false }))} />
    </>
  );
}
