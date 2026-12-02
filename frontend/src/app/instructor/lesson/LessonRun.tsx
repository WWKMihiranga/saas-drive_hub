"use client";
import { attempt } from "@/lib/data/attempt";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, Check, ChevronDown, UserCheck, UserX } from "lucide-react";
import { useDemo } from "@/lib/store";
import { Card, ReadinessBadge, SkillRating } from "@/components/domain/portal";
import { PersonAvatar } from "@/components/ui/Brand";
import { toast } from "@/components/ui/Toast";
import { SKILL_KEYS } from "@/lib/rules";
import { cn, fmtDay, fmtRange } from "@/lib/format";
import type { Skills, SkillKey } from "@/lib/types";

export function LessonRun() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const data = useDemo((s) => s.data);
  const rate = useDemo((s) => s.rateSkills);
  const setAttendance = useDemo((s) => s.setAttendance);
  const ev = data.events.find((e) => e.id === id);
  const enr = data.enrolments.find((e) => e.id === ev?.enrolmentId);
  const st = data.students.find((s) => s.id === ev?.studentId);
  const [present, setPresent] = useState<boolean | null>(ev?.status === "no_show" ? false : ev?.status === "completed" ? true : null);
  const [skills, setSkills] = useState<Skills | undefined>(enr?.skills);
  const [showAll, setShowAll] = useState(false);
  const [note, setNote] = useState("");
  const focus: SkillKey[] = useMemo(() => (ev?.focus?.length ? ev.focus : SKILL_KEYS.slice(0, 3)), [ev]);

  if (!ev || !enr || !st || !skills)
    return (
      <Card>
        <p className="text-muted">Lesson not found.</p>
        <Link href="/instructor/" className="btn btn-primary mt-4 rounded-xl">
          Back to today
        </Link>
      </Card>
    );

  const rest = SKILL_KEYS.filter((k) => !focus.includes(k));

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/instructor/" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-base-content">
        <ArrowLeft className="size-4" aria-hidden /> Today
      </Link>
      <Card>
        <div className="flex items-center gap-3">
          <PersonAvatar name={st.name} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="font-heading text-lg font-bold">{st.name}</p>
            <p className="text-sm text-muted">
              {fmtDay(ev.start)} · {fmtRange(ev.start, ev.end)}
            </p>
          </div>
          <ReadinessBadge skills={skills} />
        </div>
      </Card>

      <h2 className="t-eyebrow mb-2 mt-6 text-muted">Attendance</h2>
      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => setPresent(true)} aria-pressed={present === true} className={cn("flex h-16 items-center justify-center gap-2 rounded-2xl border text-base font-semibold transition-all", present === true ? "border-transparent bg-success text-white dark:text-[#0e111b]" : "border-base-300 bg-base-100")}>
          <UserCheck className="size-5" aria-hidden /> Present
        </button>
        <button onClick={() => setPresent(false)} aria-pressed={present === false} className={cn("flex h-16 items-center justify-center gap-2 rounded-2xl border text-base font-semibold transition-all", present === false ? "border-transparent bg-error text-white dark:text-[#0e111b]" : "border-base-300 bg-base-100")}>
          <UserX className="size-5" aria-hidden /> No-show
        </button>
      </div>

      {present && (
        <>
          <h2 className="t-eyebrow mb-2 mt-6 text-muted">Rate today&apos;s focus</h2>
          <div className="space-y-3">
            {focus.map((k) => (
              <SkillRating key={k} skill={k} value={skills[k]} onChange={(v) => setSkills((s) => ({ ...s!, [k]: v }))} />
            ))}
          </div>
          <button className="btn btn-text mt-3 w-full rounded-xl" onClick={() => setShowAll((x) => !x)} aria-expanded={showAll}>
            Other skills <ChevronDown className={cn("size-4 transition-transform", showAll && "rotate-180")} aria-hidden />
          </button>
          {showAll && (
            <div className="mt-2 space-y-3">
              {rest.map((k) => (
                <SkillRating key={k} skill={k} value={skills[k]} onChange={(v) => setSkills((s) => ({ ...s!, [k]: v }))} />
              ))}
            </div>
          )}
          <label className="mt-6 block">
            <span className="t-eyebrow mb-2 block text-muted">Note for the student</span>
            <textarea className="textarea field-border min-h-24 rounded-2xl text-base" placeholder="e.g. Great mirror checks. Next time: hill start on Stanley Thilakaratne Mawatha." value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </>
      )}

      <div className="sticky bottom-20 mt-6 md:bottom-4">
        <button
          disabled={present === null}
          className="btn btn-primary h-14 w-full rounded-2xl text-base shadow-float"
          onClick={async () => {
            if (present) {
              if (!(await attempt(() => rate(enr.id, skills, ev.id, note), "Couldn't save the lesson"))) return;
              toast("Lesson saved", `${st.name.split(" ")[0]} can see today's ratings now.`);
            } else {
              if (!(await attempt(() => setAttendance(ev.id, "no_show"), "Couldn't save"))) return;
              toast("No-show recorded", "The school and student have been notified.", "warning");
            }
            router.push("/instructor/");
          }}
        >
          <Check className="size-5" aria-hidden /> {present === false ? "Save no-show" : "Complete lesson"}
        </button>
      </div>
    </div>
  );
}
