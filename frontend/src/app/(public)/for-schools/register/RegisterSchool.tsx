"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Field, Required } from "@/components/ui/Field";
import { attemptForm } from "@/lib/data/attempt";
import { ApiError } from "@/lib/data/api";
import { bootstrapAuth, refresh, requestCode, useAuth, verifyCode } from "@/lib/data/auth";
import { USE_API } from "@/lib/data/config";
import { applyForSchool, type SchoolApplicationInput } from "@/lib/data/me";
import { LOCALE_LABEL } from "@/lib/i18n";
import { cn } from "@/lib/format";
import type { Locale } from "@/lib/types";

const LOCATION = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

/**
 * For Schools "Register your school": verify the owner's mobile with an SMS code, then the school's
 * details and its first branch. The school is created pending; the owner can set it up straight away
 * while DriveHub reviews it.
 */
export function RegisterSchool() {
  const router = useRouter();
  const status = useAuth((s) => s.status);
  const me = useAuth((s) => s.me);
  useEffect(() => bootstrapAuth(), []);
  const ownsSchool = !!me?.grants.some((g) => g.role === "SCHOOL_OWNER");

  if (!USE_API)
    return (
      <Shell>
        <p className="text-muted">Registration works with the live system. In this demo, open the school dashboard from the For Schools page.</p>
      </Shell>
    );
  if (status === "unknown") return <Shell>{null}</Shell>;
  if (status !== "signedIn") return <VerifyPhone />;
  if (ownsSchool)
    return (
      <Shell>
        <p className="text-muted">You already run a school on DriveHub.</p>
        <Link href="/school/" className="btn btn-primary mt-5 h-12 rounded-xl px-6">
          Open your school office
        </Link>
      </Shell>
    );
  return <ApplicationForm onDone={async () => (await refresh(), router.push("/school/settings/"))} />;
}

function Shell({ children, title = "Register your driving school" }: { children: React.ReactNode; title?: string }) {
  return (
    <section className="mx-auto max-w-2xl px-4 pb-20 pt-10 sm:px-6">
      <p className="t-eyebrow text-accent-text">For schools</p>
      <h1 className="t-h1 mt-2">{title}</h1>
      <div className="card-surface mt-6 p-5 sm:p-8">{children}</div>
    </section>
  );
}

function VerifyPhone() {
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await f();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell>
      <p className="text-muted">Start with your own mobile number. You&apos;ll sign in to your school office with it.</p>
      <form
        className="mt-5 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => (step === "phone" ? (await requestCode(phone), setStep("code")) : await verifyCode(phone, code)));
        }}
      >
        <Field required label="Your mobile number" id="rg-phone">
          <input id="rg-phone" type="tel" inputMode="tel" autoComplete="tel" className="input field-border h-12" placeholder="077 123 4567" value={phone} disabled={step === "code"} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        {step === "code" && (
          <Field required label="6-digit code from the SMS" id="rg-code">
            <input id="rg-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input field-border h-12 tracking-[0.3em] tnum" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoFocus />
          </Field>
        )}
        {error && <p className="text-sm text-error">{error}</p>}
        <button className="btn btn-primary h-12 w-full rounded-xl" disabled={busy || (step === "phone" ? !phone.trim() : code.length !== 6)}>
          {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
          {step === "phone" ? "Send code" : "Verify and continue"}
        </button>
      </form>
    </Shell>
  );
}

function ApplicationForm({ onDone }: { onDone: () => void }) {
  const me = useAuth((s) => s.me);
  const [f, setF] = useState<SchoolApplicationInput>({ name: "", town: "", district: "", dmtReg: "", phone: "", languages: ["si"], ownerName: me?.name && !/^\+?\d/.test(me.name) ? me.name : "", address: "", location: "", hours: "Mon–Sat 6.30 am – 7 pm" });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const set = <K extends keyof SchoolApplicationInput>(k: K, v: SchoolApplicationInput[K]) => (setF((x) => ({ ...x, [k]: v })), setErrors((e) => ({ ...e, [k]: undefined })));

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = "Enter the school's name as registered with the DMT.";
    if (!f.dmtReg.trim()) e.dmtReg = "Enter the DMT registration number.";
    if (!f.town.trim()) e.town = "Enter the town.";
    if (!f.district.trim()) e.district = "Enter the district.";
    if (!f.phone.trim()) e.phone = "Enter the school's phone number.";
    if (!f.ownerName.trim()) e.ownerName = "Enter your name.";
    if (!f.address.trim()) e.branchAddress = "Enter the address.";
    const m = LOCATION.exec(f.location);
    if (!m || +m[1] < 5.7 || +m[1] > 10 || +m[2] < 79.4 || +m[2] > 82) e.location = "Paste the map location from Google Maps, for example 6.8720, 79.8890.";
    if (!f.languages.length) e.languages = "Choose at least one teaching language.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    let slug = "";
    const ok = await attemptForm(async () => (slug = (await applyForSchool(f)).slug), (k, msg) => setErrors({ [k]: msg }), "Couldn't register the school");
    setBusy(false);
    if (ok) setDone(slug);
  };

  if (done)
    return (
      <Shell title="Application received">
        <CheckCircle2 className="size-10 text-success" aria-hidden />
        <p className="mt-3 font-semibold">{f.name} is registered and waiting for DriveHub&apos;s approval.</p>
        <p className="mt-1 text-sm text-muted">Set it up now: branches, instructors, vehicles and packages. Learners can find you once it&apos;s approved; we&apos;ll tell you by SMS.</p>
        <button className="btn btn-primary mt-5 h-12 rounded-xl px-6" onClick={onDone}>
          Open your school office
        </button>
      </Shell>
    );

  const aria = (k: string) => ({ id: `rg-${k}`, "aria-invalid": !!errors[k] || undefined });
  return (
    <Shell>
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field required label="School name" id="rg-name" error={errors.name} className="sm:col-span-2">
            <input {...aria("name")} className="input field-border h-12" maxLength={160} value={f.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field required label="DMT registration number" id="rg-dmtReg" error={errors.dmtReg}>
            <input {...aria("dmtReg")} className="input field-border h-12 uppercase" placeholder="DMT/WP/DS/0412" maxLength={40} value={f.dmtReg} onChange={(e) => set("dmtReg", e.target.value)} />
          </Field>
          <Field required label="School phone" id="rg-phone2" error={errors.phone}>
            <input {...aria("phone2")} type="tel" inputMode="tel" className="input field-border h-12" placeholder="011 281 4412" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field required label="Town" id="rg-town" error={errors.town}>
            <input {...aria("town")} className="input field-border h-12" maxLength={80} value={f.town} onChange={(e) => set("town", e.target.value)} />
          </Field>
          <Field required label="District" id="rg-district" error={errors.district}>
            <input {...aria("district")} className="input field-border h-12" maxLength={80} value={f.district} onChange={(e) => set("district", e.target.value)} />
          </Field>
          <Field required label="Your name (owner)" id="rg-ownerName" error={errors.ownerName} className="sm:col-span-2">
            <input {...aria("ownerName")} className="input field-border h-12" maxLength={120} value={f.ownerName} onChange={(e) => set("ownerName", e.target.value)} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium">
            Teaching languages
            <Required />
          </legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(LOCALE_LABEL) as Locale[]).map((l) => {
              const on = f.languages.includes(l);
              return (
                <button key={l} type="button" aria-pressed={on} onClick={() => set("languages", on ? f.languages.filter((x) => x !== l) : [...f.languages, l])} className={cn("h-10 rounded-full border px-4 text-sm", on ? "border-transparent bg-primary font-semibold text-[#161a2b]" : "border-base-300")}>
                  {LOCALE_LABEL[l]}
                </button>
              );
            })}
          </div>
          {errors.languages && <p className="mt-1.5 text-sm text-error">{errors.languages}</p>}
        </fieldset>
        <div className="grid grid-cols-1 gap-4 border-t border-base-300 pt-4 sm:grid-cols-2">
          <p className="text-sm font-semibold sm:col-span-2">Main branch</p>
          <Field required label="Address" id="rg-address" error={errors.branchAddress} className="sm:col-span-2">
            <input {...aria("address")} className="input field-border h-12" maxLength={200} value={f.address} onChange={(e) => set("address", e.target.value)} />
          </Field>
          <Field required label="Map location" id="rg-location" error={errors.location} hint="In Google Maps, right-click your school and click the numbers to copy them.">
            <input {...aria("location")} inputMode="decimal" className="input field-border h-12 tnum" placeholder="6.8720, 79.8890" value={f.location} onChange={(e) => set("location", e.target.value)} />
          </Field>
          <Field label="Opening hours" id="rg-hours">
            <input id="rg-hours" className="input field-border h-12" maxLength={120} value={f.hours} onChange={(e) => set("hours", e.target.value)} />
          </Field>
        </div>
        <button className="btn btn-primary h-12 w-full rounded-xl" onClick={submit} disabled={busy}>
          {busy && <span className="loading loading-spinner loading-sm" aria-hidden />}
          Register school
        </button>
        <p className="text-center text-xs text-muted">You start on the Starter plan. DriveHub checks your DMT registration before you go live.</p>
      </div>
    </Shell>
  );
}
