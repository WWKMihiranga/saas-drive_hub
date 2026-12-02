"use client";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { attempt, attemptForm } from "@/lib/data/attempt";
import { RULE_LABELS, followUpLead, loadSchoolRules, saveSchoolRules, type SchoolRule } from "@/lib/data/admin";
import { cn } from "@/lib/format";
import type { Lead, LeadStatus, LicenceRuleKey, School } from "@/lib/types";

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = { new: "New", contacted: "Contacted", converted: "Registered", closed: "Closed" };

function Footer({ onClose, onSave, busy, label }: { onClose: () => void; onSave: () => void; busy: boolean; label: string }) {
  return (
    <div className="flex justify-end gap-2">
      <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
        Cancel
      </button>
      <button className="btn btn-primary h-11 rounded-xl px-6" onClick={onSave} disabled={busy}>
        {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
        {label}
      </button>
    </div>
  );
}

/** "Follow up": where the conversation with a school that asked for a demo stands. */
export function LeadDialog({ open, onClose, lead }: { open: boolean; onClose: () => void; lead: Lead | null }) {
  const [status, setStatus] = useState<LeadStatus>(lead?.status ?? "new");
  const [note, setNote] = useState(lead?.note ?? "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!lead) return;
    setBusy(true);
    const ok = await attempt(() => followUpLead(lead.id, status, note.trim()), "Couldn't save");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast("Lead updated");
  };
  return (
    <Dialog open={open} onClose={onClose} size="sm" title={lead ? `${lead.school}` : ""} description={lead ? `${lead.name}, ${lead.town} · ${lead.phone}` : undefined} footer={<Footer onClose={onClose} onSave={save} busy={busy} label="Save" />}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Status">
          {(Object.keys(LEAD_STATUS_LABEL) as LeadStatus[]).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={status === s} onClick={() => setStatus(s)} className={cn("h-11 rounded-xl border text-sm", status === s ? "border-transparent bg-primary font-semibold text-[#161a2b]" : "border-base-300")}>
              {LEAD_STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <Field label="Note" id="lead-note" hint="Send them drivehub.lk/for-schools/register to sign up themselves.">
          <textarea id="lead-note" className="textarea field-border min-h-24 w-full" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

/** A school's own values for the licence rules (for example a higher monthly intake the DMT allowed). Blank = the platform default. */
export function SchoolRulesDialog({ open, onClose, school }: { open: boolean; onClose: () => void; school: School | null }) {
  const [rules, setRules] = useState<SchoolRule[] | null>(null);
  const [values, setValues] = useState<Partial<Record<LicenceRuleKey, string>>>({});
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open || !school) return;
    let live = true;
    loadSchoolRules(school.id).then(
      (r) => {
        if (!live) return;
        setRules(r);
        setValues(Object.fromEntries(r.map((x) => [x.key, x.override === undefined ? "" : String(x.override)])));
      },
      (e) => {
        toast("Couldn't load the rules", (e as Error).message, "warning");
        onClose();
      },
    );
    return () => {
      live = false;
    };
  }, [open, school, onClose]);

  const save = async () => {
    if (!school || !rules) return;
    const body: Partial<Record<LicenceRuleKey, number | null>> = {};
    for (const r of rules) {
      const v = (values[r.key] ?? "").trim();
      body[r.key] = v === "" ? null : Number(v);
    }
    setBusy(true);
    const ok = await attemptForm(() => saveSchoolRules(school.id, body), (f, m) => setErrors({ [f]: m }), "Couldn't save the rules");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast("School rules saved", "They apply from today.");
  };

  return (
    <Dialog open={open} onClose={onClose} title={school ? `${school.name}: own rules` : ""} description="Leave blank to follow the platform default. Changes apply from today." footer={<Footer onClose={onClose} onSave={save} busy={busy || !rules} label="Save" />}>
      {!rules ? (
        <p className="py-6 text-center text-sm text-muted">Loading…</p>
      ) : (
        <ul className="divide-y divide-base-300">
          {rules.map((r) => (
            <li key={r.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <label htmlFor={`sr-${r.key}`} className="text-sm">
                <span className="block font-medium">{RULE_LABELS[r.key]?.[0] ?? r.key}</span>
                <span className="text-xs text-muted">
                  Default {r.platformDefault} {RULE_LABELS[r.key]?.[1]}
                </span>
                {errors[r.key] && <span className="block text-xs text-error">{errors[r.key]}</span>}
              </label>
              <input
                id={`sr-${r.key}`}
                type="number"
                inputMode="numeric"
                className="input field-border h-11 w-full tnum sm:w-32"
                placeholder={String(r.platformDefault)}
                value={values[r.key] ?? ""}
                onChange={(e) => (setValues((v) => ({ ...v, [r.key]: e.target.value })), setErrors({}))}
              />
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
