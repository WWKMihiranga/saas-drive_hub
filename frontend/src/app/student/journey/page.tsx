"use client";
import { isHeavy, packageTitle } from "@/lib/licence";
import { CheckCircle2, Circle, FileText } from "lucide-react";
import { useStudentView } from "@/lib/hooks";
import { Card, PageHeader } from "@/components/domain/portal";
import { StageTracker } from "@/components/domain/StageTracker";
import { computeLicenceDates, medicalDateKnown, retakeState, stageIndex } from "@/lib/rules";
import { AttemptHistory } from "@/components/domain/AttemptHistory";
import { cn, fmtDate, SKILL_LABEL, rs } from "@/lib/format";
import type { Stage } from "@/lib/types";

const CHECKLIST: Record<Stage, string[]> = {
  medical: ["Book an NTMI medical appointment", "Bring your NIC and spectacles if you wear them", "Upload your medical certificate"],
  written: ["Register at the DMT with your NIC, birth certificate and medical", "Practise road signs and rules", "Sit the touch-screen written test"],
  permit: ["Collect your learner's permit", "Book your first practical lessons", "Join the Tuesday or Thursday theory class"],
  training: ["Practise reverse parking and the L-manoeuvre", "Reach 4/5 on every skill", "Book your trial once you're eligible"],
  trial: ["Arrive by 7.30 am with your permit and NIC", "Your school brings the trial vehicle", "Stay calm — you've practised every manoeuvre"],
  licensed: ["Collect your temporary licence", "Your smart card arrives by post", "Leave a review for your school"],
};

export default function JourneyPage() {
  const { data, student, courses } = useStudentView();
  return (
    <>
      <PageHeader eyebrow="Medical → licence" title="Licence journey" sub="Every DMT date worked out for you, per vehicle class." />
      <div className="space-y-6">
        {courses.map((e) => {
          const s = data.schools.find((x) => x.id === e.schoolId)!;
          const p = data.packages.find((x) => x.id === e.packageId)!;
          const d = computeLicenceDates(e, student, isHeavy(data.packages.find((x) => x.id === e.packageId) ?? { cls: "B" }));
          const idx = stageIndex(e.stage);
          // Registered at a later stage: those dates are from before enrolling. Without a medical date
          // the permit date stands in for it, so it isn't shown as the medical.
          const joined = stageIndex(e.startStage ?? "medical");
          const prior = (stage: Stage, note: string) => (stageIndex(stage) < joined ? "Before enrolling" : note);
          const medicalKnown = medicalDateKnown(e);
          const rows: [string, Date | string | undefined, string][] = [
            ["Medical taken", medicalKnown ? e.medicalDate : undefined, prior("medical", "NTMI aptitude medical")],
            ["Medical valid until", medicalKnown ? d.medicalExpiry : undefined, "Valid for 6 months"],
            ["Written test passed", e.writtenDate, prior("written", e.writtenAttempts > 1 ? `Passed on attempt ${e.writtenAttempts}` : "Passed first time")],
            ["Learner's permit from", e.permitDate, prior("permit", "Valid for 18 months")],
            ["Earliest trial date", d.earliestTrial, d.trialEligibleReason === "age" ? "When you turn 18" : "3 months after your permit"],
            ["Permit expires", d.permitExpiry, "Renew if you haven't passed by then"],
            ["Trial booked", e.trialDate, "DMT practical trial"],
          ];
          return (
            // Anchored so "Your courses" on the home page opens this course.
            <div key={e.id} id={`course-${e.id}`} className="scroll-mt-24">
              <Card title={`${packageTitle(p)} · ${s.name}`}>
                <StageTracker
                  stage={e.stage}
                  startStage={e.startStage}
                  dates={{ medical: e.medicalDate, written: e.writtenDate, permit: e.permitDate, trial: e.trialDate, licensed: e.licensedDate }}
                />
                {(e.stage === "written" || e.stage === "trial") &&
                  (() => {
                    const r = retakeState(e, e.stage);
                    if (!r.lastFail) return null;
                    const name = e.stage === "written" ? "written test" : "trial";
                    return (
                      <div className="mt-6 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm text-base-content">
                        <p className="font-semibold">Not passed on {fmtDate(`${r.lastFail.on}T00:00:00`)} — that&apos;s part of learning to drive.</p>
                        <p className="mt-1">
                          {r.limit
                            ? `That was the last attempt on this application. ${s.name} will help you re-apply to the DMT.`
                            : `You can re-sit the ${name} from ${fmtDate(`${r.retakeFrom}T00:00:00`)} (${r.left} of ${r.allowed} attempts left). The DMT re-sit fee is ${rs(r.fee)}.`}
                        </p>
                        {r.lastFail.faults.length > 0 && (
                          <div className="mt-3">
                            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Practise before your re-trial</p>
                            <ul className="mt-1.5 flex flex-wrap gap-1.5">
                              {r.lastFail.faults.map((f) => (
                                <li key={f} className="rounded-full bg-base-100 px-2.5 py-1 text-xs font-medium">
                                  {SKILL_LABEL[f]}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                {(e.attempts?.length ?? 0) > 0 && (
                  <div className="mt-6">
                    <p className="t-eyebrow mb-3 text-muted">Your attempts</p>
                    <AttemptHistory enrolment={e} />
                  </div>
                )}
                <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div>
                    <p className="t-eyebrow text-muted">Key dates</p>
                    <dl className="mt-3 divide-y divide-base-300 rounded-2xl border border-base-300">
                      {rows
                        .filter(([, v]) => v)
                        .map(([k, v, note]) => {
                          const future = new Date(v!) > new Date();
                          return (
                            <div key={k} className="flex items-center justify-between gap-4 px-4 py-3">
                              <div>
                                <dt className="text-sm font-medium">{k}</dt>
                                <dd className="text-xs text-muted">{note}</dd>
                              </div>
                              <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-sm font-semibold tnum", future ? "bg-primary/20" : "bg-base-200")}>{fmtDate(v!)}</span>
                            </div>
                          );
                        })}
                    </dl>
                  </div>
                  <div>
                    <p className="t-eyebrow text-muted">What to do now</p>
                    <ul className="mt-3 space-y-2">
                      {CHECKLIST[e.stage].map((c, i) => (
                        <li key={c} className="flex items-start gap-3 rounded-2xl bg-base-200 p-3 text-sm">
                          {i === 0 && idx > 2 ? <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden /> : <Circle className="size-5 shrink-0 text-muted" aria-hidden />}
                          {c}
                        </li>
                      ))}
                    </ul>
                    <p className="t-eyebrow mt-6 text-muted">Documents</p>
                    <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {[
                        ["NIC", true],
                        ["Medical certificate", true],
                        ["Learner's permit", !!e.permitDate],
                      ].map(([n, ok]) => (
                        <li key={n as string} className={cn("flex items-center gap-2 rounded-xl border p-3 text-sm", ok ? "border-base-300" : "border-dashed border-base-300 text-muted")}>
                          <FileText className="size-4" aria-hidden /> {n as string}
                          {ok ? <CheckCircle2 className="ml-auto size-4 text-success" aria-label="Uploaded" /> : <span className="ml-auto text-xs">Pending</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Card>
            </div>
          );
        })}
      </div>
    </>
  );
}
