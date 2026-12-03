"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { MessageSquareText } from "lucide-react";
import { useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { USE_API } from "@/lib/data/config";
import { attemptForm } from "@/lib/data/attempt";
import { Card, PageHeader } from "@/components/domain/portal";
import { Select } from "@/components/ui/Select";
import { START_LABEL, StartingPoint } from "@/components/domain/StartingPoint";
import { Lottie } from "@/components/lottie/Lottie";
import { successAnimation } from "@/components/lottie/animations";
import { FRESH_START, LICENCE_RULES, checkPriorLicence, checkStartPoint, monthlyIntake, type FieldErrors } from "@/lib/rules";
import { categoriesOf, isHeavy, packageTitle } from "@/lib/licence";
import { PriorLicenceFields } from "@/components/domain/PriorLicenceFields";
import { toast } from "@/components/ui/Toast";
import { METHOD_LABEL, rs } from "@/lib/format";
import type { PaymentMethod, PriorLicence, StartPoint } from "@/lib/types";

export default function WalkInEnrol() {
  const { data, school, packages } = useSchoolView();
  const enrol = useDemo((s) => s.enrol);
  const [f, setF] = useState({ name: "", phone: "", nic: "", dob: "", pkg: packages[0].id, deposit: 10000, method: "cash" as PaymentMethod });
  const [done, setDone] = useState<string | null>(null);
  const [start, setStart] = useState<StartPoint>(FRESH_START);
  const [startErr, setStartErr] = useState<FieldErrors<StartPoint>>({});
  const [prior, setPrior] = useState<PriorLicence>({ category: "", date: "" });
  const [priorErr, setPriorErr] = useState<FieldErrors<PriorLicence>>({});
  const changePrior = (patch: Partial<PriorLicence>) => {
    setPrior((x) => ({ ...x, ...patch }));
    setPriorErr((e) => ({ ...e, ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])) }));
  };
  const changeStart = (patch: Partial<StartPoint>) => {
    setStart((x) => ({ ...x, ...patch }));
    setStartErr((e) => ({ ...e, ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])), ...(patch.startStage ? { startStage: undefined } : {}) }));
  };
  const success = useMemo(() => successAnimation(), []);
  const intake = monthlyIntake(data, school.id);
  const pkg = packages.find((p) => p.id === f.pkg)!;
  const heavy = isHeavy(pkg);
  const valid = f.name.trim().length > 3 && /^0?7\d{8}$/.test(f.phone.replace(/\s/g, ""));

  if (done)
    return (
      <Card className="mx-auto max-w-lg text-center">
        <Lottie data={success} className="mx-auto w-36" label="Student enrolled" />
        <h1 className="t-h2">Enrolled</h1>
        <p className="mt-2 text-muted">
          {done} can now claim their account. We've sent an SMS invite to {f.phone}.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <button className="btn btn-text rounded-xl" onClick={() => (setDone(null), setF((x) => ({ ...x, name: "", phone: "", nic: "", dob: "" })), setStart(FRESH_START), setStartErr({}), setPrior({ category: "", date: "" }), setPriorErr({}))}>
            Enrol another
          </button>
          <Link href="/school/students/" className="btn btn-primary rounded-xl">
            View students
          </Link>
        </div>
      </Card>
    );

  return (
    <>
      <PageHeader eyebrow="Front desk" title="Enrol a walk-in student" sub="Takes under 3 minutes. The student gets an SMS to claim their account." />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <form
            className="space-y-6"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!valid) return;
              const found = checkStartPoint(start, f.dob || undefined, new Date(), heavy);
              setStartErr(found);
              // Heavy vehicle course: their light licence, held long enough (and age, when the date of birth is given).
              const { dob: tooYoung, ...priorFound } = heavy ? checkPriorLicence(prior, f.dob || undefined) : {};
              setPriorErr(priorFound);
              if (tooYoung) toast("Too young for this course", tooYoung, "warning");
              if (Object.keys(found).length || Object.keys(priorFound).length || tooYoung) return;
              // api mode stores a missing date of birth as unknown instead of the demo's placeholder.
              const dob = f.dob || (USE_API ? "" : "2004-01-01");
              const ok = await attemptForm(
                () => enrol({ student: { name: f.name, phone: f.phone, nic: f.nic, dob, language: "si", gender: "female", town: school.town }, schoolId: school.id, packageId: f.pkg, deposit: f.deposit, method: f.method, start, prior: heavy ? prior : undefined }),
                (field, message) => {
                  if (field === "priorCategory") setPriorErr((e) => ({ ...e, category: message }));
                  else if (field === "priorLicenceDate") setPriorErr((e) => ({ ...e, date: message }));
                  else if (field === "startStage" || field === "medicalDate" || field === "permitDate") setStartErr((e) => ({ ...e, [field]: message }));
                  else toast("Couldn't enrol the student", message, "warning");
                },
                "Couldn't enrol the student",
              );
              if (ok) setDone(f.name);
            }}
          >
            <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
              {[
                ["name", "Full name", "text"],
                ["phone", "Mobile number", "tel"],
                ["nic", "NIC number", "text"],
                ["dob", "Date of birth", "date"],
              ].map(([k, l, type]) => (
                <label key={k} className="block">
                  <span className="mb-1.5 block text-sm font-medium">{l}</span>
                  <input type={type} required={k === "name" || k === "phone"} className="input field-border h-12" value={f[k as "name"]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />
                </label>
              ))}
            </div>
            <div className="border-t border-base-300 pt-6">
              <StartingPoint legend="Where are they in the licence process?" audience="desk" value={start} onChange={changeStart} errors={startErr} dob={f.dob || undefined} idPrefix="walkin-start" heavy={heavy} />
            </div>
            <div className="border-t border-base-300 pt-6">
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Package</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {packages.map((p) => (
                    <label key={p.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${f.pkg === p.id ? "border-[#161a2b] bg-base-200 dark:border-primary" : "border-base-300"}`}>
                      <input type="radio" name="pkg" className="radio radio-sm" checked={f.pkg === p.id} onChange={() => setF((x) => ({ ...x, pkg: p.id }))} />
                      <span className="flex-1 text-sm">
                        <span className="block font-semibold">
                          {packageTitle(p)}, {p.transmission}
                        </span>
                        <span className="text-muted">
                          {p.lessons} lessons for licence {categoriesOf(p).join(", ")}
                        </span>
                      </span>
                      <span className="text-sm font-semibold tnum">{rs(p.price)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            {heavy && (
              <div className="border-t border-base-300 pt-6">
                <PriorLicenceFields value={prior} onChange={changePrior} errors={priorErr} audience="desk" idPrefix="walkin-prior" />
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium">Deposit today (LKR)</span>
                <input type="number" step={500} min={0} max={pkg.price} className="input field-border h-12 tnum" value={f.deposit} onChange={(e) => setF((x) => ({ ...x, deposit: Number(e.target.value) }))} />
              </label>
              <div>
                <span className="mb-1.5 block text-sm font-medium">Paid by</span>
                <Select<PaymentMethod> label="Paid by" value={f.method} onChange={(v) => setF((x) => ({ ...x, method: v }))} options={(["cash", "card", "lankaqr", "bank"] as PaymentMethod[]).map((m) => ({ value: m, label: METHOD_LABEL[m] }))} />
              </div>
            </div>
            <button disabled={!valid || intake >= LICENCE_RULES.noviceMonthlyCap} className="btn btn-primary h-12 w-full rounded-xl text-base sm:w-auto sm:px-8">
              Enrol and send SMS invite
            </button>
          </form>
        </Card>
        <div className="space-y-4">
          <Card title="Summary">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Starting at</dt>
                <dd className="text-right font-semibold">{START_LABEL[start.startStage]}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Package</dt>
                <dd className="font-semibold">{rs(pkg.price)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Deposit</dt>
                <dd className="font-semibold">{rs(f.deposit)}</dd>
              </div>
              <div className="flex justify-between border-t border-base-300 pt-2">
                <dt className="text-muted">Balance</dt>
                <dd className="font-heading text-lg font-extrabold">{rs(Math.max(0, pkg.price - f.deposit))}</dd>
              </div>
            </dl>
          </Card>
          <p className="flex gap-2 rounded-2xl bg-base-100 p-4 text-xs text-muted shadow-card">
            <MessageSquareText className="size-4 shrink-0" aria-hidden /> Intake this month: {intake} of {LICENCE_RULES.noviceMonthlyCap}.
          </p>
        </div>
      </div>
    </>
  );
}
