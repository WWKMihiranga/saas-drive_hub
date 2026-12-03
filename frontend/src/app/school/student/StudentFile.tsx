"use client";
import { isHeavy, packageTitle } from "@/lib/licence";
import { sendReminder } from "@/lib/data/owner";
import { USE_API } from "@/lib/data/config";
import { attempt } from "@/lib/data/attempt";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Banknote, CalendarClock, CalendarPlus, Flag, MessageSquareText, MoreHorizontal, Package as PackageIcon, Pencil, Phone, UserRoundCog, XCircle } from "lucide-react";
import { Menu, MenuAction } from "@/components/ui/Popover";
import { AppointmentDialog } from "@/components/domain/AppointmentDialog";
import { CancelEnrolmentDialog, ChangeInstructorDialog, ChangePackageDialog, EditStudentDialog, RefundDialog } from "./StudentDialogs";
import { RecordMedicalDialog, RecordResultDialog } from "./StageDialogs";
import { useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { Card, EventRow, PageHeader, ReadinessBadge, SkillBars, StatusBadge } from "@/components/domain/portal";
import { StageTracker } from "@/components/domain/StageTracker";
import { PersonAvatar } from "@/components/ui/Brand";
import { PAGE_SIZE, Pagination, usePaged } from "@/components/ui/Pagination";
import { Dialog } from "@/components/ui/Dialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { AttemptHistory } from "@/components/domain/AttemptHistory";
import { toast } from "@/components/ui/Toast";
import { balance, computeLicenceDates, medicalDateKnown, nextStep } from "@/lib/rules";
import { METHOD_LABEL, fmtDate, rs } from "@/lib/format";
import type { Payment, PaymentMethod, StartStage } from "@/lib/types";

/** Header note for students who registered at a later stage ("joined at practical lessons"). */
const STAGE_NAME: Record<StartStage, string> = { medical: "the medical", written: "the written test", training: "practical lessons", trial: "the trial" };

type Open = "edit" | "instructor" | "package" | "cancel" | "exam" | "refund" | "medical" | "result" | null;

export function StudentFile() {
  const id = useSearchParams().get("id");
  const { data, enrolments, events, payments } = useSchoolView();
  const setStage = useDemo((s) => s.setStage);
  const pay = useDemo((s) => s.recordPayment);
  const [payOpen, setPayOpen] = useState(false);
  const [reapplying, setReapplying] = useState(false);
  const reapply = useDemo((s) => s.reapply);
  const [amount, setAmount] = useState(5000);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const e = enrolments.find((x) => x.id === id);
  // `n` remounts a form on every open, so it starts from the current values.
  const [open, setOpen] = useState<{ what: Open; n: number; payment?: Payment }>({ what: null, n: 0 });
  const show = (what: Open, payment?: Payment) => setOpen((o) => ({ what, n: o.n + 1, payment }));
  const close = () => setOpen((o) => ({ ...o, what: null }));
  // Paged here, before the early return, so the hooks always run in the same order.
  const evPaged = usePaged(e ? events.filter((x) => x.enrolmentId === e.id || x.studentId === e.studentId).filter((x) => x.status !== "cancelled") : [], PAGE_SIZE.short, id ?? "");
  const payPaged = usePaged(e ? payments.filter((x) => x.enrolmentId === e.id) : [], PAGE_SIZE.short, id ?? "");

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
  const heavy = isHeavy(p);
  const d = computeLicenceDates(e, s, heavy);
  // What the office records next, and from when (each step is dated the day it really happened).
  const next = nextStep(e, s, events, new Date(), heavy);
  const closed = e.status === "cancelled" || e.status === "completed";
  const takeStep = async () => {
    if (!next?.ready) return;
    if (next.action === "medical") return show("medical");
    if (next.action === "reapply") return setReapplying(true);
    if (next.action === "written" || next.action === "trial") return show("result");
    const to = next.action === "training" ? "training" : "trial";
    if (await attempt(() => setStage(e.id, to), "Couldn't update the stage")) toast(to === "training" ? "Student moved to training" : "Trial stage", to === "training" ? "Book their practical lessons." : "Book the DMT trial.");
  };

  return (
    <>
      <Link href="/school/students/" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-base-content">
        <ArrowLeft className="size-4" aria-hidden /> Students
      </Link>
      <PageHeader
        title={s.name}
        sub={`${packageTitle(p)} (${p.transmission}), enrolled ${fmtDate(e.createdAt)}${e.startStage && e.startStage !== "medical" ? `, joined at ${STAGE_NAME[e.startStage]}` : ""}${e.status === "cancelled" ? ", enrolment cancelled" : ""}`}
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
            {next && (
              <button className="btn btn-primary h-11 rounded-xl" disabled={!next.ready} title={next.ready ? undefined : next.note} aria-describedby="next-step-note" onClick={takeStep}>
                <Flag className="size-4" aria-hidden /> {next.label}
              </button>
            )}
          </>
        }
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <StageTracker stage={e.stage} startStage={e.startStage} dates={{ medical: e.medicalDate, written: e.writtenDate, permit: e.permitDate, trial: e.trialDate, licensed: e.licensedDate }} />
          {next && (
            <div id="next-step-note" className="mt-6 flex flex-col gap-3 rounded-xl bg-base-200 px-4 py-3.5 text-sm text-base-content sm:flex-row sm:items-center">
              <span className="flex min-w-0 flex-1 items-start gap-2.5">
                <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <span>
                  <span className="font-semibold">{next.ready ? "Next: " : "Not yet: "}</span>
                  {next.note}
                </span>
              </span>
              {next.unbooked && (
                <button className="btn btn-sm h-9 shrink-0 self-start rounded-lg border-base-300 bg-base-100 sm:self-auto" onClick={() => show("exam")}>
                  <CalendarPlus className="size-4" aria-hidden /> Book
                </button>
              )}
            </div>
          )}
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            {[
              ["Medical valid to", medicalDateKnown(e) ? fmtDate(d.medicalExpiry) : "Not yet known"],
              ["Permit expires", d.permitExpiry ? fmtDate(d.permitExpiry) : "Not yet known"],
              ["Earliest trial", d.earliestTrial ? fmtDate(d.earliestTrial) : "Not yet known"],
              e.stage === "trial" || e.stage === "licensed" ? ["Trial attempts", String(e.trialAttempts)] : ["Written attempts", String(e.writtenAttempts)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-base-200 p-3">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          {(e.attempts?.length ?? 0) > 0 && (
            <div className="mt-6">
              <p className="t-eyebrow mb-3 text-muted">Exam attempts</p>
              <AttemptHistory enrolment={e} />
            </div>
          )}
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
              Guardian: <span className="font-semibold">{s.guardian.name}</span> ({s.guardian.relation}), {s.guardian.phone}
            </p>
          )}
          <p className="mt-4 text-xs text-muted">Details shared by the student with consent. Their enrolments at other schools are not visible to you.</p>
        </Card>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card title="Skills" action={e.permitDate ? <ReadinessBadge skills={e.skills} licensed={e.stage === "licensed"} /> : undefined}>
          <SkillBars skills={e.skills} />
        </Card>
        <Card
          title="Lessons and exams"
          action={
            <Link href={`/school/calendar/?student=${e.studentId}`} className="text-sm font-semibold text-accent-text">
              Open in calendar
            </Link>
          }
        >
          <div id={evPaged.anchor} className="scroll-mt-24 space-y-2">{evPaged.total ? evPaged.items.map((ev) => <EventRow key={ev.id} ev={ev} showDay />) : <p className="text-sm text-muted">Nothing yet.</p>}</div>
          <Pagination paged={evPaged} noun="entries" compact />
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
            {payPaged.items.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                <span>
                  <span className="block font-medium">{x.label}</span>
                  <span className="text-xs text-muted">
                    {fmtDate(x.date)}
                    {x.status === "paid" && `, ${METHOD_LABEL[x.method]}`}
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
          <Pagination paged={payPaged} noun="payments" compact />
        </Card>
      </div>

      <EditStudentDialog key={`e${open.n}`} open={open.what === "edit"} onClose={close} student={s} />
      <ChangeInstructorDialog key={`i${open.n}`} open={open.what === "instructor"} onClose={close} enrolment={e} />
      <ChangePackageDialog key={`p${open.n}`} open={open.what === "package"} onClose={close} enrolment={e} />
      <CancelEnrolmentDialog key={`c${open.n}`} open={open.what === "cancel"} onClose={close} enrolment={e} studentName={s.name} />
      <RefundDialog key={`r${open.n}`} open={open.what === "refund"} onClose={close} payment={open.payment ?? null} enrolmentCancelled={e.status === "cancelled"} />
      {next?.action === "medical" && <RecordMedicalDialog key={`m${open.n}`} open={open.what === "medical"} onClose={close} enrolment={e} exam={next.exam} onBook={() => show("exam")} />}
      {(next?.action === "written" || next?.action === "trial") && (
        <RecordResultDialog key={`t${open.n}`} open={open.what === "result"} onClose={close} enrolment={e} test={next.action} exam={next.exam} minDate={next.minDate} onBook={() => show("exam")} />
      )}
      {next?.action === "reapply" && next.test && (
        <ConfirmDialog
          open={reapplying}
          onClose={() => setReapplying(false)}
          danger={false}
          title="Record a new DMT application?"
          description={`All ${next.test === "written" ? "written test" : "trial"} attempts on the last application are used. Record this once ${s.name.split(" ")[0]} has re-applied at the DMT; the attempts count starts again and a re-sit can be booked.`}
          confirmLabel="Yes, record it"
          keepLabel="Not yet"
          onConfirm={async () => {
            const test = next.test!;
            const ok = await attempt(() => reapply(e.id, test), "Couldn't record the application");
            if (ok) toast("New DMT application recorded", `Book the ${test === "written" ? "written test" : "trial"} re-sit when it's ready.`);
            return ok;
          }}
        />
      )}
      <AppointmentDialog key={`a${open.n}`} open={open.what === "exam"} onClose={close} enrolmentId={e.id} type={e.stage === "trial" ? "trial" : e.stage === "medical" ? "medical" : "written"} />
      <Dialog
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record a payment"
        description={`${s.name}, balance ${rs(balance(e))}`}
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
                if (ok) toast("Payment recorded", `${rs(amount)} by ${METHOD_LABEL[method]}. Receipt ${ref} sent by SMS.`);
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
