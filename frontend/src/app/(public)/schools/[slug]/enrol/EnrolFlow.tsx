"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Loader2, Lock, RotateCw, ShieldCheck } from "lucide-react";
import { useDemo } from "@/lib/store";
import { PackageCard } from "@/components/domain/PackageCard";
import { START_LABEL, StartingPoint } from "@/components/domain/StartingPoint";
import { MockPayHere, PAY_METHODS } from "@/components/domain/MockPayHere";
import { Lottie } from "@/components/lottie/Lottie";
import { successAnimation } from "@/components/lottie/animations";
import { SchoolMark } from "@/components/ui/Brand";
import { Select } from "@/components/ui/Select";
import { Field, describedBy } from "@/components/ui/Field";
import { isoDay } from "@/lib/dates";
import { FRESH_START, checkPriorLicence, checkStartPoint, type FieldErrors } from "@/lib/rules";
import { isHeavy, packageTitle } from "@/lib/licence";
import { PriorLicenceFields } from "@/components/domain/PriorLicenceFields";
import { cn, fmtDate, rs } from "@/lib/format";
import {
  DETAIL_ORDER,
  EMPTY_DETAILS,
  checkDetails,
  cleanNic,
  isMinor,
  dobFromNic,
  formatMobile,
  normalizeMobile,
  routeEnrolError,
  type DetailErrors,
  type DetailKey,
  type EnrolDetails,
} from "@/lib/enrolForm";
import { completeDeposit, startOnlineEnrolment } from "@/lib/data/portal";
import type { Locale, Package, PaymentMethod, PriorLicence, School, StartPoint, StartStage } from "@/lib/types";
import { USE_API } from "@/lib/data/config";
import { ApiError } from "@/lib/data/api";
import { requestCode, verifyCode } from "@/lib/data/auth";

const STEPS = ["Package", "Your stage", "Your details", "Verify phone", "Deposit", "Done"];

/** What happens next, by where the learner joined (success screen). */
const NEXT_STEPS: Record<StartStage, string[]> = {
  medical: ["Book your NTMI medical and bring your NIC", "Register with the DMT for the written test", "Start practical lessons once you have your learner's permit"],
  written: ["Register with the DMT for the written test and bring your medical", "Practise road signs and rules in the app", "Start practical lessons once you have your learner's permit"],
  training: ["Bring your learner's permit to your first lesson", "Book your first practical lesson from your dashboard", "We'll tell you the day you can sit the trial"],
  trial: ["Bring your learner's permit and NIC to the school", "Book a practice run in the trial vehicle", "The school books your DMT trial date with you"],
};
const DEMO_OTP = "246810";

const STEP_HEAD: Record<number, [string, string]> = {
  0: ["Choose your package", "Prices are for the whole course. You pay a deposit today and the balance later."],
  1: ["Where are you in the licence process?", "Start from where you are. Nothing done elsewhere is lost."],
  2: ["Your details", "As on your NIC. The school uses them to register you with the DMT."],
  3: ["Verify your phone", "So the school can reach you, and you can sign in to see your progress."],
  4: ["Pay the deposit", "Your place is held once the deposit is paid. The balance can be paid later."],
};

type Started = {
  enrolmentId: string;
  studentId: string;
  deposit?: number;
  paymentId?: string;
};

export function EnrolFlow({ school, packages }: { school: School; packages: Package[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [step, setStepRaw] = useState(0);
  const [alert, setAlert] = useState<string | null>(null);
  // Already has this course at this school: the alert points to it instead of enrolling again.
  const [alertLink, setAlertLink] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const setStep = (n: number | ((s: number) => number)) => {
    setStepRaw(n);
    setAlert(null);
    // The new step starts at its heading, not wherever the last one was scrolled to.
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  // An unknown ?pkg= (e.g. an API package id while enrolment still runs on demo data) falls back to the default.
  const [pkgId, setPkgId] = useState(() => {
    const wanted = params.get("pkg");
    return packages.some((p) => p.id === wanted) ? wanted! : (packages.find((p) => p.popular)?.id ?? packages[0].id);
  });
  const pkg = packages.find((p) => p.id === pkgId)!;
  const heavy = isHeavy(pkg);
  const deposit = depositFor(pkg.price);
  const [d, setD] = useState<EnrolDetails>(EMPTY_DETAILS);
  // Errors are worked out from the values on every render, so a fixed field clears at once. A field
  // shows its error after the learner leaves it (or presses Continue), never while they first type.
  const [touched, setTouched] = useState<Partial<Record<DetailKey, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErr, setServerErr] = useState<DetailErrors>({});
  const [dobAuto, setDobAuto] = useState(false);
  const [start, setStart] = useState<StartPoint>(FRESH_START);
  const [prior, setPrior] = useState<PriorLicence>({ category: "", date: "" });
  const [priorErr, setPriorErr] = useState<FieldErrors<PriorLicence>>({});
  const changePrior = (patch: Partial<PriorLicence>) => {
    setPrior((x) => ({ ...x, ...patch }));
    setPriorErr((e) => ({
      ...e,
      ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])),
    }));
  };
  const [startErr, setStartErr] = useState<FieldErrors<StartPoint>>({});
  const changeStart = (patch: Partial<StartPoint>) => {
    setStart((x) => ({ ...x, ...patch }));
    setStartErr((e) => ({
      ...e,
      ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])),
      ...(patch.startStage ? { startStage: undefined } : {}),
    }));
  };
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [otpErr, setOtpErr] = useState("");
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(null);
  const [started, setStarted] = useState<Started | null>(null);
  const enrol = useDemo((s) => s.enrol);
  const setSession = useDemo((s) => s.setSession);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("card");
  const [result, setResult] = useState<{
    ref: string;
    method: PaymentMethod;
  } | null>(null);
  const success = useMemo(() => successAnimation(), []);

  const live = checkDetails(d, { heavy, start, prior });
  const errorOf = (k: DetailKey) => serverErr[k] ?? (touched[k] || submitted ? live[k] : undefined);
  const minor = isMinor(d.dob);
  const nicDob = dobFromNic(d.nic);
  const payAmount = started?.deposit ?? deposit;

  const set = <K extends DetailKey>(k: K, v: EnrolDetails[K]) => {
    setD((x) => {
      const next = { ...x, [k]: v };
      // The NIC holds the date of birth: fill it in until the learner types their own.
      if (k === "nic" && (dobAuto || !x.dob)) {
        const fromNic = dobFromNic(v as string);
        next.dob = fromNic ?? (dobAuto ? "" : x.dob);
        setDobAuto(!!fromNic);
      }
      if (k === "dob") setDobAuto(false);
      return next;
    });
    setServerErr((e) => (e[k] ? { ...e, [k]: undefined } : e));
  };
  const blur = (k: DetailKey) => {
    // Leaving a field empty isn't a mistake yet: "required" errors wait for Continue.
    if (String(d[k]).trim()) setTouched((t) => (t[k] ? t : { ...t, [k]: true }));
    if (k === "phone" || k === "guardianPhone") setD((x) => ({ ...x, [k]: formatMobile(x[k]) }));
    if (k === "nic") setD((x) => ({ ...x, nic: cleanNic(x.nic) }));
  };
  const input = (k: DetailKey) => {
    const err = errorOf(k);
    return {
      id: k,
      value: d[k] as string,
      onChange: (ev: React.ChangeEvent<HTMLInputElement>) => set(k, ev.target.value),
      onBlur: () => blur(k),
      "aria-invalid": !!err || undefined,
      "aria-describedby": describedBy(k, err),
      className: "input field-border h-12",
    };
  };

  /** A refusal from the API goes back to the step and field it is about; anything else is an alert. */
  const showServerError = (err: unknown) => {
    const api = err instanceof ApiError ? err : undefined;
    const msg = api?.message || "Enrolment didn't go through. Please try again.";
    const to = routeEnrolError(api?.code, typeof api?.problem?.parameter === "string" ? api.problem.parameter : undefined, api?.status);
    if (to.step === 1) {
      setStep(1);
      if (to.start) setStartErr({ [to.start]: msg });
      if (to.prior) setPriorErr({ [to.prior]: msg });
    } else if (to.step === 2) {
      setStep(2);
      setServerErr({ [to.field]: msg });
      requestAnimationFrame(() => document.getElementById(to.field)?.focus({ preventScroll: true }));
    } else if (to.step === 3) {
      setVerifiedPhone(null);
      setOtp(["", "", "", "", "", ""]);
      setStep(3);
      setOtpErr(msg);
    } else {
      setAlert(msg);
      setAlertLink(api?.code === "already-enrolled");
    }
  };

  /** api mode: the enrolment is created once the phone is verified, before anything is paid. */
  const startEnrolment = async () => {
    if (started) return setStep(4);
    const r = await startOnlineEnrolment({
      schoolSlug: school.slug,
      packageId: pkg.id,
      name: d.name.trim().replace(/\s+/g, " "),
      nic: cleanNic(d.nic),
      dob: d.dob,
      language: d.language,
      instructorPreference: d.gender === "female" ? "female" : "any",
      town: d.town.trim() || undefined,
      guardianName: minor ? d.guardianName.trim() : undefined,
      guardianPhone: minor ? (normalizeMobile(d.guardianPhone) ?? undefined) : undefined,
      consent: d.consent,
      start,
      prior: heavy ? prior : undefined,
    });
    setStarted(r);
    setStep(4);
  };

  const submitDetails = async () => {
    setSubmitted(true);
    const first = DETAIL_ORDER.find((k) => live[k] || serverErr[k]);
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    if (!USE_API) return setStep(3);
    const phone = normalizeMobile(d.phone)!;
    setBusy(true);
    try {
      // Already verified this number (e.g. came back to fix the NIC): no second code.
      if (verifiedPhone === phone) await startEnrolment();
      else {
        await requestCode(phone, "enrol"); // the local API's code is fixed: 246810
        setStep(3);
      }
    } catch (err) {
      if (verifiedPhone === phone) showServerError(err);
      else
        setServerErr({
          phone: err instanceof ApiError ? err.message : "We couldn't send a code. Try again.",
        });
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (otp.join("").length < 6) return setOtpErr("Enter all 6 digits.");
    if (!USE_API) {
      if (otp.join("") === DEMO_OTP) setStep(4);
      else setOtpErr("That code doesn't match. Use the demo code above.");
      return;
    }
    const phone = normalizeMobile(d.phone)!;
    setBusy(true);
    try {
      if (verifiedPhone !== phone) {
        try {
          await verifyCode(phone, otp.join("")); // signs the learner in
        } catch (err) {
          setOtpErr(err instanceof ApiError ? err.message : "That code doesn't match.");
          return;
        }
        setVerifiedPhone(phone);
      }
      await startEnrolment();
    } catch (err) {
      showServerError(err);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setBusy(true);
    try {
      await requestCode(normalizeMobile(d.phone)!, "enrol");
      setOtp(["", "", "", "", "", ""]);
      setOtpErr("");
      otpRefs.current[0]?.focus();
    } catch (err) {
      setOtpErr(err instanceof ApiError ? err.message : "We couldn't send a new code. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const pay = async (method: PaymentMethod) => {
    setAlert(null);
    setBusy(true);
    try {
      if (USE_API) {
        if (!started?.paymentId) throw new Error("no-payment");
        const ref = await completeDeposit(started.paymentId, method);
        setSession({ studentId: started.studentId, role: "student" });
        setResult({ ref, method });
      } else {
        const r = await enrol({
          student: {
            name: d.name.trim(),
            nic: cleanNic(d.nic),
            dob: d.dob,
            phone: normalizeMobile(d.phone) ?? d.phone,
            language: d.language,
            gender: d.gender,
            town: d.town || school.town,
            guardian: minor
              ? {
                  name: d.guardianName,
                  phone: normalizeMobile(d.guardianPhone) ?? d.guardianPhone,
                  relation: "Guardian",
                }
              : undefined,
          },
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
        setResult({ ref: r.ref ?? demoReceipt(), method });
      }
      setStep(5);
    } catch (err) {
      // The enrolment already exists in api mode: a failed payment stays here and can be retried.
      if (USE_API || !(err instanceof ApiError)) setAlert(err instanceof ApiError ? err.message : "The payment didn't go through. Nothing was charged. Try again, or choose another way to pay.");
      else showServerError(err);
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    if (step === 0) return setStep(1);
    if (step === 1) {
      const found = checkStartPoint(start, undefined, new Date(), heavy);
      setStartErr(found);
      // Heavy vehicle course: the light licence, held long enough (age is checked with the details).
      const pe = heavy ? checkPriorLicence(prior) : {};
      setPriorErr({ category: pe.category, date: pe.date });
      if (Object.keys(found).length === 0 && !pe.category && !pe.date) setStep(2);
      return;
    }
    if (step === 2) return void submitDetails();
    if (step === 3) return void verify();
    if (step === 4) return void pay(payMethod);
  };

  const head = STEP_HEAD[step];
  const aside = step >= 1 && step <= 3;

  return (
    <div className="mx-auto max-w-5xl px-4 pb-32 pt-6 sm:px-6 sm:pb-12 lg:px-8">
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

      <div ref={topRef} className={cn("mt-8 scroll-mt-24", aside && "lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start lg:gap-8")}>
        <div className="min-w-0">
          {head && (
            <div className="mb-5">
              <h2 className="t-h3">{head[0]}</h2>
              <p className="mt-1 text-sm text-muted">{head[1]}</p>
            </div>
          )}
          {alert && (
            <div role="alert" className="mb-5 flex items-start gap-3 rounded-2xl border border-error/30 bg-error/10 p-4 text-sm">
              <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <p>{alert}</p>
                {alertLink && (
                  <Link href="/student/journey/" className="mt-2 inline-flex items-center gap-1 font-semibold text-accent-text">
                    Open my courses <ArrowRight className="size-4" aria-hidden />
                  </Link>
                )}
              </div>
            </div>
          )}

          {step === 0 && (
            // The same cards as the school profile, laid out the same way (swipe on phones).
            <div
              role="radiogroup"
              aria-label="Choose your package"
              className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 pt-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3"
            >
              {packages.map((p) => (
                <div key={p.id} className="flex w-[85%] shrink-0 snap-start sm:w-auto">
                  <PackageCard pkg={p} hue={school.hue} selected={p.id === pkgId} onSelect={() => setPkgId(p.id)} />
                </div>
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
              id="details-form"
              className="card-surface divide-y divide-base-300 px-5 sm:px-7"
              onSubmit={(e) => {
                e.preventDefault();
                void submitDetails();
              }}
            >
              <FormGroup title="About you">
                <Field required label="Full name (as on NIC)" error={errorOf("name")} id="name" className="sm:col-span-2">
                  <input {...input("name")} autoComplete="name" autoCapitalize="words" placeholder="e.g. Nimali Perera" />
                </Field>
                <Field required label="NIC number" error={errorOf("nic")} id="nic" hint="Old (9 digits + V) or new (12 digits).">
                  <input {...input("nic")} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={14} placeholder="e.g. 200112345678" />
                </Field>
                <Field required
                  label="Date of birth"
                  error={errorOf("dob")}
                  id="dob"
                  hint={dobAuto ? "Filled in from your NIC." : nicDob && d.dob && nicDob !== d.dob ? `Your NIC says ${fmtDate(nicDob)}. Check it matches.` : undefined}
                >
                  <input {...input("dob")} type="date" max={isoDay(new Date())} />
                </Field>
              </FormGroup>

              <FormGroup title="Contact">
                <Field required label="Mobile number" error={errorOf("phone")} id="phone" hint="We'll send a code to verify it.">
                  <input {...input("phone")} type="tel" inputMode="tel" autoComplete="tel-national" placeholder="077 123 4567" />
                </Field>
                <Field label="Home town" id="town" hint="Optional. Helps the school plan pick-ups.">
                  <input {...input("town")} autoComplete="address-level2" placeholder={school.town} />
                </Field>
                {minor && (
                  <div className="rounded-2xl border border-warning/40 bg-warning/10 p-4 sm:col-span-2 sm:p-5">
                    <p className="text-sm font-semibold">You're under 18, so add a parent or guardian</p>
                    <p className="text-sm text-muted">They'll get read-only access to your progress and payments.</p>
                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field required label="Guardian's name" error={errorOf("guardianName")} id="guardianName">
                        <input {...input("guardianName")} autoCapitalize="words" />
                      </Field>
                      <Field required label="Guardian's mobile" error={errorOf("guardianPhone")} id="guardianPhone">
                        <input {...input("guardianPhone")} type="tel" inputMode="tel" placeholder="077 123 4567" />
                      </Field>
                    </div>
                  </div>
                )}
              </FormGroup>

              <FormGroup title="Preferences">
                <Field label="Preferred language" id="language">
                  <Select<Locale>
                    id="language"
                    label="Preferred language"
                    value={d.language}
                    onChange={(v) => set("language", v)}
                    options={[
                      { value: "si", label: "සිංහල", hint: "Sinhala" },
                      { value: "ta", label: "தமிழ்", hint: "Tamil" },
                      { value: "en", label: "English" },
                    ]}
                  />
                </Field>
                <Field label="Instructor preference" id="gender" hint="Schools try to match where possible.">
                  <Select<EnrolDetails["gender"]>
                    id="gender"
                    label="Instructor preference"
                    value={d.gender}
                    onChange={(v) => set("gender", v)}
                    options={[
                      { value: "female", label: "Female instructor" },
                      { value: "male", label: "Any instructor" },
                    ]}
                  />
                </Field>
              </FormGroup>

              <div className="py-6">
                <label className={cn("flex cursor-pointer items-start gap-3 rounded-2xl bg-base-200 p-4", errorOf("consent") && "ring-1 ring-error")}>
                  <input
                    id="consent"
                    type="checkbox"
                    className="checkbox checkbox-primary mt-0.5"
                    checked={d.consent}
                    onChange={(e) => {
                      set("consent", e.target.checked);
                      setTouched((t) => ({ ...t, consent: true }));
                    }}
                    aria-invalid={!!errorOf("consent") || undefined}
                    aria-describedby={describedBy("consent", errorOf("consent"))}
                  />
                  <span className="text-sm leading-relaxed">
                    I agree to share my name, NIC, date of birth and phone number with {school.name} for my enrolment. I can withdraw this from my profile at any time.
                  </span>
                </label>
                {errorOf("consent") && (
                  <p id="consent-err" className="mt-1.5 text-sm text-error">
                    {errorOf("consent")}
                  </p>
                )}
              </div>
            </form>
          )}

          {step === 3 && (
            <div className="card-surface p-6 text-center sm:p-8">
              <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#161a2b] text-primary dark:bg-primary dark:text-[#161a2b]">
                <ShieldCheck className="size-6" aria-hidden />
              </span>
              <p className="mt-4 font-semibold">Enter the 6-digit code sent to {formatMobile(d.phone) || "your phone"}</p>
              <p className="mt-1 text-sm text-muted">
                Demo code: <span className="font-mono font-semibold text-base-content">{DEMO_OTP}</span>
              </p>
              <form
                id="otp-form"
                className="mt-6 flex justify-center gap-2"
                role="group"
                aria-label="Verification code"
                onSubmit={(e) => {
                  e.preventDefault();
                  void verify();
                }}
              >
                {otp.map((v, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      otpRefs.current[i] = el;
                    }}
                    value={v}
                    inputMode="numeric"
                    autoComplete={i === 0 ? "one-time-code" : "off"}
                    maxLength={1}
                    aria-label={`Digit ${i + 1}`}
                    aria-invalid={!!otpErr || undefined}
                    aria-describedby={otpErr ? "otp-err" : undefined}
                    className="input field-border size-11 text-center font-mono text-xl min-[380px]:size-12 sm:size-14"
                    onPaste={(e) => {
                      const txt = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
                      if (txt.length === 6) {
                        e.preventDefault();
                        setOtp(txt.split(""));
                        setOtpErr("");
                        otpRefs.current[5]?.focus();
                      }
                    }}
                    onKeyDown={(e) => e.key === "Backspace" && !v && i > 0 && otpRefs.current[i - 1]?.focus()}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      // SMS autofill drops the whole code into the first box.
                      if (digits.length === 6) {
                        setOtp(digits.split(""));
                        setOtpErr("");
                        otpRefs.current[5]?.focus();
                        return;
                      }
                      const c = digits.slice(-1);
                      setOtp((o) => o.map((x, j) => (j === i ? c : x)));
                      setOtpErr("");
                      if (c && i < 5) otpRefs.current[i + 1]?.focus();
                    }}
                  />
                ))}
              </form>
              {otpErr && (
                <p id="otp-err" role="alert" className="mt-3 text-sm text-error">
                  {otpErr}
                </p>
              )}
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button type="button" className="btn btn-text btn-sm" onClick={() => setOtp(DEMO_OTP.split(""))}>
                  Fill demo code
                </button>
                {USE_API && (
                  <button type="button" className="btn btn-text btn-sm" disabled={busy} onClick={() => void resend()}>
                    <RotateCw className="size-3.5" aria-hidden /> Send a new code
                  </button>
                )}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <div className="card-surface order-2 h-fit p-5 sm:p-6 md:order-none">
                <p className="t-eyebrow text-muted">Summary</p>
                <p className="mt-2 font-heading text-lg font-bold">{optionTitle(pkg)}</p>
                {extraName(pkg) && <p className="text-sm text-muted">{extraName(pkg)}</p>}
                <dl className="mt-5 space-y-2.5 text-sm">
                  <Row k="Student" v={d.name.trim()} />
                  <Row k="Starting at" v={START_LABEL[start.startStage]} />
                  <Row k="Lessons" v={`${pkg.lessons} practical + ${pkg.theoryHours} h theory`} />
                  <Row k="Package price" v={rs(pkg.price)} />
                </dl>
                <dl className="mt-4 space-y-2.5 border-t border-base-300 pt-4 text-sm">
                  <Row k="Deposit today" v={rs(payAmount)} strong />
                  <Row k="Balance" v={`${rs(Math.max(0, pkg.price - payAmount))}${pkg.instalments ? " in up to 3 instalments" : ""}`} />
                </dl>
              </div>
              <MockPayHere amount={payAmount} merchant={school.name} method={payMethod} onMethodChange={setPayMethod} />
            </div>
          )}

          {step === 5 && result && (
            <div className="card-surface mx-auto max-w-3xl p-6 text-center sm:p-10">
              <Lottie data={success} className="mx-auto w-40" label="Payment successful" />
              <h2 className="t-h2 mt-2">You're enrolled</h2>
              <p className="mx-auto mt-2 max-w-md text-muted">
                {school.name} has your details. Receipt {result.ref} for {rs(payAmount)} was sent by SMS.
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

        {/* The card the learner chose stays in view while they fill in the rest. */}
        {aside && (
          <aside className="sticky top-24 hidden lg:block" aria-label="Your package">
            <div className="mb-3 flex items-center justify-between">
              <p className="t-eyebrow text-muted">Your package</p>
              <button type="button" className="text-sm font-semibold text-accent-text" onClick={() => setStep(0)} disabled={busy}>
                Change
              </button>
            </div>
            <PackageCard pkg={pkg} hue={school.hue} />
          </aside>
        )}
      </div>

      {/* Step controls: pinned to the bottom of the screen on phones, floating under the content on
          larger screens, so Continue is always in reach without scrolling. */}
      {step < 5 && (
        // Navy on the light theme; a raised slate with an edge on the dark one, so it never sinks into the cards.
        <div className="on-band fixed inset-x-0 bottom-0 z-30 bg-band px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 text-white shadow-[0_-8px_24px_rgb(22_26_43/0.16)] dark:border-t dark:border-white/15 dark:shadow-[0_-12px_32px_rgb(0_0_0/0.55)] sm:sticky sm:bottom-4 sm:mt-8 sm:rounded-2xl sm:px-5 sm:py-3 sm:shadow-float dark:sm:border dark:sm:shadow-[0_16px_40px_rgb(0_0_0/0.6)]">
          <div className="flex items-center gap-3">
            {step > 0 && step < 4 && (
              <button type="button" className="btn btn-text h-12 shrink-0 rounded-xl px-3 text-white hover:bg-white/10 sm:px-4" onClick={() => setStep((s) => s - 1)} disabled={busy}>
                <ArrowLeft className="size-4" aria-hidden /> <span className="max-[359px]:sr-only">Back</span>
              </button>
            )}
            <div className="min-w-0 flex-1 text-right sm:text-left">
              <p className="truncate text-xs text-white/60">
                {step === 4 ? `Deposit by ${PAY_METHODS.find((m) => m.id === payMethod)?.label}` : `${packageTitle(pkg)} (${pkg.transmission === "auto" ? "auto" : "manual"})`}
              </p>
              <p className="font-heading font-extrabold tnum">{rs(step === 4 ? payAmount : pkg.price)}</p>
            </div>
            {/* Always type="button": the step changes during the click, and a submit button would then
                submit the next step's form (showing its errors before anything was typed). */}
            <button type="button" className="btn btn-primary h-12 shrink-0 rounded-xl px-5 sm:px-6" disabled={busy} onClick={next}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : step === 3 ? <Check className="size-4" aria-hidden /> : step === 4 ? <Lock className="size-4" aria-hidden /> : null}
              {step === 3 ? "Verify" : step === 4 ? (busy ? "Paying…" : `Pay ${rs(payAmount)}`) : "Continue"}
              {!busy && step < 3 && <ArrowRight className="size-4" aria-hidden />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A PayHere-style receipt number for demo payments. */
const demoReceipt = () => `PH-${Math.floor(100000 + Math.random() * 899999)}`;

/** Deposit to start, as on the school profile (the API's figure is shown once the enrolment exists). */
const depositFor = (price: number) => Math.round((price * 0.3) / 500) * 500;

const optionTitle = (p: Package) => `${packageTitle(p)} (${p.transmission === "auto" ? "automatic" : "manual"})`;
const letters = (x: string) => x.toLowerCase().replace(/[^a-z]/g, "");
/** Most package names just repeat the title ("Car — manual"): only a name that adds something. */
const extraName = (p: Package) => (letters(optionTitle(p)).startsWith(letters(p.name)) ? null : p.name);

function FormGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="py-6">
      <legend className="float-left mb-4 w-full t-eyebrow text-muted">{title}</legend>
      <div className="clear-left grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{k}</dt>
      <dd className={cn("min-w-0 text-right", strong && "font-heading text-base font-extrabold")}>{v}</dd>
    </div>
  );
}
