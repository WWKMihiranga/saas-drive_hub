"use client";
import { attempt } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";
import Link from "next/link";
import { Building2, CheckCircle2, CircleDollarSign, MessageSquareText, Users, XCircle } from "lucide-react";
import { useDemo } from "@/lib/store";
import { Card, KpiTile, PageHeader } from "@/components/domain/portal";
import { MiniBars } from "@/components/domain/MiniBars";
import { SchoolMark } from "@/components/ui/Brand";
import { toast } from "@/components/ui/Toast";
import { PAGE_SIZE, Pagination, usePaged } from "@/components/ui/Pagination";
import { useState } from "react";
import type { Lead } from "@/lib/types";
import { LEAD_STATUS_LABEL, LeadDialog } from "./AdminDialogs";
import { CLASS_LABEL, fmtDate, rs } from "@/lib/format";

const PRICE = { starter: 4900, growth: 9900, multi: 19900 };

export default function AdminHome() {
  const data = useDemo((s) => s.data);
  const setStatus = useDemo((s) => s.setSchoolStatus);
  // `n` remounts the follow-up form on every open.
  const [lead, setLead] = useState<{ lead: Lead | null; n: number }>({ lead: null, n: 0 });
  const active = data.schools.filter((s) => s.status === "active");
  const pending = data.schools.filter((s) => s.status === "pending");
  const apps = usePaged(pending, 5);
  const leads = usePaged(data.leads, PAGE_SIZE.short);
  // api mode: plan prices, the growth series and SMS usage come from the API; mock mode keeps the demo figures.
  const price: Record<string, number> = data.plans ? Object.fromEntries(data.plans.map((p) => [p.code, p.price])) : PRICE;
  const mrr = active.reduce((a, s) => a + (price[s.plan] ?? 0), 0);
  const students = new Set(data.enrolments.filter((e) => e.status === "active").map((e) => e.studentId)).size;
  const growth = data.platform?.growth ?? ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"].map((m, i) => ({ label: m, value: [1, 2, 3, 4, 6, active.length][i] }));
  const liveDelta = USE_API ? data.platform?.liveDelta : 17;
  const sms = data.platform ? data.platform.smsSentThisMonth.toLocaleString("en-US") : "2,318";
  const smsHint = `of ${(data.platform ? data.platform.smsAllowance : 6000).toLocaleString("en-US")} in plans`;

  return (
    <>
      <PageHeader eyebrow="DriveHub platform" title="Overview" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiTile label="Live schools" value={active.length} icon={Building2} delta={liveDelta} hint={liveDelta === undefined ? undefined : "this month"} />
        <KpiTile label="Active students" value={students} icon={Users} />
        <KpiTile label="Monthly recurring revenue" value={rs(mrr)} icon={CircleDollarSign} />
        <KpiTile label="SMS sent this month" value={sms} icon={MessageSquareText} hint={smsHint} />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Card title="Applications to review" className="xl:col-span-2">
          {pending.length === 0 && <p className="text-sm text-muted">No applications waiting. Nice.</p>}
          <div id={apps.anchor} className="scroll-mt-24" />
          <ul className="space-y-3">
            {apps.items.map((s) => (
              <li key={s.id} className="flex flex-col gap-4 rounded-2xl border border-base-300 p-4 sm:flex-row sm:items-center">
                <SchoolMark monogram={s.monogram} hue={s.hue} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold">{s.name}</p>
                  <p className="text-muted">
                    {s.town}. Teaches {s.classes.map((c) => CLASS_LABEL[c]).join(", ")}. Applied {s.appliedAt ? fmtDate(s.appliedAt) : "recently"}
                  </p>
                  <p className="mt-1 text-xs">
                    DMT registration <span className="font-mono">{s.dmtReg}</span>. Documents: business registration, owner NIC
                  </p>
                </div>
                <div className="flex gap-2">
                  <button className="btn btn-text h-10 rounded-xl text-error" onClick={async () => (await attempt(() => setStatus(s.id, "suspended"), "Couldn't update the school")) && toast("Application rejected", `${s.name} has been told why by email.`, "warning")}>
                    <XCircle className="size-4" aria-hidden /> Reject
                  </button>
                  <button className="btn btn-primary h-10 rounded-xl" onClick={async () => (await attempt(() => setStatus(s.id, "active"), "Couldn't update the school")) && toast("School approved", `${s.name} is live and can take enrolments.`)}>
                    <CheckCircle2 className="size-4" aria-hidden /> Approve
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <Pagination paged={apps} noun="applications" />
          <Link href="/admin/tenants/" className="mt-4 inline-block text-sm font-semibold text-accent-text">
            All schools →
          </Link>
        </Card>
        <Card title="Live schools">
          <MiniBars data={growth} format={(n) => String(n)} height={180} />
        </Card>
      </div>
      <Card title="Demo requests from schools" className="mt-5">
        <div id={leads.anchor} className="scroll-mt-24" />
        {data.leads.length === 0 ? (
          <p className="text-sm text-muted">None yet. Try the form on the For Schools page.</p>
        ) : (
          <ul className="divide-y divide-base-300">
            {leads.items.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{l.school}</span>: {l.name}, {l.town}
                  {l.note && <span className="block truncate text-xs text-muted">{l.note}</span>}
                </span>
                <span className="text-muted tnum">{l.phone}</span>
                {USE_API && (
                  <button className="btn btn-sm h-8 rounded-lg border-base-300 bg-base-100" onClick={() => setLead({ lead: l, n: lead.n + 1 })}>
                    {LEAD_STATUS_LABEL[l.status ?? "new"]}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <Pagination paged={leads} noun="requests" />
      </Card>
      <LeadDialog key={lead.n} open={!!lead.lead} onClose={() => setLead((x) => ({ ...x, lead: null }))} lead={lead.lead} />
    </>
  );
}
