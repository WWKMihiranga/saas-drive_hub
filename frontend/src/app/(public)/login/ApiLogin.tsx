"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Check, Loader2, ShieldCheck } from "lucide-react";
import { ROLE_META } from "@/components/layout/Controls";
import { Reveal } from "@/components/motion/Reveal";
import { Photo } from "@/components/ui/Photo";
import { ApiError } from "@/lib/data/api";
import { areasOf, demoAccounts, passwordSignIn, requestCode, verifyCode, type DemoAccount, type Me } from "@/lib/data/auth";
import { AREA_HOME } from "@/lib/data/usePortalSync";

/** The local API's fixed code (no SMS provider yet); only used for the one-tap demo accounts. */
const DEMO_OTP = "246810";

const BLURB: Record<keyof typeof ROLE_META, string> = {
  student: "See your licence journey, book lessons and pay instalments.",
  owner: "Run the day: calendar, students, payments and compliance.",
  instructor: "Today's run sheet, attendance and skill ratings in the car.",
  admin: "Approve schools, manage plans and the licence rule library.",
};

/** api mode: real sign-in (mobile number + one-time code), plus one-tap demo accounts when the local API offers them. */
export function ApiLogin() {
  const router = useRouter();
  const params = useSearchParams();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState<DemoAccount[]>([]);

  useEffect(() => {
    demoAccounts().then(setDemo).catch(() => setDemo([]));
  }, []);

  const go = (me: Me) => {
    const next = params.get("next");
    const area = areasOf(me)[0];
    router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : area ? AREA_HOME[area] : "/");
  };

  const run = async (f: () => Promise<void>) => {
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

  const sendCode = () =>
    run(async () => {
      await requestCode(phone);
      setStep("code");
    });

  const verify = () => run(async () => go(await verifyCode(phone, code)));

  const quick = (a: DemoAccount) =>
    run(async () => {
      if (a.email && a.password) return go(await passwordSignIn(a.email, a.password));
      await requestCode(a.phone!);
      go(await verifyCode(a.phone!, DEMO_OTP));
    });

  return (
    <div className="mx-auto grid max-w-[75rem] grid-cols-1 gap-10 px-4 pb-20 pt-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:px-8">
      <div className="min-w-0">
        <p className="t-eyebrow text-accent-text">Log in</p>
        <h1 className="t-h1 mt-2 uppercase">Welcome back</h1>
        <p className="mt-3 max-w-md text-muted">Sign in with your mobile number. We&apos;ll text you a one-time code.</p>

        <form
          noValidate
          className="card-surface mt-8 space-y-4 p-5 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (step === "phone") sendCode();
            else verify();
          }}
        >
          {step === "phone" ? (
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Mobile number</span>
              <input
                className="input field-border h-12"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="077 123 4567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? "login-err" : undefined}
              />
            </label>
          ) : (
            <div>
              <p className="flex items-center gap-2 text-sm font-medium">
                <ShieldCheck className="size-4 text-success" aria-hidden /> Enter the 6-digit code sent to {phone}
              </p>
              <input
                className="input field-border mt-2 h-12 text-center font-mono text-xl tracking-[0.5em]"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                aria-label="Verification code"
                aria-invalid={!!error}
                aria-describedby={error ? "login-err" : undefined}
              />
              <button type="button" className="btn btn-text btn-sm mt-2" onClick={() => (setStep("phone"), setCode(""), setError(""))}>
                Use a different number
              </button>
            </div>
          )}
          {error && (
            <p id="login-err" className="text-sm text-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-primary h-12 w-full rounded-xl" disabled={busy || (step === "phone" ? !phone.trim() : code.length !== 6)}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : step === "phone" ? <ArrowRight className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
            {step === "phone" ? "Send code" : "Verify and sign in"}
          </button>
        </form>

        {demo.length > 0 && (
          <>
            <p className="t-eyebrow mt-10 text-muted">Demo accounts on this machine</p>
            <div className="mt-3 space-y-3">
              {demo.map((a, i) => {
                const r = ROLE_META[a.role];
                return (
                  <Reveal key={a.role} delay={i * 60}>
                    <button className="card-surface lift group flex w-full items-center gap-4 p-4 text-left sm:p-5" disabled={busy} onClick={() => quick(a)}>
                      <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-content">
                        <r.icon className="size-6" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-heading font-bold">{r.label}</span>
                        <span className="block text-sm text-muted">{BLURB[a.role]}</span>
                        <span className="mt-1 block text-xs font-medium text-muted">
                          as {a.name} · {a.phone ?? a.email}
                        </span>
                      </span>
                      <ArrowRight className="size-5 shrink-0 text-accent transition-transform group-hover:translate-x-1" aria-hidden />
                    </button>
                  </Reveal>
                );
              })}
            </div>
          </>
        )}
      </div>
      <Photo name="womanAtWheel" className="hidden aspect-[4/5] lg:block" priority sizes="560px" />
    </div>
  );
}
