"use client";
import { GuardianGate } from "@/components/domain/GuardianGate";
import { useState } from "react";
import { Download, ShieldCheck, Trash2 } from "lucide-react";
import { useStudentView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { Card, PageHeader } from "@/components/domain/portal";
import { PersonAvatar } from "@/components/ui/Brand";
import { toast } from "@/components/ui/Toast";
import { LOCALE_LABEL } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import type { Locale } from "@/lib/types";
import { attempt } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";
import { downloadMyData, requestDeletion, setSharing, setSmsReminders } from "@/lib/data/privacy";
import { updateMyProfile } from "@/lib/data/me";
import { attemptForm } from "@/lib/data/attempt";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { Pencil } from "lucide-react";

export default function ProfilePage() {
  return (
    <GuardianGate what="change their profile and privacy settings">
      <ProfilePageInner />
    </GuardianGate>
  );
}

function ProfilePageInner() {
  const { data, student, enrolments } = useStudentView();
  const setLocale = useDemo((s) => s.setLocale);
  const locale = useDemo((s) => s.locale);
  // api mode: the saved choices; mock mode: everything shared, SMS on.
  const [consents, setConsents] = useState<Record<string, boolean>>(() => Object.fromEntries(enrolments.map((e) => [e.schoolId, data.privacy?.sharing[e.schoolId] ?? true])));
  const firstAtSchool = [...enrolments].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).filter((e, i, all) => all.findIndex((x) => x.schoolId === e.schoolId) === i);
  const [sms, setSms] = useState(data.privacy?.smsReminders ?? true);
  const [wa, setWa] = useState(false);
  const [editing, setEditing] = useState<{ name: string; town: string } | null>(null);
  const [editErr, setEditErr] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  // api mode: the language is saved to the account too, so SMS messages follow it.
  const chooseLanguage = async (l: Locale) => {
    setLocale(l);
    if (USE_API && (await attempt(() => updateMyProfile({ language: l }), "Couldn't save your language"))) toast("Language saved", "Your SMS messages will come in this language too.");
  };

  const saveDetails = async () => {
    if (!editing) return;
    if (!editing.name.trim()) return setEditErr({ name: "Enter your full name as on your NIC." });
    setSaving(true);
    const ok = await attemptForm(() => updateMyProfile({ name: editing.name.trim(), town: editing.town.trim() }), (f, m) => setEditErr({ [f]: m }), "Couldn't save your details");
    setSaving(false);
    if (ok) {
      setEditing(null);
      toast("Details saved");
    }
  };

  return (
    <>
      <PageHeader eyebrow="You own your account" title="Profile and privacy" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card
          title="Your details"
          action={
            USE_API ? (
              <button className="btn btn-sm h-9 rounded-lg border-base-300 bg-base-100" onClick={() => (setEditErr({}), setEditing({ name: student.name, town: student.town ?? "" }))}>
                <Pencil className="size-4" aria-hidden /> Edit
              </button>
            ) : undefined
          }
        >
          <div className="flex items-center gap-4">
            <PersonAvatar name={student.name} size="lg" />
            <div>
              <p className="font-heading text-lg font-bold">{student.name}</p>
              <p className="text-sm text-muted">{student.town}</p>
            </div>
          </div>
          <dl className="mt-5 divide-y divide-base-300 text-sm">
            {[
              ["NIC", student.nic],
              ["Date of birth", student.dob ? fmtDate(student.dob) : "Not given"],
              ["Mobile", student.phone],
              ["Email", student.email ?? "Not given"],
              ["Guardian", student.guardian ? `${student.guardian.name} (${student.guardian.relation})` : "Not needed (18+)"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card title="Language and reminders">
          <p className="mb-2 text-sm font-medium">App language</p>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(LOCALE_LABEL) as Locale[]).map((l) => (
              <button key={l} onClick={() => chooseLanguage(l)} aria-pressed={locale === l} className={`h-10 rounded-full border px-4 text-sm ${locale === l ? "border-transparent bg-primary font-semibold text-[#161a2b]" : "border-base-300"}`}>
                <span lang={l}>{LOCALE_LABEL[l]}</span>
              </button>
            ))}
          </div>
          <div className="mt-6 space-y-4">
            <label className="flex items-center justify-between gap-4">
              <span className="text-sm">
                <span className="block font-medium">SMS reminders</span>
                <span className="text-muted">24 hours and 2 hours before each lesson</span>
              </span>
              <input
                type="checkbox"
                className="switch switch-primary"
                checked={sms}
                onChange={async (e) => {
                  const on = e.target.checked;
                  if (USE_API && !(await attempt(() => setSmsReminders(on), "Couldn't save your reminder setting"))) return;
                  setSms(on);
                }}
              />
            </label>
            <label className="flex items-center justify-between gap-4">
              <span className="text-sm">
                <span className="block font-medium">WhatsApp reminders</span>
                <span className="text-muted">Coming in the next release</span>
              </span>
              <input type="checkbox" className="switch switch-primary" checked={wa} onChange={(e) => setWa(e.target.checked)} disabled />
            </label>
          </div>
        </Card>

        <Card title="What each school can see" className="lg:col-span-2">
          <p className="text-sm text-muted">Schools only see your details while you share them. They never see your enrolments at other schools.</p>
          <ul className="mt-4 divide-y divide-base-300">
            {/* One row per school (sharing is per school), dated from the first enrolment there. */}
            {firstAtSchool.map((e) => {
              const s = data.schools.find((x) => x.id === e.schoolId)!;
              return (
                <li key={e.id} className="flex items-center justify-between gap-4 py-3">
                  <span className="text-sm">
                    <span className="block font-medium">{s.name}</span>
                    <span className="text-muted">Name, NIC, date of birth, phone, shared since {fmtDate(e.createdAt)}</span>
                  </span>
                  <input
                    type="checkbox"
                    className="switch switch-primary"
                    aria-label={`Share details with ${s.name}`}
                    checked={consents[e.schoolId]}
                    onChange={async (ev) => {
                      const share = ev.target.checked;
                      if (USE_API && !(await attempt(() => setSharing(e.schoolId, share), "Couldn't change sharing"))) return;
                      setConsents((c) => ({ ...c, [e.schoolId]: share }));
                      toast(share ? "Sharing turned on" : "Sharing withdrawn", share ? `${s.name} can see your details again.` : `${s.name} keeps only what the law requires for your enrolment.`, "info");
                    }}
                  />
                </li>
              );
            })}
          </ul>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              className="btn h-11 rounded-xl border-base-300 bg-base-100"
              onClick={async () => {
                if (!USE_API) return toast("Export requested", "A copy of your data will be ready within 24 hours.", "info");
                // api mode: the export is ready at once, so it downloads straight away.
                if (await attempt(downloadMyData, "Couldn't download your data")) toast("Export ready", "Your data was saved as a file. Keep it private: it includes your NIC.", "info");
              }}
            >
              <Download className="size-4" aria-hidden /> Download my data
            </button>
            <button
              className="btn btn-text h-11 rounded-xl text-error"
              onClick={async () => {
                if (USE_API && !(await attempt(requestDeletion, "Couldn't send the request"))) return;
                toast("Deletion request received", "We'll confirm by SMS. Records schools must keep by law are retained.", "warning");
              }}
            >
              <Trash2 className="size-4" aria-hidden /> Delete my account
            </button>
          </div>
          <p className="mt-4 flex items-center gap-2 text-xs text-muted">
            <ShieldCheck className="size-4" aria-hidden /> Handled under Sri Lanka's Personal Data Protection Act.
          </p>
        </Card>
      </div>
      <Dialog
        open={!!editing}
        onClose={() => setEditing(null)}
        size="sm"
        title="Your details"
        description="Your school sees your new name. To change your NIC or date of birth, ask your school."
        footer={
          <div className="flex justify-end gap-2">
            <button className="btn btn-text h-11 rounded-xl" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button className="btn btn-primary h-11 rounded-xl px-6" onClick={saveDetails} disabled={saving}>
              {saving && <span className="loading loading-spinner loading-sm" aria-hidden />}
              Save
            </button>
          </div>
        }
      >
        {editing && (
          <div className="space-y-4">
            <Field required label="Full name" id="me-name" error={editErr.name}>
              <input id="me-name" data-autofocus className="input field-border h-12" maxLength={120} value={editing.name} onChange={(e) => (setEditing({ ...editing, name: e.target.value }), setEditErr({}))} />
            </Field>
            <Field label="Home town" id="me-town" error={editErr.town} hint="Used as your usual pickup point.">
              <input id="me-town" className="input field-border h-12" maxLength={80} value={editing.town} onChange={(e) => setEditing({ ...editing, town: e.target.value })} />
            </Field>
          </div>
        )}
      </Dialog>
    </>
  );
}
