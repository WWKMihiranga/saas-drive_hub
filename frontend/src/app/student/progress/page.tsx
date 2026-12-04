"use client";
import { useStudentView } from "@/lib/hooks";
import Link from "next/link";
import { Gauge } from "lucide-react";
import { Card, EmptyState, EventRow, PageHeader, ProgressRing, ReadinessBadge, SkillBars } from "@/components/domain/portal";
import { skillScore, SKILL_KEYS } from "@/lib/rules";
import { SKILL_LABEL } from "@/lib/format";

export default function ProgressPage() {
  const { data, enrolments } = useStudentView();
  // Skills are rated in practical lessons, which start after the learner's permit.
  const rated = enrolments.filter((e) => e.permitDate && e.status !== "cancelled");
  return (
    <>
      <PageHeader eyebrow="Rated by your instructor after each lesson" title="Progress" sub="Skills match what DMT examiners score at the practical trial." />
      {rated.length === 0 && (
        <EmptyState
          icon={Gauge}
          title="Your progress will show here"
          action={
            <Link href="/student/journey/" className="btn btn-primary h-11 rounded-xl px-5">
              See your next steps
            </Link>
          }
        >
          Once you have your learner&apos;s permit and start practical lessons, your instructor rates 8 driving skills after each one. Your scores and lesson history appear here.
        </EmptyState>
      )}
      <div className="space-y-6">
        {rated.map((e) => {
            const s = data.schools.find((x) => x.id === e.schoolId)!;
            const p = data.packages.find((x) => x.id === e.packageId)!;
            const past = data.events.filter((x) => x.enrolmentId === e.id && x.type === "lesson" && (x.status === "completed" || x.status === "no_show")).reverse();
            const weakest = [...SKILL_KEYS].sort((a, b) => e.skills[a] - e.skills[b]).slice(0, 2);
            return (
              <div key={e.id} className="grid grid-cols-1 gap-5 lg:grid-cols-[18rem_minmax(0,1fr)_minmax(0,1fr)]">
                <Card className="flex flex-col items-center text-center">
                  <p className="text-sm text-muted">{s.name}</p>
                  <p className="font-heading font-bold">{p.name}</p>
                  <div className="my-4">
                    <ProgressRing value={skillScore(e.skills)} size={150} label="Overall" />
                  </div>
                  <ReadinessBadge skills={e.skills} licensed={e.stage === "licensed"} />
                  <p className="mt-4 text-sm text-muted">
                    Focus next on <span className="font-semibold text-base-content">{weakest.map((w) => SKILL_LABEL[w].toLowerCase()).join(" and ")}</span>.
                  </p>
                </Card>
                <Card title="Skills">
                  <SkillBars skills={e.skills} />
                </Card>
                <Card title="Lesson history">
                  <div className="max-h-[26rem] space-y-2 overflow-y-auto pr-1">
                    {past.length ? past.map((ev) => <EventRow key={ev.id} ev={ev} showDay sub={ev.focus?.map((f) => SKILL_LABEL[f]).join(", ")} />) : <p className="text-sm text-muted">No lessons yet.</p>}
                  </div>
                </Card>
              </div>
            );
          })}
      </div>
    </>
  );
}
