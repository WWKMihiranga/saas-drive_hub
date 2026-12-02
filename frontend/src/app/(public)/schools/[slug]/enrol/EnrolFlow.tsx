"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ShieldCheck } from "lucide-react";
import { useDemo } from "@/lib/store";
import { PackageCard } from "@/components/domain/PackageCard";
import { START_LABEL, StartingPoint } from "@/components/domain/StartingPoint";
import { MockPayHere } from "@/components/domain/MockPayHere";
import { Lottie } from "@/components/lottie/Lottie";
import { successAnimation } from "@/components/lottie/animations";
import { SchoolMark } from "@/components/ui/Brand";
import { Select } from "@/components/ui/Select";
import { ageOn } from "@/lib/dates";
import { FRESH_START, LICENCE_RULES, checkPriorLicence, checkStartPoint, type FieldErrors } from "@/lib/rules";
import { isHeavy, packageTitle } from "@/lib/licence";
import { PriorLicenceFields } from "@/components/domain/PriorLicenceFields";
import { cn, rs } from "@/lib/format";
import type { Locale, Package, PaymentMethod, PriorLicence, School, StartPoint, StartStage } from "@/lib/types";
import { USE_API } from "@/lib/data/config";
import { ApiError } from "@/lib/data/api";
import { requestCode, verifyCode } from "@/lib/data/auth";

const STEPS = ["Package", "Your stage", "Your details", "Verify phone", "Deposit", "Done"];

/** What happens next, by where the learner joined (success screen). */
const NEXT_STEPS: Record<StartStage, string[]> = {
  medical: ["Book your NTMI medical — bring your NIC", "Register with the DMT for the written test", "Start practical lessons once you have your learner's permit"],
  written: ["Register with the DMT for the written test — bring your medical", "Practise road signs and rules in the app", "Start practical lessons once you have your learner's permit"],
  training: ["Bring your learner's permit to your first lesson", "Book your first practical lesson from your dashboard", "We'll tell you the day you can sit the trial"],
  trial: ["Bring your learner's permit and NIC to the school", "Book a practice run in the trial vehicle", "The school books your DMT trial date with you"],
};
const DEMO_OTP = "246810";

interface Details {
  name: string;
  nic: string;
  dob: string;
  phone: string;
  language: Locale;
  gender: "female" | "male";
  town: string;
  guardianName: string;
  guardianPhone: string;
  consent: boolean;
}

export function EnrolFlow({ school, packages }: { school: School; packages: Package[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  // An unknown ?pkg= (e.g. an API package id while enrolment still runs on demo data) falls back to the default.
  const [pkgId, setPkgId] = useState(() => {
    const wanted = params.get("pkg");
    return packages.some((p) => p.id === wanted) ? wanted! : (packages.find((p) => p.popular)?.id ?? packages[0].id);
  });
  const pkg = packages.find((p) => p.id === pkgId)!;
  const heavy = isHeavy(pkg);
  const deposit = Math.round((pkg.price * 0.3) / 500) * 500;
  const [d, setD] = useState<Details>({ name: "", nic: "", dob: "", phone: "", language: "si", gender: "female", town: "", guardianName: "", guardianPhone: "", consent: false });
  const [errors, setErrors] = useState<Partial<Record<keyof Details, string>>>({});
  const [start, setStart] = useState<StartPoint>(FRESH_START);
  const [prior, setPrior] = useState<PriorLicence>({ category: "", date: "" });
  const [priorErr, setPriorErr] = useState<FieldErrors<PriorLicence>>({});
  const changePrior = (patch: Partial<PriorLicence>) => {
    setPrior((x) => ({ ...x, ...patch }));
    setPriorErr((e) => ({ ...e, ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])) }));
  };
  const [startErr, setStartErr] = useState<FieldErrors<StartPoint>>({});
  const changeStart = (patch: Partial<StartPoint>) => {
    setStart((x) => ({ ...x, ...patch }));
    setStartErr((e) => ({ ...e, ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])), ...(patch.startStage ? { startStage: undefined } : {}) }));
  };
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [otpErr, setOtpErr] = useState("");
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const enrol = useDemo((s) => s.enrol);
  const setSession = useDemo((s) => s.setSession);
  const [result, setResult] = useState<{ ref: string; method: PaymentMethod } | null>(null);
  const success = useMemo(() => successAnimation(), []);

  const minor = d.dob ? ageOn(d.dob, new Date()) < 18 : false;

  const validate = () => {
    const e: typeof errors = {};
    if (d.name.trim().split(" ").length < 2) e.name = "Enter your full name as on your NIC.";
    if (!/^(\d{9}[vVxX]|\d{12})$/.test(d.nic.replace(/\s/g, ""))) e.nic = "Use 9 digits + V/X, or the new 12-digit NIC.";
    if (!d.dob) e.dob = "Enter your date of birth.";
    else if (ageOn(d.dob, new Date()) < 17) e.dob = "You must be 17 or older to register for the written test.";
    else if (heavy && checkPriorLicence(prior, d.dob).dob) e.dob = checkPriorLicence(prior, d.dob).dob;
    else if (start.startStage === "trial" && ageOn(d.dob, new Date()) < (heavy ? LICENCE_RULES.minAgeHeavy : LICENCE_RULES.minAgeTrial))
      e.dob = `The DMT trial is from age ${heavy ? LICENCE_RULES.minAgeHeavy : LICENCE_RULES.minAgeTrial}. Go back and choose "I have my learner's permit".`;
    if (!/^0?7\d{8}$/.test(d.phone.replace(/\s/g, ""))) e.phone = "Enter a Sri Lankan mobile number, e.g. 077 123 4567.";
    if (minor && !d.guardianName) e.guardianName = "A parent or guardian is required for students under 18.";
    if (minor && !/^0?7\d{8}$/.test(d.guardianPhone.replace(/\s/g, ""))) e.guardianPhone = "Enter the guardian's mobile number.";
    if (!d.consent) e.consent = "Please agree so the school can see your details.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const field = (k: keyof Details) => ({
    value: d[k] as string,
    onChange: (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD((x) => ({ ...x, [k]: ev.target.value })),
    "aria-invalid": !!errors[k],
    "aria-describedby": errors[k] ? `${k}-err` : undefined,
  });

  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-6 sm:px-6">
      <Link href={`/schools/${school.slug}/`} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-base-content">
        <ArrowLeft className="size-4" aria-hidden /> {school.name}
      </Link>
      <div className="mt-4 flex items-center gap-3">
        <SchoolMark monogram={school.monogram} hue={school.hue} size="sm" />
        <h1 className="t-h1">Enrol at {school.name}</h1>
      </div>

      {/* Progress */}
      <ol className="mt-6 flex items-center gap-2" aria-label="Enrolment steps">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 flex-col gap-1.5" aria-current={i === step ? "step" : undefined}>
            <span className={cn("h-1.5 rounded-full transition-colors duration-500", i <= step ? "bg-primary" : "bg-base-300")} />
            <span className={cn("hidden text-xs sm:block", i === step ? "font-semibold" : "text-muted")}>{s}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-muted sm:hidden">
        Step {step + 1} of {STEPS.length}: <span className="font-semibold text-base-content">{STEPS[step]}</span>
      </p>

      <div className="mt-8">
        {step === 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {packages.map((p) => (
              <PackageCard key={p.id} pkg={p} hue={school.hue} selected={p.id === pkgId} onEnrol={() => setPkgId(p.id)} cta="Choose" />
            ))}
          </div>
        )}

        {step === 1 && (
          <div className="card-surface p-5 sm:p-6">
            <StartingPoint legend="Where are you in the licence process?" value={start} onChange={changeStart} errors={startErr} idPrefix="enrol-start" heavy={heavy} />
            {heavy && (
              <div className="mt-6 border-t border-base-300 pt-6">
                <PriorLicenceFields value={prior} onChange={changePrior} errors={priorErr} idPrefix="enrol-prior" />
              </div>
            )}
            <p className="mt-4 text-xs text-muted">Already done some steps elsewhere? {school.name} checks your medical or permit at your first visit.</p>
          </div>
        )}

        {step === 2 && (
          <form
            noValidate
            className="card-surface space-y-5 p-5 sm:p-6"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!validate()) return;
              if (USE_API) {
                // Real SMS code (the local API's code is fixed: 246810).
                setBusy(true);
                try {
                  await requestCode(d.phone, "enrol");
                } catch (err) {
                  setErrors({ phone: (err as Error).message });
                  return;
                } finally {
                  setBusy(false);
                }
              }
              setStep(3);
            }}
            id="details-form"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Full name (as on NIC)" error={errors.name} id="name" className="sm:col-span-2">
                <input id="name" className="input field-border h-12" autoComplete="name" {...field("name")} />
              </Field>
              <Field label="NIC number" error={errors.nic} id="nic">
                <input id="nic" className="input field-border h-12" inputMode="text" placeholder="e.g. 200112345678" {...field("nic")} />
              </Field>
              <Field label="Date of birth" error={errors.dob} id="dob">
                <input id="dob" type="date" className="input field-border h-12" {...field("dob")} />
              </Field>
              <Field label="Mobile number" error={errors.phone} id="phone" hint="We'll send a code to verify it.">
                <input id="phone" type="tel" className="input field-border h-12" inputMode="tel" autoComplete="tel" placeholder="077 123 4567" {...field("phone")} />
              </Field>
              <Field label="Home town" id="town">
                <input id="town" className="input field-border h-12" autoComplete="address-level2" {...field("town")} />
              </Field>
              <Field label="Preferred language" id="language">
                <Select<Locale>
                  id="language"
                  label="Preferred language"
                  value={d.language}
                  onChange={(v) => setD((x) => ({ ...x, language: v }))}
                  options={[
                    { value: "si", label: "සිංහල", hint: "Sinhala" },
                    { value: "ta", label: "தமிழ்", hint: "Tamil" },
                    { value: "en", label: "English" },
                  ]}
                />
              </Field>
              <Field label="Instructor preference" id="gender" hint="Schools try to match where possible.">
                <Select<Details["gender"]>
                  id="gender"
                  label="Instructor preference"
                  value={d.gender}
                  onChange={(v) => setD((x) => ({ ...x, gender: v }))}
                  options={[
                    { value: "female", label: "Female instructor" },
                    { value: "male", label: "Any instructor" },
                  ]}
                />
              </Field>
            </div>
            {minor && (
              <div className="rounded-2xl border border-warning/40 bg-warning/10 p-4">
                <p className="text-sm font-semibold">You're under 18 — add a parent or guardian</p>
                <p className="text-sm text-muted">They'll get read-only access to your progress and payments.</p>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Guardian's name" error={errors.guardianName} id="guardianName">
                    <input id="guardianName" className="input field-border h-12" {...field("guardianName")} />
                  </Field>
                  <Field label="Guardian's mobile" error={errors.guardianPhone} id="guardianPhone">
                    <input id="guardianPhone" type="tel" className="input field-border h-12" {...field("guardianPhone")} />
                  </Field>
                </div>
              </div>
            )}
            <label className="flex items-start gap-3">
              <input type="checkbox" className="checkbox checkbox-primary mt-0.5" checked={d.consent} onChange={(e) => setD((x) => ({ ...x, consent: e.target.checked }))} aria-invalid={!!errors.consent} />
              <span className="text-sm">
                I agree to share my name, NIC, date of birth and phone number with {school.name} for my enrolment. I can withdraw this from my profile at any time.
                {errors.consent && <span className="mt-1 block text-error">{errors.consent}</span>}
              </span>
            </label>
          </form>
        )}

        {step === 3 && (
          <div className="card-surface p-6 text-center">
            <ShieldCheck className="mx-auto size-10 text-success" aria-hidden />
            <p className="mt-3 font-semibold">Enter the 6-digit code sent to {d.phone || "your phone"}</p>
            <p className="text-sm text-muted">
              Demo code: <span className="font-mono font-semibold text-base-content">{DEMO_OTP}</span>
            </p>
            <div className="mt-5 flex justify-center gap-2" role="group" aria-label="Verification code">
              {otp.map((v, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    otpRefs.current[i] = el;
                  }}
                  value={v}
                  inputMode="numeric"
                  maxLength={1}
                  aria-label={`Digit ${i + 1}`}
                  className="input field-border size-12 text-center font-mono text-xl sm:size-14"
                  onPaste={(e) => {
                    const txt = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
                    if (txt.length === 6) {
                      e.preventDefault();
                      setOtp(txt.split(""));
                      otpRefs.current[5]?.focus();
                    }
                  }}
                  onKeyDown={(e) => e.key === "Backspace" && !v && i > 0 && otpRefs.current[i - 1]?.focus()}
                  onChange={(e) => {
                    const c = e.target.value.replace(/\D/g, "").slice(-1);
                    setOtp((o) => o.map((x, j) => (j === i ? c : x)));
                    setOtpErr("");
                    if (c && i < 5) otpRefs.current[i + 1]?.focus();
                  }}
                />
              ))}
            </div>
            {otpErr && <p className="mt-3 text-sm text-error">{otpErr}</p>}
            <button className="btn btn-text btn-sm mt-4" onClick={() => setOtp(DEMO_OTP.split(""))}>
              Fill demo code
            </button>
          </div>
        )}

        {step === 4 && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="card-surface h-fit p-5">
              <p className="t-eyebrow text-muted">Summary</p>
              <p className="mt-2 font-heading text-lg font-bold">
                {packageTitle(pkg)} — {pkg.transmission === "auto" ? "automatic" : "manual"}
              </p>
              <dl className="mt-4 space-y-2 text-sm">
                <Row k="Starting at" v={START_LABEL[start.startStage]} />
                <Row k="Lessons" v={`${pkg.lessons} practical + ${pkg.theoryHours} h theory`} />
                <Row k="Package price" v={rs(pkg.price)} />
                <Row k="Deposit today" v={rs(deposit)} strong />
                <Row k="Balance" v={`${rs(pkg.price - deposit)} in up to 3 instalments`} />
              </dl>
            </div>
            <MockPayHere
              amount={deposit}
              merchant={school.name}
              onPaid={async (method) => {
                try {
                  const r = await enrol({
                    student: { name: d.name || "New Student", nic: d.nic, dob: d.dob || "2005-01-01", phone: d.phone, language: d.language, gender: d.gender, town: d.town || school.town, guardian: minor ? { name: d.guardianName, phone: d.guardianPhone, relation: "Guardian" } : undefined },
                    schoolId: school.id,
                    schoolSlug: school.slug,
                    packageId: pkg.id,
                    deposit,
                    method,
                    // The form's "Instructor preference" (not the learner's gender).
                    instructorPreference: d.gender === "female" ? "female" : "any",
                    consent: d.consent,
                    start,
                    prior: heavy ? prior : undefined,
                  });
                  setSession({ studentId: r.studentId, role: "student" });
                  setResult({ ref: r.ref ?? `PH-${Math.floor(100000 + Math.random() * 899999)}`, method });
                  setStep(5);
                } catch (err) {
                  // A starting-point date the API refused goes back to that step, anything else to the details.
                  const field = err instanceof ApiError ? err.problem?.parameter : undefined;
                  if (field === "startStage" || field === "medicalDate" || field === "permitDate") {
                    setStep(1);
                    setStartErr({ [field]: (err as ApiError).message });
                    return;
                  }
                  if (field === "priorCategory" || field === "priorLicenceDate") {
                    setStep(1);
                    setPriorErr({ [field === "priorCategory" ? "category" : "date"]: (err as ApiError).message });
                    return;
                  }
                  if (field === "dob") {
                    setStep(2);
                    setErrors({ dob: (err as ApiError).message });
                    return;
                  }
                  setStep(2);
                  setErrors({ name: err instanceof ApiError ? err.message : "Enrolment didn't go through. Please try again." });
                }
              }}
            />
          </div>
        )}

        {step === 5 && result && (
          <div className="card-surface p-6 text-center sm:p-10">
            <Lottie data={success} className="mx-auto w-40" label="Payment successful" />
            <h2 className="t-h2 mt-2">You're enrolled</h2>
            <p className="mx-auto mt-2 max-w-md text-muted">
              {school.name} has your details. Receipt {result.ref} for {rs(deposit)} was sent by SMS.
            </p>
            <ol className="mx-auto mt-8 max-w-md space-y-3 text-left">
              {NEXT_STEPS[start.startStage].map((s, i) => (
                <li key={s} className="flex items-center gap-3 rounded-2xl bg-base-200 p-3 text-sm">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary font-heading text-xs font-extrabold text-[#161a2b]">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
            <button className="btn btn-primary mt-8 h-12 rounded-xl px-6" onClick={() => router.push("/student/")}>
              Go to my dashboard <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>
        )}
      </div>

      {/* Step controls */}
      {step < 4 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-base-300 bg-base-100/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:static sm:mt-8 sm:border-0 sm:bg-transparent sm:p-0">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            {step > 0 && (
              <button className="btn btn-text h-12 rounded-xl" onClick={() => setStep((s) => s - 1)}>
                <ArrowLeft className="size-4" aria-hidden /> Back
              </button>
            )}
            <div className="ml-auto text-right text-sm sm:hidden">
              <span className="text-muted">Total </span>
              <span className="font-semibold tnum">{rs(pkg.price)}</span>
            </div>
            <button
              className="btn btn-primary h-12 rounded-xl px-6"
              type={step === 2 ? "submit" : "button"}
              form={step === 2 ? "details-form" : undefined}
              disabled={busy}
              onClick={async () => {
                if (step === 0) setStep(1);
                if (step === 1) {
                  const found = checkStartPoint(start, undefined, new Date(), heavy);
                  setStartErr(found);
                  // Heavy vehicle course: the light licence, held long enough (age is checked with the details).
                  const pe = heavy ? checkPriorLicence(prior) : {};
                  const priorFound: FieldErrors<PriorLicence> = { category: pe.category, date: pe.date };
                  setPriorErr(priorFound);
                  if (Object.keys(found).length === 0 && !pe.category && !pe.date) setStep(2);
                  return;
                }
                if (step === 3) {
                  if (!USE_API) {
                    if (otp.join("") === DEMO_OTP) setStep(4);
                    else setOtpErr("That code doesn't match. Use the demo code above.");
                    return;
                  }
                  setBusy(true);
                  try {
                    await verifyCode(d.phone, otp.join("")); // signs the learner in
                    setStep(4);
                  } catch (err) {
                    setOtpErr(err instanceof ApiError ? err.message : "That code doesn't match.");
                  } finally {
                    setBusy(false);
                  }
                }
              }}
            >
              {step === 3 ? (
                <>
                  <Check className="size-4" aria-hidden /> Verify
                </>
              ) : (
                <>
                  Continue <ArrowRight className="size-4" aria-hidden />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, error, id, hint, children, className }: { label: string; error?: string; id: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-err`} className="mt-1.5 text-sm text-error">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>
      )}
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{k}</dt>
      <dd className={cn("text-right", strong && "font-heading text-base font-extrabold")}>{v}</dd>
    </div>
  );
}
