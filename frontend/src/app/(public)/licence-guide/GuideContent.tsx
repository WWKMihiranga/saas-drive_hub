"use client";
import { useState } from "react";
import { ChevronDown, FileCheck2, FileText, HeartPulse, IdCard, Trophy, Car } from "lucide-react";
import { Reveal } from "@/components/motion/Reveal";
import { Photo } from "@/components/ui/Photo";
import { ArrowLink } from "@/components/domain/bits";
import { cn } from "@/lib/format";

const STEPS = [
  { icon: HeartPulse, title: "Medical certificate", when: "Valid 6 months", body: "Get an aptitude medical from the National Transport Medical Institution (NTMI). It checks eyesight, hearing and basic fitness.", bring: ["NIC or passport", "Spectacles, if you wear them"] },
  { icon: FileText, title: "Register and sit the written test", when: "From age 17", body: "Register with the Department of Motor Traffic (DMT) and take the touch-screen multiple-choice test on road rules and signs. You see your score straight away.", bring: ["NIC, birth certificate", "Medical certificate", "Completed application form"] },
  { icon: IdCard, title: "Receive your learner's permit", when: "Valid 18 months", body: "Passing the written test gives you a learner's permit. You can now practise on the road with a licensed instructor.", bring: [] },
  { icon: Car, title: "Train with your school", when: "At least 3 months", body: "You must hold the permit for at least three months, and be 18 or older, before the practical trial. Most learners take 15–20 lessons for a car.", bring: [] },
  { icon: Trophy, title: "Pass the practical trial", when: "Reverse parking + road drive", body: "The examiner scores manoeuvres such as reverse parking and the L-manoeuvre, then a short road drive. Your school usually provides the trial vehicle.", bring: ["Learner's permit", "NIC"] },
  { icon: FileCheck2, title: "Get your licence", when: "Temporary licence first", body: "You receive a temporary licence after passing, then the smart-card licence by post.", bring: [] },
];

const FAQ = [
  ["Can I take the written test at 17?", "Yes. You can register and sit the written test from 17, but the practical trial is only allowed from 18."],
  ["What happens if I fail the written test?", "You can re-sit it. Retakes have a small fee and a limited number of attempts; your school will help you book the next one."],
  ["Does my medical expire?", "Yes — it is valid for about six months. DriveHub reminds you 30, 14 and 3 days before it lapses."],
  ["How much does it cost?", "Government fees change from time to time, so check the current DMT fee schedule. School packages on DriveHub show the full price, including the trial vehicle."],
  ["Can I learn in Tamil or Sinhala?", "Yes. Use the language filter when you search, and every DriveHub screen is available in Sinhala, Tamil and English."],
];

export function GuideContent() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="pb-20">
      <section className="mx-auto grid max-w-[75rem] grid-cols-1 items-end gap-8 px-4 pt-8 sm:px-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:px-8">
        <div className="min-w-0">
          <p className="t-eyebrow text-accent-text">Licence guide</p>
          <h1 className="t-display mt-3 !text-[clamp(2.25rem,5vw,4rem)]">
            Six steps to your <span className="highlight">licence</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted">From the medical to the smart card: what happens at each step, what to bring, and how long each one lasts.</p>
        </div>
        <Photo name="testInstructor" className="aspect-[16/10] w-full" priority sizes="(min-width: 1024px) 480px, 100vw" />
      </section>

      <section className="mx-auto mt-16 max-w-[75rem] px-4 sm:px-6 lg:px-8">
        <ol className="relative grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((s, i) => (
            <Reveal as="li" key={s.title} delay={(i % 3) * 80} className="card-surface relative overflow-hidden p-6">
              <span className="ghost-letter absolute -right-2 -top-6 text-[8rem]" aria-hidden>
                {i + 1}
              </span>
              <span className="flex size-12 items-center justify-center rounded-2xl bg-primary text-[#161a2b]">
                <s.icon className="size-6" aria-hidden />
              </span>
              <p className="t-eyebrow mt-5 text-muted">Step {i + 1} · {s.when}</p>
              <h2 className="mt-1 font-heading text-xl font-bold">{s.title}</h2>
              <p className="mt-2 text-muted">{s.body}</p>
              {s.bring.length > 0 && (
                <div className="mt-4 rounded-xl bg-base-200 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">Bring</p>
                  <ul className="mt-1 list-inside list-disc text-sm">
                    {s.bring.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Reveal>
          ))}
        </ol>
        <p className="mt-6 text-sm text-muted">Rules and fees are set by the DMT and can change. Always confirm with the DMT before your appointment.</p>
      </section>

      <section id="faq" className="mx-auto mt-20 max-w-3xl scroll-mt-24 px-4 sm:px-6">
        <h2 className="t-h2">Questions</h2>
        <div className="mt-6 divide-y divide-base-300 border-y border-base-300">
          {FAQ.map(([q, a], i) => (
            <div key={q}>
              <button className="flex w-full items-center justify-between gap-4 py-5 text-left font-semibold" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                {q}
                <ChevronDown className={cn("size-5 shrink-0 transition-transform duration-300", open === i && "rotate-180")} aria-hidden />
              </button>
              <div className={cn("grid transition-[grid-template-rows] duration-300", open === i ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
                <p className="overflow-hidden text-muted">
                  <span className="block pb-5">{a}</span>
                </p>
              </div>
            </div>
          ))}
        </div>
        <ArrowLink href="/schools/" className="mt-10">
          Find a school near you
        </ArrowLink>
      </section>
    </div>
  );
}
