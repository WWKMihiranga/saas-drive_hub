"use client";
import { recordResult, sendReminder } from "@/lib/data/owner";
import { USE_API } from "@/lib/data/config";
import { attempt } from "@/lib/data/attempt";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Banknote, CalendarPlus, Flag, MessageSquareText, MoreHorizontal, Package as PackageIcon, Pencil, Phone, RotateCcw, UserRoundCog, XCircle } from "lucide-react";
import { Menu, MenuAction } from "@/components/ui/Popover";
import { AppointmentDialog } from "@/components/domain/AppointmentDialog";
import { CancelEnrolmentDialog, ChangeInstructorDialog, ChangePackageDialog, EditStudentDialog, RefundDialog } from "./StudentDialogs";
import { useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { Card, EventRow, PageHeader, ReadinessBadge, SkillBars, StatusBadge } from "@/components/domain/portal";
import { StageTracker } from "@/components/domain/StageTracker";
import { PersonAvatar } from "@/components/ui/Brand";
import { Dialog } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/Toast";
import { balance, computeLicenceDates, medicalDateKnown } from "@/lib/rules";
import { isoDay } from "@/lib/dates";
import { CLASS_LABEL, METHOD_LABEL, fmtDate, rs } from "@/lib/format";
import type { Payment, PaymentMethod, Stage, StartStage } from "@/lib/types";

/** Header note for students who registered at a later stage ("joined at practical lessons"). */
const STAGE_NAME: Record<StartStage, string> = { medical: "the medical", written: "the written test", training: "practical lessons", trial: "the trial" };

type Open = "edit" | "instructor" | "package" | "cancel" | "exam" | "refund" | null;

export function StudentFile() {
  const id = useSearchParams().get("id");
  const { data, enrolments, events, payments } = useSchoolView();
  const setStage = useDemo((s) => s.setStage);
  const pay = useDemo((s) => s.recordPayment);
  const [payOpen, setPayOpen] = useState(false);
  const [amount, setAmount] = useState(5000);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const e = enrolments.find((x) => x.id === id);
  // `n` remounts a form on every open, so it starts from the current values.
  const [open, setOpen] = useState<{ what: Open; n: number; payment?: Payment }>({ what: null, n: 0 });
  const show = (what: Open, payment?: Payment) => setOpen((o) => ({ what, n: o.n + 1, payment }));
  const close = () => setOpen((o) => ({ ...o, what: null }));

  if (!e)
    return (
      <Card>
        <p className="text-muted">This student isn't enrolled with your school.</p>
        <Link href="/school/students/" className="btn btn-primary mt-4 rounded-xl">
          Back to students
        </Link>
      </Card>
    );
  const s = data.students.find((x) => x.id === e.studentId)!;
  const p = data.packages.find((x) => x.id === e.packageId)!;
  const d = computeLicenceDates(e, s);
  const evs = events.filter((x) => x.enrolmentId === e.id || x.studentId === e.studentId).filter((x) => x.status !== "cancelled");
  const pays = payments.filter((x) => x.enrolmentId === e.id);
  const today = isoDay(new Date());

  const NEXT: Partial<Record<Stage, { label: string; to: Stage; patch: object; msg: string }>> = {
    medical: { label: "Record medical done", to: "written", patch: { medicalDate: today }, msg: "Medical recorded. Next: written test." },
    written: { label: "Record written test pass", to: "permit", patch: { writtenDate: today, writtenResult: "pass", writtenAttempts: e.writtenAttempts + 1, permitDate: today }, msg: "Written test passed — learner's permit issued today." },
    permit: { label: "Start training", to: "training", patch: {}, msg: "Student moved to training." },
    training: { label: "Move to trial", to: "trial", patch: {}, msg: "Trial stage — book the DMT trial." },
    trial: { label: "Record trial pass", to: "licensed", patch: { licensedDate: today, trialAttempts: e.trialAttempts + 1, status: "completed" }, msg: "Congratulations — licence recorded." },
  };
  const next = NEXT[e.stage];
  const closed = e.status === "cancelled" || e.status === "completed";
  const fail = e.stage === "written" ? ("written" as const) : e.stage === "trial" ? ("trial" as const) : null;

  return (
    <>
      <Link href="/school/students/" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-base-content">
        <ArrowLeft className="size-4" aria-hidden /> Students
      </Link>
      <PageHeader
        title={s.name}
        sub={`${CLASS_LABEL[p.cls]} · ${p.transmission} · enrolled ${fmtDate(e.createdAt)}${e.startStage && e.startStage !== "medical" ? ` · joined at ${STAGE_NAME[e.startStage]}` : ""}${e.status === "cancelled" ? " · enrolment cancelled" : ""}`}
        actions={
          <>
            <button className="btn h-11 rounded-xl border-base-300 bg-base-100" onClick={async () => {
                if (USE_API && !(await attempt(() => sendReminder(e.id), "Couldn't send the SMS"))) return;
                toast("SMS sent", `Reminder sent to ${s.phone}.`, "info");
              }}>
              <MessageSquareText className="size-4" aria-hidden /> Send SMS
            </button>
            <Menu
              label="More actions"
              buttonClassName="btn btn-square h-11 w-11 rounded-xl border-base-300 bg-base-100"
              button={<MoreHorizontal className="size-5" aria-hidden />}
            >
              {(done) => (
                <>
                  <MenuAction icon={<Pencil className="size-4" />} onClick={() => (done(), show("edit"))}>
                    Edit details
                  </MenuAction>
                  {!closed && (
                    <>
                      <MenuAction icon={<CalendarPlus className="size-4" />} onClick={() => (done(), show("exam"))}>
                        Book exam or medical
                      </MenuAction>
                      {fail && (
                        <MenuAction
                          icon={<RotateCcw className="size-4" />}
                          onClick={async () => {
                            done();
                            if (await attempt(() => recordResult(e.id, fail, false), "Couldn't record the result"))
                              toast(fail === "written" ? "Written test fail recorded" : "Trial fail recorded", "The attempt is counted. Book a retake when they're ready.", "info");
                          }}
                        >
                          {fail === "written" ? "Record written test fail" : "Record trial fail"}
                        </MenuAction>
                      )}
                      <MenuAction icon={<UserRoundCog className="size-4" />} onClick={() => (done(), show("instructor"))}>
                        Change instructor
                      </MenuAction>
                      <MenuAction icon={<PackageIcon className="size-4" />} onClick={() => (done(), show("package"))}>
                        Change package
                      </MenuAction>
                      <MenuAction danger icon={<XCircle className="size-4" />} onClick={() => (done(), show("cancel"))}>
                        Cancel enrolment
                      </MenuAction>
                    </>
                  )}
                </>
              )}
            </Menu>
            {next && !closed && (
              <button
                className="btn btn-primary h-11 rounded-xl"
                onClick={async () => {
                  if (await attempt(() => setStage(e.id, next.to, next.patch), "Couldn't update the stage")) toast(next.msg);
                }}
              >
                <Flag className="size-4" aria-hidden /> {next.label}
              </button>
            )}
          </>
        }
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <StageTracker stage={e.stage} startStage={e.startStage} dates={{ medical: e.medicalDate, written: e.writtenDate, permit: e.permitDate, trial: e.trialDate, licensed: e.licensedDate }} />
          <dl className="mt-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            {[
              ["Medical valid to", medicalDateKnown(e) ? fmtDate(d.medicalExpiry) : "—"],
              ["Permit expires", d.permitExpiry ? fmtDate(d.permitExpiry) : "—"],
              ["Earliest trial", d.earliestTrial ? fmtDate(d.earliestTrial) : "—"],
              ["Written attempts", String(e.writtenAttempts)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-base-200 p-3">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <PersonAvatar name={s.name} size="lg" />
            <div className="text-sm">
              <p className="font-semibold">{s.name}</p>
              <p className="flex items-center gap-1 text-muted">
                <Phone className="size-3.5" aria-hidden /> {s.phone}
              </p>
              <p className="text-muted">NIC {s.nic}</p>
            </div>
          </div>
          {s.guardian && (
            <p className="mt-4 rounded-xl bg-base-200 p-3 text-sm">
              Guardian: <span className="font-semibold">{s.guardian.name}</span> ({s.guardian.relation}) · {s.guardian.phone}
            </p>
          )}
          <p className="mt-4 text-xs text-muted">Details shared by the student with consent. Their enrolments at other schools are not visible to you.</p>
        </Card>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card title="Skills" action={e.permitDate ? <ReadinessBadge skills={e.skills} /> : undefined}>
          <SkillBars skills={e.skills} />
        </Card>
        <Card title="Lessons and exams">
          <div className="max-h-[24rem] space-y-2 overflow-y-auto pr-1">{evs.length ? evs.map((ev) => <EventRow key={ev.id} ev={ev} showDay />) : <p className="text-sm text-muted">Nothing yet.</p>}</div>
        </Card>
        <Card
          title="Payments"
          action={
            <button className="btn btn-primary btn-sm rounded-lg" onClick={() => (setAmount(Math.min(balance(e), 5000) || 5000), setPayOpen(true))} disabled={balance(e) === 0}>
              <Banknote className="size-4" aria-hidden /> Record
            </button>
          }
        >
          <p className="text-sm text-muted">Balance</p>
          <p className="font-heading text-2xl font-extrabold tnum">{rs(balance(e))}</p>
          <ul className="mt-3 divide-y divide-base-300">
            {pays.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                <span>
                  <span className="block font-medium">{x.label}</span>
                  <span className="text-xs text-muted">
                    {fmtDate(x.date)}
                    {x.status === "paid" && ` · ${METHOD_LABEL[x.method]}`}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold tnum">{rs(x.amount)}</span>
                  <StatusBadge status={x.status} />
                  {x.status === "paid" && (
                    <button className="btn btn-text btn-xs rounded-md" onClick={() => show("refund", x)} aria-label={`Refund ${x.ref}`}>
                      Refund
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <EditStudentDialog key={`e${open.n}`} open={open.what === "edit"} onClose={close} student={s} />
      <ChangeInstructorDialog key={`i${open.n}`} open={open.what === "instructor"} onClose={close} enrolment={e} />
      <ChangePackageDialog key={`p${open.n}`} open={open.what === "package"} onClose={close} enrolment={e} />
      <CancelEnrolmentDialog key={`c${open.n}`} open={open.what === "cancel"} onClose={close} enrolment={e} studentName={s.name} />
      <RefundDialog key={`r${open.n}`} open={open.what === "refund"} onClose={close} payment={open.payment ?? null} enrolmentCancelled={e.status === "cancelled"} />
      <AppointmentDialog key={`a${open.n}`} open={open.what === "exam"} onClose={close} enrolmentId={e.id} type={e.stage === "trial" ? "trial" : e.stage === "medical" ? "medical" : "written"} />
      <Dialog
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record a payment"
        description={`${s.name} · balance ${rs(balance(e))}`}
        footer={
          <div className="flex justify-end gap-2">
            <button className="btn btn-text h-11 rounded-xl" onClick={() => setPayOpen(false)}>
              Cancel
            </button>
            <button
              className="btn btn-primary h-11 rounded-xl px-6"
              onClick={async () => {
                let ref = "";
                const ok = await attempt(async () => {
                  ref = await pay({ enrolmentId: e.id, amount, method, label: "Payment at desk" });
                }, "Couldn't record the payment");
                setPayOpen(false);
                if (ok) toast("Payment recorded", `${rs(amount)} by ${METHOD_LABEL[method]} · receipt ${ref} sent by SMS.`);
              }}
            >
              Save payment
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Amount (LKR)</span>
            <input type="number" min={100} max={balance(e)} step={500} className="input field-border h-12 text-lg tnum" value={amount} onChange={(ev) => setAmount(Number(ev.target.value))} />
          </label>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Method">
            {(["cash", "bank", "card"] as PaymentMethod[]).map((m) => (
              <button key={m} role="radio" aria-checked={method === m} onClick={() => setMethod(m)} className={`h-11 rounded-xl border text-sm ${method === m ? "border-transparent bg-primary font-semibold text-[#161a2b]" : "border-base-300"}`}>
                {METHOD_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
      </Dialog>
    </>
  );
}
