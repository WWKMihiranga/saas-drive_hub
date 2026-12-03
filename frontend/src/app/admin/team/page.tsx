"use client";
import { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, Trash2 } from "lucide-react";
import { Card, PageHeader } from "@/components/domain/portal";
import { PersonAvatar } from "@/components/ui/Brand";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { attempt, attemptForm } from "@/lib/data/attempt";
import { addAdmin, changePassword, loadAdmins, removeAdmin, type AdminAccount } from "@/lib/data/admin";
import { USE_API } from "@/lib/data/config";
import { fmtDate } from "@/lib/format";

const MIN = 12;

/** Admin "Team": the DriveHub staff who can approve schools and edit plans and rules. */
export default function TeamPage() {
  const [admins, setAdmins] = useState<AdminAccount[] | null>(null);
  const [adding, setAdding] = useState<{ open: boolean; n: number }>({ open: false, n: 0 });
  const [pw, setPw] = useState<{ open: boolean; n: number }>({ open: false, n: 0 });
  const [removing, setRemoving] = useState<AdminAccount | null>(null);
  const load = useCallback(async () => {
    if (!USE_API) return setAdmins([{ id: "a1", name: "Nadia (DriveHub)", email: "admin@drivehub.lk", you: true }]);
    try {
      setAdmins(await loadAdmins());
    } catch (e) {
      toast("Couldn't load the team", (e as Error).message, "warning");
      setAdmins([]);
    }
  }, []);
  useEffect(() => {
    // Loads once on open; the list changes only through this page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <>
      <PageHeader
        eyebrow="DriveHub staff"
        title="Team"
        sub="Admins can approve and suspend schools and change plans and licence rules."
        actions={
          <>
            <button className="btn h-11 rounded-xl border-base-300 bg-base-100" onClick={() => setPw((p) => ({ open: true, n: p.n + 1 }))}>
              <KeyRound className="size-4" aria-hidden /> Change my password
            </button>
            <button className="btn btn-primary h-11 rounded-xl" onClick={() => setAdding((a) => ({ open: true, n: a.n + 1 }))}>
              <Plus className="size-4" aria-hidden /> Add admin
            </button>
          </>
        }
      />
      <Card>
        {!admins ? (
          <p className="py-6 text-center text-sm text-muted">Loading…</p>
        ) : (
          <ul className="divide-y divide-base-300">
            {admins.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                <PersonAvatar name={a.name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">
                    {a.name} {a.you && <span className="font-normal text-muted">(you)</span>}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {a.email}
                    {a.lastLoginAt ? `, last signed in ${fmtDate(a.lastLoginAt)}` : ", not signed in yet"}
                  </span>
                </span>
                {!a.you && (
                  <button className="btn btn-text btn-sm rounded-lg text-error" onClick={() => setRemoving(a)} aria-label={`Remove ${a.name}`}>
                    <Trash2 className="size-4" aria-hidden /> Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <AddAdminDialog key={`a${adding.n}`} open={adding.open} onClose={() => setAdding((a) => ({ ...a, open: false }))} onAdded={load} />
      <PasswordDialog key={`p${pw.n}`} open={pw.open} onClose={() => setPw((p) => ({ ...p, open: false }))} />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.name ?? ""}?`}
        description="They are signed out and can no longer open the admin area."
        confirmLabel="Remove"
        onConfirm={async () => {
          const who = removing!;
          if (await attempt(() => removeAdmin(who.id), "Couldn't remove")) {
            toast("Admin removed", `${who.name} can no longer sign in.`, "info");
            await load();
          }
        }}
      />
    </>
  );
}

function AddAdminDialog({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => (setF((x) => ({ ...x, [k]: v })), setErrors((e) => ({ ...e, [k]: undefined })));
  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = "Enter their name.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) e.email = "Enter their work email.";
    if (f.password.length < MIN) e.password = `Use at least ${MIN} characters.`;
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const ok = await attemptForm(() => addAdmin({ name: f.name.trim(), email: f.email.trim(), password: f.password }), (k, m) => setErrors({ [k]: m }), "Couldn't add the admin");
    setBusy(false);
    if (!ok) return;
    onClose();
    onAdded();
    toast("Admin added", "Give them the first password in person; they should change it after signing in.");
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="Add an admin"
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={save} disabled={busy}>
            {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
            Add
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field required label="Name" id="ad-name" error={errors.name}>
          <input id="ad-name" data-autofocus className="input field-border h-12" value={f.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field required label="Work email" id="ad-email" error={errors.email}>
          <input id="ad-email" type="email" autoComplete="off" className="input field-border h-12" value={f.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field required label="First password" id="ad-password" error={errors.password} hint={`At least ${MIN} characters.`}>
          <input id="ad-password" type="password" autoComplete="new-password" className="input field-border h-12" value={f.password} onChange={(e) => set("password", e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

function PasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => (setF((x) => ({ ...x, [k]: v })), setErrors((e) => ({ ...e, [k]: undefined })));
  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.current) e.current = "Enter your current password.";
    if (f.next.length < MIN) e.next = `Use at least ${MIN} characters.`;
    else if (f.next !== f.again) e.again = "The two new passwords don't match.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const ok = await attemptForm(() => changePassword(f.current, f.next), (k, m) => setErrors({ [k]: m }), "Couldn't change your password");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast("Password changed");
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title="Change my password"
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={save} disabled={busy}>
            {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
            Change
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field required label="Current password" id="pw-current" error={errors.current}>
          <input id="pw-current" data-autofocus type="password" autoComplete="current-password" className="input field-border h-12" value={f.current} onChange={(e) => set("current", e.target.value)} />
        </Field>
        <Field required label="New password" id="pw-next" error={errors.next} hint={`At least ${MIN} characters.`}>
          <input id="pw-next" type="password" autoComplete="new-password" className="input field-border h-12" value={f.next} onChange={(e) => set("next", e.target.value)} />
        </Field>
        <Field required label="New password again" id="pw-again" error={errors.again}>
          <input id="pw-again" type="password" autoComplete="new-password" className="input field-border h-12" value={f.again} onChange={(e) => set("again", e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
