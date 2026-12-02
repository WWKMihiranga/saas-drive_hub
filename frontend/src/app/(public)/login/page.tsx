"use client";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useDemo } from "@/lib/store";
import { ROLE_META } from "@/components/layout/Controls";
import { Reveal } from "@/components/motion/Reveal";
import { Photo } from "@/components/ui/Photo";
import { Suspense } from "react";
import { USE_API } from "@/lib/data/config";
import { ApiLogin } from "./ApiLogin";

export default function LoginPage() {
  return USE_API ? (
    <Suspense>
      <ApiLogin />
    </Suspense>
  ) : (
    <DemoLogin />
  );
}

/** mock mode: pick a demo role (the approved demo page). */
function DemoLogin() {
  const router = useRouter();
  const setRole = useDemo((s) => s.setRole);
  const setSession = useDemo((s) => s.setSession);
  const roles = Object.entries(ROLE_META) as [keyof typeof ROLE_META, (typeof ROLE_META)[keyof typeof ROLE_META]][];
  const blurb: Record<keyof typeof ROLE_META, string> = {
    student: "See your licence journey, book lessons and pay instalments.",
    owner: "Run the day: calendar, students, payments and compliance.",
    instructor: "Today's run sheet, attendance and skill ratings in the car.",
    admin: "Approve schools, manage plans and the licence rule library.",
  };
  return (
    <div className="mx-auto grid max-w-[75rem] grid-cols-1 gap-10 px-4 pb-20 pt-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:px-8">
      <div className="min-w-0">
        <p className="t-eyebrow text-accent-text">Demo login</p>
        <h1 className="t-h1 mt-2 uppercase">Choose who you are</h1>
        <p className="mt-3 max-w-md text-muted">No password needed — this demo uses sample data. Real accounts sign in with a mobile number and a one-time code.</p>
        <div className="mt-8 space-y-3">
          {roles.map(([key, r], i) => (
            <Reveal key={key} delay={i * 60}>
              <button
                className="card-surface lift group flex w-full items-center gap-4 p-4 text-left sm:p-5"
                onClick={() => {
                  setRole(key);
                  if (key === "student") setSession({ studentId: "stu-01" });
                  router.push(r.home);
                }}
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-content">
                  <r.icon className="size-6" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-heading font-bold">{r.label}</span>
                  <span className="block text-sm text-muted">{blurb[key]}</span>
                  <span className="mt-1 block text-xs font-medium text-muted">as {r.who}</span>
                </span>
                <ArrowRight className="size-5 shrink-0 text-accent transition-transform group-hover:translate-x-1" aria-hidden />
              </button>
            </Reveal>
          ))}
        </div>
      </div>
      <Photo name="womanAtWheel" className="hidden aspect-[4/5] lg:block" priority sizes="560px" />
    </div>
  );
}
