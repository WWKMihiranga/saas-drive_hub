"use client";
import Link from "next/link";
import { useState } from "react";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import type { Branch, StaffMember } from "@/lib/types";
import { removeStaff, saveBookingRules } from "@/lib/data/owner";
import { attempt } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";
import { useSchoolView } from "@/lib/hooks";
import { Card, PageHeader } from "@/components/domain/portal";
import { PersonAvatar, SchoolMark } from "@/components/ui/Brand";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { toast } from "@/components/ui/Toast";
import { LOCALE_LABEL } from "@/lib/i18n";
import { rs } from "@/lib/format";
import { BranchDialog, ProfileDialog, STAFF_ROLE_LABEL, StaffDialog } from "./SettingsDialogs";

/** Mock mode only: the demo's roster (the API sends the real one). */
const STAFF: StaffMember[] = [
  { id: "s1", name: "Pradeep Rodrigo", role: "owner", hasAccount: true },
  { id: "s2", name: "Nirosha Silva", role: "front_desk", hasAccount: true },
  { id: "s3", name: "Chandani Perera", role: "instructor", hasAccount: true },
  { id: "s4", name: "Sunil Wickramaratne", role: "instructor", hasAccount: false },
  { id: "s5", name: "Kamal Dias", role: "accountant", hasAccount: false },
];

type Open = { kind: "profile" } | { kind: "branch"; branch?: Branch } | { kind: "staff"; member?: StaffMember } | null;

export default function SettingsPage() {
  const { school, branches, data } = useSchoolView();
  // api mode: the school's saved rules and staff; mock mode: the demo's defaults.
  const [cutoff, setCutoff] = useState(data.settings?.cancelCutoffHours ?? 12);
  const [deposit, setDeposit] = useState(data.settings?.depositPercent ?? 30);
  const [limit, setLimit] = useState(data.settings?.bookingBalanceLimit ?? 25_000);
  const staff = data.staff ?? STAFF;
  // `n` remounts a form on every open, so it starts from the current values.
  const [open, setOpen] = useState<{ what: Open; n: number }>({ what: null, n: 0 });
  const show = (what: Open) => setOpen((o) => ({ what, n: o.n + 1 }));
  const close = () => setOpen((o) => ({ ...o, what: null }));
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const what = open.what;

  return (
    <>
      <PageHeader eyebrow={school.dmtReg} title="Settings" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card
          title="Public profile"
          action={
            <button className="btn btn-sm h-9 rounded-lg border-base-300 bg-base-100" onClick={() => show({ kind: "profile" })}>
              <Pencil className="size-4" aria-hidden /> Edit
            </button>
          }
        >
          <div className="flex items-center gap-4">
            <SchoolMark monogram={school.monogram} hue={school.hue} size="lg" />
            <div className="min-w-0">
              <p className="font-heading text-lg font-bold">{school.name}</p>
              <Link href={`/schools/${school.slug}/`} className="block truncate text-sm text-muted hover:underline">
                drivehub.lk/schools/{school.slug}
              </Link>
            </div>
          </div>
          <dl className="mt-5 space-y-3 text-sm">
            {[
              ["Tagline", school.tagline || "Not set"],
              ["Phone", school.phone],
              ["Languages", school.languages.map((l) => LOCALE_LABEL[l]).join(", ")],
              ["Photos", `${school.photos.length} chosen`],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-4">
                <dt className="w-24 shrink-0 text-muted">{k}</dt>
                <dd className="min-w-0 flex-1 font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="Booking rules">
          <label className="block">
            <span className="mb-1.5 flex justify-between gap-3 text-sm font-medium">
              Students can cancel free up to <span className="tnum">{cutoff} hours before</span>
            </span>
            <input type="range" min={2} max={48} step={2} value={cutoff} onChange={(e) => setCutoff(Number(e.target.value))} className="range range-primary range-sm" />
          </label>
          <label className="mt-5 block">
            <span className="mb-1.5 flex justify-between gap-3 text-sm font-medium">
              Deposit to start <span className="tnum">{deposit}%</span>
            </span>
            <input type="range" min={10} max={100} step={5} value={deposit} onChange={(e) => setDeposit(Number(e.target.value))} className="range range-primary range-sm" />
          </label>
          <label className="mt-5 block">
            <span className="mb-1.5 flex justify-between gap-3 text-sm font-medium">
              No new lessons while a student owes more than <span className="whitespace-nowrap tnum">{limit === 0 ? "anything" : rs(limit)}</span>
            </span>
            <input type="range" min={0} max={200_000} step={5_000} value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="range range-primary range-sm" />
          </label>
          <button
            className="btn btn-primary mt-6 h-11 rounded-xl"
            onClick={async () => {
              if (USE_API && !(await attempt(() => saveBookingRules({ cancelCutoffHours: cutoff, depositPercent: deposit, bookingBalanceLimit: limit }), "Couldn't save the rules"))) return;
              toast("Booking rules saved");
            }}
          >
            Save rules
          </button>
        </Card>
        <Card
          title="Branches"
          action={
            <button className="btn btn-sm h-9 rounded-lg border-base-300 bg-base-100" onClick={() => show({ kind: "branch" })}>
              <Plus className="size-4" aria-hidden /> Add
            </button>
          }
        >
          <ul className="divide-y divide-base-300">
            {branches.map((b) => (
              <li key={b.id} className="flex items-start gap-3 py-3 text-sm">
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{b.name}</p>
                  <p className="text-muted">
                    {b.address}
                    {b.hours && `, ${b.hours}`}
                  </p>
                </div>
                <button className="btn btn-text btn-sm rounded-lg" onClick={() => show({ kind: "branch", branch: b })} aria-label={`Edit ${b.name}`}>
                  <Pencil className="size-4" aria-hidden /> Edit
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card
          title="Staff and roles"
          action={
            <button className="btn btn-sm h-9 rounded-lg border-base-300 bg-base-100" onClick={() => show({ kind: "staff" })}>
              <Plus className="size-4" aria-hidden /> Add
            </button>
          }
        >
          <ul className="divide-y divide-base-300">
            {staff.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <PersonAvatar name={m.name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{m.name}</span>
                  {m.phone && <span className="block text-xs text-muted tnum">{m.phone}</span>}
                </span>
                <span className="rounded-full bg-base-200 dark:bg-base-300 px-2.5 py-1 text-xs">{STAFF_ROLE_LABEL[m.role]}</span>
                {m.role === "instructor" ? (
                  <Link href="/school/instructors/" className="btn btn-text btn-sm rounded-lg" aria-label={`Manage ${m.name} on the Instructors page`}>
                    Manage
                  </Link>
                ) : (
                  <span className="flex">
                    <button className="btn btn-text btn-sm btn-square rounded-lg" onClick={() => show({ kind: "staff", member: m })} aria-label={`Edit ${m.name}`}>
                      <Pencil className="size-4" aria-hidden />
                    </button>
                    <button className="btn btn-text btn-sm btn-square rounded-lg text-error" onClick={() => setRemoving(m)} aria-label={`Remove ${m.name}`}>
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">Staff sign in to the school office with their mobile number and an SMS code.</p>
        </Card>
      </div>

      <ProfileDialog key={`p${open.n}`} open={what?.kind === "profile"} onClose={close} school={school} />
      <BranchDialog key={`b${open.n}`} open={what?.kind === "branch"} onClose={close} branch={what?.kind === "branch" ? what.branch : undefined} />
      <StaffDialog key={`s${open.n}`} open={what?.kind === "staff"} onClose={close} member={what?.kind === "staff" ? what.member : undefined} />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.name ?? ""}?`}
        description="They can no longer sign in to your school office. Their past work stays on record."
        confirmLabel="Remove"
        onConfirm={async () => {
          const who = removing!;
          const ok = await attempt(() => removeStaff(who.id), "Couldn't remove");
          if (ok) toast("Staff member removed", `${who.name} can no longer sign in to your school office.`, "info");
        }}
      />
    </>
  );
}
