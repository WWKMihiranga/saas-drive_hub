"use client";
import { useEffect, useMemo, useState } from "react";
import { CalendarCheck2, CalendarRange, Check, FileDown, FileSpreadsheet, FileText, Info, Pencil, RotateCcw, UserPlus, Users } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { Field, describedBy } from "@/components/ui/Field";
import { Menu, MenuAction } from "@/components/ui/Popover";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/Toast";
import { PersonAvatar } from "@/components/ui/Brand";
import { EXPENSE_METHOD_ICON } from "@/components/domain/ExpenseBits";
import { attempt, attemptForm } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";
import { fetchSalarySheet } from "@/lib/data/owner";
import { EPF_EMPLOYEE_PERCENT, EPF_EMPLOYER_PERCENT, ETF_PERCENT, EXPENSE_METHOD_LABEL, MINIMUM_MONTHLY_WAGE, PAY_TYPE_LABEL, monthLabel, recentMonths, salarySheet, salaryTable } from "@/lib/expenses";
import { useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { accountName } from "@/lib/cashbook";
import { isoDay } from "@/lib/dates";
import { cn, fmtDate, rs } from "@/lib/format";
import type { ExpenseMethod, Payee, SalaryLine, SalarySheet } from "@/lib/types";
import { PayeeDialog } from "./PayeeDialog";

const day = (d: string) => fmtDate(`${d}T00:00:00`);

/** The month's sheet: worked out in the browser (demo) or by the API (live), which has the whole calendar. */
function useSheet(month: string): SalarySheet | null {
  const data = useDemo((s) => s.data);
  const local = useMemo(
    () => (USE_API ? null : salarySheet(month, data.payees ?? [], data.events, data.salaryRuns ?? [], (id) => data.instructors.find((i) => i.id === id)?.name)),
    [month, data],
  );
  const [remote, setRemote] = useState<{ month: string; data: typeof data; sheet: SalarySheet } | null>(null);
  useEffect(() => {
    if (!USE_API) return;
    let live = true;
    fetchSalarySheet(month)
      .then((sheet) => live && setRemote({ month, data, sheet }))
      .catch((e: Error) => live && toast("Couldn't load salaries", e.message, "warning"));
    return () => {
      live = false;
    };
  }, [month, data]);
  if (!USE_API) return local;
  // Reload after a change (new data) without flashing the old month.
  return remote && remote.month === month ? remote.sheet : null;
}

export function SalariesTab() {
  const { school, instructors } = useSchoolView();
  const payees = useDemo((s) => s.data.payees) ?? [];
  const undo = useDemo((s) => s.undoSalaries);
  const months = useMemo(() => recentMonths(12), []);
  const [month, setMonth] = useState(months[1]);
  const sheet = useSheet(month);
  const [payee, setPayee] = useState<{ open: boolean; payee?: Payee; n: number }>({ open: false, n: 0 });
  const [recording, setRecording] = useState({ open: false, n: 0 });
  const [undoing, setUndoing] = useState(false);
  const [busy, setBusy] = useState(false);
  const current = month === months[0];
  const run = sheet?.run;
  const unpaid = instructors.filter((i) => !payees.some((p) => p.instructorId === i.id));
  const below = sheet?.lines.filter((l) => l.payType === "monthly" && l.gross < MINIMUM_MONTHLY_WAGE) ?? [];
  const editPay = (l: SalaryLine) => {
    const p = payees.find((x) => x.id === l.payeeId);
    if (p) setPayee((d) => ({ open: true, payee: p, n: d.n + 1 }));
  };

  const exportAs = async (kind: "csv" | "xlsx" | "pdf") => {
    if (!sheet?.lines.length) return toast("Nothing to export", "No one is on the payroll for this month.", "info");
    setBusy(true);
    try {
      const { toCsv, toXlsx, toPdf, download } = await import("@/lib/export");
      const table = salaryTable(sheet, { school: school.name, generated: new Date() });
      const blob = kind === "csv" ? toCsv(table) : kind === "xlsx" ? toXlsx(table) : toPdf(table, rs);
      download(blob, `${school.slug}-salaries-${month}.${kind}`);
      toast("Export ready", `${monthLabel(month)} as ${kind === "xlsx" ? "Excel" : kind.toUpperCase()}`);
    } catch {
      toast("Couldn't export", "Downloads may be blocked in this browser.", "warning");
    } finally {
      setBusy(false);
    }
  };

  const t = sheet?.totals;
  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Select size="sm" className="h-10 min-w-[12rem]" label="Month" icon={<CalendarRange className="size-4" />} value={month} onChange={setMonth} options={months.map((m, i) => ({ value: m, label: monthLabel(m), hint: i === 0 ? "This month, so far" : undefined }))} />
          {sheet &&
            (run ? (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-success px-3 text-xs font-semibold text-success-content">
                <Check className="size-3.5" aria-hidden /> Paid {day(run.paidOn)} ({EXPENSE_METHOD_LABEL[run.method]})
              </span>
            ) : (
              <span className="inline-flex h-8 items-center rounded-full bg-base-200 dark:bg-base-300 px-3 text-xs font-semibold text-base-content">{current ? "Month in progress" : "Not recorded yet"}</span>
            ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button className="btn h-11 rounded-xl border-base-300 bg-base-100" onClick={() => setPayee((d) => ({ open: true, payee: undefined, n: d.n + 1 }))}>
            <UserPlus className="size-4" aria-hidden /> Add person
          </button>
          <Menu
            label="Export salary sheet"
            buttonClassName="btn h-11 w-full rounded-xl border-base-300 bg-base-100"
            button={
              <>
                {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <FileDown className="size-4" aria-hidden />} Export
              </>
            }
          >
            {(done) => (
              <>
                <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted">{monthLabel(month)} salary sheet</p>
                <MenuAction icon={<FileSpreadsheet className="size-4" />} onClick={() => (done(), exportAs("xlsx"))}>
                  Excel (.xlsx)
                </MenuAction>
                <MenuAction icon={<FileText className="size-4" />} onClick={() => (done(), exportAs("csv"))}>
                  CSV (Sheets, Numbers)
                </MenuAction>
                <MenuAction icon={<FileDown className="size-4" />} onClick={() => (done(), exportAs("pdf"))}>
                  PDF (to print or share)
                </MenuAction>
              </>
            )}
          </Menu>
          {run ? (
            <button className="btn col-span-2 h-11 rounded-xl border-base-300 bg-base-100" onClick={() => setUndoing(true)}>
              <RotateCcw className="size-4" aria-hidden /> Undo
            </button>
          ) : (
            <button className="btn btn-primary col-span-2 h-11 rounded-xl" disabled={!sheet || !sheet.lines.some((l) => l.gross > 0)} onClick={() => setRecording((r) => ({ open: true, n: r.n + 1 }))}>
              <CalendarCheck2 className="size-4" aria-hidden /> Record as paid
            </button>
          )}
        </div>
      </div>

      {!sheet || !t ? (
        <div className="mt-5 space-y-3" aria-busy="true">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : (
        <>
          <dl className="mt-5 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
            {[
              ["Gross pay", t.gross, `${sheet.lines.length} people`],
              ["Take-home pay", t.net, `after EPF ${EPF_EMPLOYEE_PERCENT}%`],
              ["EPF + ETF (school)", t.employerEpf + t.etf, `${EPF_EMPLOYER_PERCENT}% + ${ETF_PERCENT}% on top`],
              ["Cost to the school", t.cost, run ? "recorded as expenses" : "when recorded"],
            ].map(([k, v, hint]) => (
              <div key={k as string} className="card-surface p-4">
                <dt className="text-sm text-muted">{k}</dt>
                <dd className="mt-1 font-heading text-lg font-bold tnum sm:text-xl">{rs(v as number)}</dd>
                <dd className="text-xs text-muted">{hint}</dd>
              </div>
            ))}
          </dl>

          {sheet.lines.length === 0 ? (
            <div className="card-surface mt-4 flex flex-col items-center gap-2 px-6 py-12 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-base-200 dark:bg-base-300">
                <Users className="size-5" aria-hidden />
              </span>
              <p className="font-semibold">No one on the payroll yet</p>
              <p className="max-w-sm text-sm text-muted">Add your instructors and office staff with how they&apos;re paid. Lessons are counted from the calendar each month.</p>
              <button className="btn btn-primary mt-2 h-11 rounded-xl" onClick={() => setPayee((d) => ({ open: true, payee: undefined, n: d.n + 1 }))}>
                <UserPlus className="size-4" aria-hidden /> Add person
              </button>
            </div>
          ) : (
            <>
              {/* Tablets and desktop */}
              <div className="card-surface mt-4 hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[46rem] text-left text-sm">
                  <thead className="border-b border-base-300 bg-base-200/60 text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="py-3 pl-5 pr-3 font-medium">Name</th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">Lessons</th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">Gross</th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">EPF {EPF_EMPLOYEE_PERCENT}%</th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">Take-home</th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">School EPF/ETF</th>
                      <th scope="col" className="py-3 pl-3 pr-5">
                        <span className="sr-only">Pay terms</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-base-300">
                    {sheet.lines.map((l) => (
                      <tr key={l.payeeId} className="transition-colors hover:bg-base-200/50">
                        <td className="py-3 pl-5 pr-3">
                          <span className="flex min-w-0 items-center gap-3">
                            <PersonAvatar name={l.name} size="sm" />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold">{l.name}</span>
                              <span className="block truncate text-xs text-muted">
                                {l.role}, {PAY_TYPE_LABEL[l.payType]}
                              </span>
                            </span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right tnum">
                          {l.payType === "monthly" ? (
                            <span className="text-muted">None</span>
                          ) : (
                            <>
                              {l.lessons + l.noShows}
                              {l.noShows > 0 && <span className="block text-xs text-muted">incl. {l.noShows} no-show{l.noShows === 1 ? "" : "s"}</span>}
                            </>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right tnum">
                          <span className="font-semibold">{rs(l.gross)}</span>
                          {l.payType === "basic_lessons" && <span className="block text-xs text-muted">{rs(l.basic)} + {rs(l.lessonPay)}</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right tnum text-muted">{l.employeeEpf ? `− ${rs(l.employeeEpf)}` : "None"}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tnum">{rs(l.net)}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-right tnum">{l.employerEpf + l.etf ? rs(l.employerEpf + l.etf) : "None"}</td>
                        <td className="py-3 pl-3 pr-5 text-right">
                          {!run && payees.some((p) => p.id === l.payeeId) && (
                            <button className="btn btn-sm btn-square h-8 w-8 rounded-lg border-base-300 bg-base-100" onClick={() => editPay(l)} aria-label={`Pay terms for ${l.name}`} title="Pay terms">
                              <Pencil className="size-3.5" aria-hidden />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-base-300 bg-base-200/60 font-semibold">
                    <tr>
                      <td className="py-3 pl-5 pr-3">Total</td>
                      <td className="px-3 py-3 text-right tnum">{sheet.lines.reduce((s, l) => s + l.lessons + l.noShows, 0)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tnum">{rs(t.gross)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tnum">{t.employeeEpf ? `− ${rs(t.employeeEpf)}` : "None"}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tnum">{rs(t.net)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tnum">{rs(t.employerEpf + t.etf)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Phones */}
              <ul className="card-surface mt-4 divide-y divide-base-300 overflow-hidden sm:grid sm:grid-cols-2 sm:divide-y-0 sm:gap-px sm:bg-base-300 lg:hidden [&>li]:bg-base-100">
                {sheet.lines.map((l) => (
                  <li key={l.payeeId} className="px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <PersonAvatar name={l.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{l.name}</p>
                        <p className="truncate text-xs text-muted">
                          {l.role}, {PAY_TYPE_LABEL[l.payType]}
                        </p>
                      </div>
                      {!run && payees.some((p) => p.id === l.payeeId) && (
                        <button className="btn btn-sm btn-square h-9 w-9 rounded-lg border-base-300 bg-base-100" onClick={() => editPay(l)} aria-label={`Pay terms for ${l.name}`}>
                          <Pencil className="size-4" aria-hidden />
                        </button>
                      )}
                    </div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                      {[
                        ["Gross", rs(l.gross)],
                        ["Take-home", rs(l.net)],
                        [l.payType === "monthly" ? "EPF 8%" : "Lessons", l.payType === "monthly" ? (l.employeeEpf ? rs(l.employeeEpf) : "None") : String(l.lessons + l.noShows)],
                      ].map(([k, v]) => (
                        <div key={k} className="rounded-lg bg-base-200 px-2.5 py-2">
                          <dt className="text-muted">{k}</dt>
                          <dd className="text-sm font-semibold tnum">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            </>
          )}

          <div className="mt-4 space-y-2">
            {!run && unpaid.length > 0 && (
              <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-base-200 px-4 py-3 text-sm">
                <span>
                  No pay terms yet: <span className="font-medium">{unpaid.map((i) => i.name).join(", ")}</span>
                </span>
                <button type="button" className="btn btn-sm h-9 rounded-lg border-base-300 bg-base-100" onClick={() => setPayee((d) => ({ open: true, payee: undefined, n: d.n + 1 }))}>
                  <UserPlus className="size-4" aria-hidden /> Add
                </button>
              </p>
            )}
            {below.length > 0 && !run && (
              <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
                {below.map((l) => l.name).join(", ")} {below.length === 1 ? "is" : "are"} paid below the national minimum wage of {rs(MINIMUM_MONTHLY_WAGE)} a month (fine for part-time work).
              </p>
            )}
            <p className="flex items-start gap-2 px-1 text-xs text-muted">
              <Info className="mt-px size-3.5 shrink-0" aria-hidden />
              <span>
                Lessons are the instructor&apos;s completed and no-show lessons in the calendar for the month. EPF {EPF_EMPLOYEE_PERCENT}% is deducted from pay; the school adds EPF {EPF_EMPLOYER_PERCENT}% and ETF {ETF_PERCENT}% on gross pay. Freelance instructors have neither.
              </span>
            </p>
          </div>
        </>
      )}

      <PayeeDialog key={`p${payee.n}`} open={payee.open} payee={payee.payee} onClose={() => setPayee((d) => ({ ...d, open: false }))} />
      {sheet && <RecordDialog key={`r${recording.n}`} open={recording.open} onClose={() => setRecording((r) => ({ ...r, open: false }))} sheet={sheet} />}
      <ConfirmDialog
        open={undoing}
        onClose={() => setUndoing(false)}
        title={`Undo ${monthLabel(month)} salaries?`}
        description="The month and its salary expenses are removed, so you can correct pay terms and record it again."
        confirmLabel="Undo"
        onConfirm={async () => {
          if (run && (await attempt(() => undo(run.id), "Couldn't undo the salaries"))) toast("Salaries undone", `${monthLabel(month)} is no longer recorded as paid.`, "info");
        }}
      />
    </>
  );
}

/** "Record as paid": the date and how salaries were paid; adds the salary expenses. */
function RecordDialog({ open, onClose, sheet }: { open: boolean; onClose: () => void; sheet: SalarySheet }) {
  const record = useDemo((s) => s.recordSalaries);
  const today = isoDay(new Date());
  const first = `${sheet.month}-01`;
  const [y, m] = sheet.month.split("-").map(Number);
  const last = isoDay(new Date(y, m, 0));
  const [paidOn, setPaidOn] = useState(last < today ? last : today);
  const [method, setMethod] = useState<ExpenseMethod>("bank");
  const banks = (useDemo((s) => s.data.accounts) ?? []).filter((a) => a.kind === "bank" && a.active);
  const [accountId, setAccountId] = useState(banks[0]?.id ?? "");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const paid = sheet.lines.filter((l) => l.gross > 0);
  const t = sheet.totals;

  const save = async () => {
    if (!paidOn || paidOn < first || paidOn > today) return setError(`Choose a date from ${day(first)} to today.`);
    setBusy(true);
    const ok = await attemptForm(() => record(sheet.month, paidOn, method, accountId || undefined), (_f, msg) => setError(msg), "Couldn't record the salaries");
    setBusy(false);
    if (!ok) return;
    onClose();
    toast("Salaries recorded", `${monthLabel(sheet.month)}: ${rs(t.cost)} added to expenses.`);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={`Record ${monthLabel(sheet.month)} as paid`}
      description={`Adds ${paid.length} salary expense${paid.length === 1 ? "" : "s"}${t.employerEpf + t.etf > 0 ? " and one for the school's EPF and ETF" : ""}.`}
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn btn-text h-11 rounded-xl" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary h-11 rounded-xl px-6" onClick={save} disabled={busy}>
            {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <Check className="size-4" aria-hidden />}
            Record as paid
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <dl className="divide-y divide-base-300 rounded-xl bg-base-200 px-4 text-sm">
          {[
            ["Take-home pay to staff", t.net],
            [`EPF ${EPF_EMPLOYEE_PERCENT}% + ${EPF_EMPLOYER_PERCENT}% to the EPF`, t.employeeEpf + t.employerEpf],
            [`ETF ${ETF_PERCENT}% to the ETF board`, t.etf],
          ].map(([k, v]) => (
            <div key={k as string} className="flex justify-between gap-3 py-2.5">
              <dt className="text-muted">{k}</dt>
              <dd className="font-medium tnum">{rs(v as number)}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-3 py-2.5 font-semibold">
            <dt>Cost to the school</dt>
            <dd className="tnum">{rs(t.cost)}</dd>
          </div>
        </dl>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field required label="Paid on" id="sal-paid-on" error={error}>
            <input
              id="sal-paid-on"
              type="date"
              data-autofocus
              className="input field-border h-12"
              min={first}
              max={today}
              value={paidOn}
              aria-invalid={!!error || undefined}
              aria-describedby={describedBy("sal-paid-on", error)}
              onChange={(e) => (setPaidOn(e.target.value), setError(undefined))}
            />
          </Field>
          <Field label="Paid by" id="sal-method">
            <Select<ExpenseMethod>
              id="sal-method"
              label="Paid by"
              value={method}
              onChange={setMethod}
              options={(Object.keys(EXPENSE_METHOD_LABEL) as ExpenseMethod[]).map((k) => {
                const I = EXPENSE_METHOD_ICON[k];
                return { value: k, label: EXPENSE_METHOD_LABEL[k], icon: <I className={cn("size-4")} /> };
              })}
            />
          </Field>
          {banks.length > 0 && (
            <Field label="Paid from" id="sal-account" className="sm:col-span-2">
              <Select
                id="sal-account"
                label="Paid from"
                value={accountId}
                onChange={(v) => (setAccountId(v), setMethod(v ? "bank" : "cash"))}
                options={[{ value: "", label: "Main cash book" }, ...banks.map((a) => ({ value: a.id, label: accountName(a), hint: a.branch }))]}
              />
            </Field>
          )}
        </div>
      </div>
    </Dialog>
  );
}
