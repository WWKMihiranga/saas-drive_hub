"use client";
import { useState } from "react";
import { Card, PageHeader } from "@/components/domain/portal";
import { toast } from "@/components/ui/Toast";
import { LICENCE_RULES } from "@/lib/rules";
import { RULE_LABELS, saveLicenceRules } from "@/lib/data/admin";
import { attempt } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";

const LABELS = RULE_LABELS;

export default function RulesPage() {
  // api mode: LICENCE_RULES already holds the saved library (applied when the admin data loads).
  const [rules, setRules] = useState({ ...LICENCE_RULES });
  return (
    <>
      <PageHeader eyebrow="Rules as data, not code" title="Licence rule library" sub="When the DMT changes a rule by gazette, update it here and every school and student date recalculates without a new release." />
      <Card>
        <ul className="divide-y divide-base-300">
          {(Object.keys(LABELS) as (keyof typeof LICENCE_RULES)[]).map((k) => (
            <li key={k} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-medium">{LABELS[k][0]}</span>
              <span className="flex items-center gap-2">
                <input type="number" className="input field-border h-10 w-28 pe-3 text-right tnum" value={rules[k]} onChange={(e) => setRules((r) => ({ ...r, [k]: Number(e.target.value) }))} aria-label={LABELS[k][0]} />
                <span className="w-20 text-sm text-muted">{LABELS[k][1]}</span>
              </span>
            </li>
          ))}
        </ul>
        <button
          className="btn btn-primary mt-4 h-11 rounded-xl"
          onClick={async () => {
            if (USE_API && !(await attempt(() => saveLicenceRules(rules), "Couldn't save the rules"))) return;
            toast("Rule library saved", "Applies to all vehicle classes unless overridden by a school.");
          }}
        >
          Save rules
        </button>
      </Card>
    </>
  );
}
