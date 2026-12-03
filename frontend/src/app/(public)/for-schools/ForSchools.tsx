"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, BellRing, BookOpen, Car, CalendarDays, Check, CreditCard, FileCheck2, Gauge, Languages, ShieldCheck, Smartphone, UserPlus } from "lucide-react";
import { Reveal } from "@/components/motion/Reveal";
import { Photo } from "@/components/ui/Photo";
import { SectionHeading } from "@/components/domain/bits";
import { Lottie } from "@/components/lottie/Lottie";
import { successAnimation } from "@/components/lottie/animations";
import { useDemo } from "@/lib/store";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/data/api";
import { USE_API } from "@/lib/data/config";
import { cn } from "@/lib/format";

const FEATURES = [
  { icon: CalendarDays, t: "One calendar, no double bookings", d: "Instructors, vehicles and students checked together before any lesson is confirmed." },
  { icon: Smartphone, t: "Students book themselves", d: "Free slots only, with your cancellation rules. Fewer phone calls, fewer no-shows." },
  { icon: CreditCard, t: "Deposits and instalments", d: "Card, LankaQR and eZ Cash through PayHere, straight into your own account." },
  { icon: BellRing, t: "Automatic reminders", d: "Lessons, exams and expiring medicals or permits, by SMS and push, in the student's language." },
  { icon: Gauge, t: "Progress students can see", d: "Instructors rate DMT-scored skills after each lesson; students see a trial-ready score." },
  { icon: ShieldCheck, t: "Compliance at a glance", d: "The 40-a-month intake count, instructor licences and vehicle documents with expiry alerts." },
];

const PLANS = [
  { name: "Starter", price: "4,900", who: "1 branch, up to 3 instructors", items: ["60 active students", "300 SMS a month", "Public profile on DriveHub", "Online booking and payments"] },
  { name: "Growth", price: "9,900", who: "1–2 branches", items: ["250 active students", "1,500 SMS a month", "WhatsApp reminders", "Reports and CSV export"], popular: true },
  { name: "Multi-branch", price: "19,900", who: "3 or more branches", items: ["Unlimited students", "Custom domain", "Priority support", "API access"] },
];

export function ForSchools() {
  const addLead = useDemo((s) => s.addLead);
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ name: "", school: "", phone: "", town: "" });
  const success = useMemo(() => successAnimation(), []);

  return (
    <div>
      {/* Hero */}
      <section className="mx-auto grid max-w-[75rem] grid-cols-1 items-center gap-10 px-4 pb-16 pt-8 sm:px-6 lg:grid-cols-2 lg:px-8">
        <div className="min-w-0">
          <p className="t-eyebrow text-accent-text">For driving schools</p>
          <h1 className="t-display mt-3 !text-[clamp(2.25rem,5vw,4.25rem)]">
            Run your school <span className="highlight">from your phone</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted">Bookings, payments, instructors and vehicles in one place, plus a listing where learners near you can find and enrol with you.</p>
          {/* Phones: equal-width, centred stack. sm and up: side by side. */}
          <div className="mt-8 grid grid-cols-1 gap-3 sm:flex sm:flex-wrap">
            <a href="#demo" className="btn btn-primary h-12 w-full rounded-xl px-6 sm:w-auto">
              Book a free demo <ArrowRight className="size-4" aria-hidden />
            </a>
            {USE_API ? (
              <Link href="/for-schools/register/" className="btn h-12 w-full rounded-xl border-base-300 bg-base-100 px-6 sm:w-auto">
                Register your school
              </Link>
            ) : (
              <Link href="/school/" className="btn h-12 w-full rounded-xl border-base-300 bg-base-100 px-6 sm:w-auto">
                Open the school dashboard
              </Link>
            )}
          </div>
          <p className="mt-4 text-center text-sm text-muted sm:text-left">First 3 months free for the first 20 schools. No setup fee.</p>
        </div>
        {/* Dashboard preview built in HTML, in the site palette: brand yellow, navy, orange accent, greys */}
        <Reveal className="relative min-w-0 pb-7 lg:mt-10">
          <div className="card-surface overflow-hidden shadow-float">
            <div className="flex items-center justify-between gap-3 border-b border-base-300 px-4 py-3.5 sm:px-5">
              <div className="min-w-0 leading-tight">
                <p className="text-xs text-muted">Monday 16 Nov</p>
                <p className="truncate font-heading font-bold">Today in Nugegoda</p>
              </div>
              <span className="shrink-0 rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-content">12 lessons</span>
            </div>
            {/* extra bottom padding is the landing spot for the notification below */}
            <div className="p-4 pb-9 sm:p-5 sm:pb-10">
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <PreviewStat label="This month" value={"Rs\u00a0186k"}>
                  <span className="text-success tnum">+12%</span>
                </PreviewStat>
                <PreviewStat label="Intake cap" value="31 / 40">
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-base-300" role="img" aria-label="31 of 40 new learners this month">
                    <span className="block h-full w-[77.5%] rounded-full bg-primary" />
                  </span>
                </PreviewStat>
                <PreviewStat label="No-shows" value="4%">
                  <span className="text-success tnum">{"\u2212"}2%</span>
                </PreviewStat>
              </div>

              <p className="t-eyebrow mt-5 text-muted">Schedule</p>
              <ol className="mt-2.5 space-y-2">
                {PREVIEW_ROWS.map((r) => (
                  <li key={r.time} className="flex items-center gap-3">
                    <span className={cn("w-14 shrink-0 text-xs font-semibold tnum", r.status === "now" ? "text-base-content" : "text-muted")}>{r.time}</span>
                    <div
                      className={cn(
                        "flex min-w-0 flex-1 items-center gap-3 rounded-xl border px-2.5 py-2",
                        r.status === "now" ? "border-primary bg-primary/10" : "border-base-300 bg-base-100",
                        r.status === "done" && "opacity-55",
                      )}
                    >
                      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", TONE[r.tone])}>
                        <r.icon className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1 leading-tight">
                        <p className="truncate text-sm font-semibold">{r.title}</p>
                        <p className="truncate text-xs text-muted">{r.sub}</p>
                      </div>
                      {r.status === "done" && <Check className="size-4 shrink-0 text-muted" aria-label="Done" />}
                      {r.status === "now" && <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[0.68rem] font-bold text-[#161a2b]">Now</span>}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          {/* Notification: centred on the card's bottom edge (over padding only), in brand navy so it
              stands clear of the white card. Inverted to brand yellow in dark mode. */}
          <div className="absolute bottom-0 left-1/2 flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-2xl bg-[#161a2b] py-2.5 pl-2.5 pr-4 text-white shadow-float ring-1 ring-white/10 dark:bg-primary dark:text-[#0e111b] dark:ring-0">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-[#161a2b] dark:bg-[#0e111b] dark:text-primary">
              <UserPlus className="size-4" aria-hidden />
            </span>
            <div className="leading-tight">
              <p className="text-sm font-semibold">3 new online enrolments</p>
              <p className="text-xs text-white/75 dark:text-[#0e111b]/75">Since this morning</p>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Feature grid (R2) */}
      <section className="bg-base-200 py-20 lg:py-28">
        <div className="mx-auto max-w-[75rem] px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="What you get" title="Everything your front desk does, only faster" />
          <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:mt-12 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <Reveal key={f.t} delay={(i % 3) * 80} className="card-surface lift group flex flex-col p-5 sm:p-6">
                {/* Icon beside the title; the row has a fixed minimum height so every description starts on the same line */}
                <div className="flex min-h-12 items-center gap-3.5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-content">
                    <f.icon className="group-hover-wiggle size-5" aria-hidden />
                  </span>
                  <h3 className="font-heading text-[1.05rem] font-bold leading-snug">{f.t}</h3>
                </div>
                <p className="mt-3 leading-relaxed text-muted">{f.d}</p>
              </Reveal>
            ))}
          </div>
          <p className="mt-6 flex items-center gap-2 text-sm text-muted lg:mt-8">
            <Languages className="size-4" aria-hidden /> Your students use it in Sinhala, Tamil or English.
          </p>
        </div>
      </section>

      {/* Plans */}
      <section id="plans" className="scroll-mt-20 py-20 lg:py-28">
        <div className="mx-auto max-w-[75rem] px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Plans in LKR" title="Simple monthly plans" sub="Students always use DriveHub for free. Pay monthly or yearly (two months free)." />
          <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {PLANS.map((p, i) => (
              <Reveal key={p.name} delay={i * 80} className={cn("card-surface relative flex flex-col p-7", p.popular && "bg-[#161a2b] text-white shadow-card ring-2 ring-primary dark:bg-[#262b40]")}>
                {p.popular && <span className="absolute -top-3 left-7 rounded-[4px] bg-primary px-2 py-0.5 text-[0.65rem] font-extrabold uppercase tracking-wider text-[#161a2b]">Most schools pick this</span>}
                <p className="font-heading text-xl font-bold">{p.name}</p>
                <p className={cn("text-sm", p.popular ? "text-white/70" : "text-muted")}>{p.who}</p>
                <p className="mt-6 font-heading text-4xl font-extrabold tnum">
                  Rs {p.price}
                  <span className={cn("text-base font-medium", p.popular ? "text-white/60" : "text-muted")}> / month</span>
                </p>
                <ul className="mt-6 space-y-3">
                  {p.items.map((it) => (
                    <li key={it} className="flex items-center gap-2.5 text-sm">
                      <Check className={cn("size-4", p.popular ? "text-primary" : "text-success")} aria-hidden /> {it}
                    </li>
                  ))}
                </ul>
                <a href="#demo" className={cn("btn mt-8 h-12 rounded-xl", p.popular ? "btn-primary" : "border-base-300 bg-base-100")}>
                  Start free
                </a>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Lead form (R2 band) */}
      <section id="demo" className="diagonal-top scroll-mt-16 bg-band pb-20 pt-28 text-band-fg lg:pb-28 lg:pt-36">
        <div className="mx-auto grid max-w-[75rem] grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div>
            <p className="t-eyebrow text-primary">Book a demo</p>
            <h2 className="t-h2 mt-2 text-white">See it with your own students and cars</h2>
            <p className="mt-3 max-w-md text-white/70">We'll set up your packages, instructors and vehicles with you in under 30 minutes, at your school or on a call.</p>
            <Photo name="carKey" duotone className="mt-8 hidden aspect-[16/9] max-w-md lg:block" sizes="440px" />
          </div>
          <div className="rounded-3xl bg-base-100 p-6 text-base-content sm:p-8">
            {sent ? (
              <div className="py-6 text-center">
                <Lottie data={success} className="mx-auto w-32" label="Request sent" />
                <p className="t-h3 mt-2">Thanks, {form.name.split(" ")[0] || "we'll be in touch"}!</p>
                <p className="mt-2 text-muted">We'll call {form.phone || "you"} within one working day to fix a time.</p>
              </div>
            ) : (
              <form
                className="space-y-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!USE_API) {
                    addLead(form);
                    setSent(true);
                    return;
                  }
                  try {
                    await apiFetch("/public/leads", { method: "POST", body: JSON.stringify(form) });
                    setSent(true);
                  } catch {
                    toast("Couldn't send your request", "Check the mobile number and try again.", "warning");
                  }
                }}
              >
                {[
                  ["name", "Your name", "text", "name"],
                  ["school", "School name", "text", "organization"],
                  ["phone", "Mobile number", "tel", "tel"],
                  ["town", "Town", "text", "address-level2"],
                ].map(([k, label, type, ac]) => (
                  <label key={k} className="block">
                    <span className="mb-1.5 block text-sm font-medium">{label}</span>
                    <input
                      required
                      type={type}
                      autoComplete={ac}
                      className="input field-border h-12"
                      value={form[k as keyof typeof form]}
                      onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                    />
                  </label>
                ))}
                <button className="btn btn-primary h-12 w-full rounded-xl text-base">Request a demo</button>
                <p className="text-center text-xs text-muted">We only use these details to contact you about DriveHub.</p>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/** Icon chips: a solid brand colour with a contrasting icon (never a tint of the icon's own colour). */
const TONE = {
  lesson: "bg-primary text-primary-content",
  exam: "bg-base-200 text-base-content",
  theory: "bg-accent text-accent-content",
} as const;

const PREVIEW_ROWS: { time: string; tone: keyof typeof TONE; icon: typeof Car; title: string; sub: string; status?: "done" | "now" }[] = [
  { time: "6.30 am", tone: "lesson", icon: Car, title: "Kasun J.", sub: "Car lesson, Alto manual", status: "done" },
  { time: "8.00 am", tone: "lesson", icon: Car, title: "Dilini F.", sub: "Car lesson, Vitz auto", status: "now" },
  { time: "9.00 am", tone: "exam", icon: FileCheck2, title: "Written exam", sub: "3 students at Werahera" },
  { time: "5.00 pm", tone: "theory", icon: BookOpen, title: "Theory class", sub: "Road signs, 14 booked" },
];

function PreviewStat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="@container min-w-0 rounded-xl bg-base-200 p-2.5 sm:p-3">
      <p className="truncate text-[0.68rem] text-muted sm:text-xs">{label}</p>
      {/* sized to the tile so "Rs 186k" fits three-up on a 320px phone */}
      <p className="mt-0.5 whitespace-nowrap font-heading text-[clamp(0.8rem,16cqi,1.125rem)] font-extrabold leading-tight tnum">{value}</p>
      <div className="mt-1 text-[0.68rem] font-semibold">{children}</div>
    </div>
  );
}
