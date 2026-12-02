"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ArrowLeftRight, BookOpenText, CalendarRange, FileDown, FileSpreadsheet, FileText, Landmark, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/domain/portal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Menu, MenuAction } from "@/components/ui/Popover";
import { Select } from "@/components/ui/Select";
import { toast } from "@/components/ui/Toast";
import { attempt } from "@/lib/data/attempt";
import { accountName, ledger, ledgerFor, ledgerTable, type LedgerRow, type LedgerSources } from "@/lib/cashbook";
import { PERIOD_LABEL, periodRange, type Period } from "@/lib/payments";
import { useMoneyAccess, useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { isoDay } from "@/lib/dates";
import { cn, fmtDate, rs } from "@/lib/format";
import { AccountDialog } from "./AccountDialog";
import { TransactionDialog } from "./TransactionDialog";

const PERIODS: Period[] = ["thisMonth", "lastMonth", "all", "custom"];
const day = (d: string) => (d.startsWith("0000") ? "—" : fmtDate(`${d}T00:00:00`));
const entries = (n: number) => `${n} ${n === 1 ? "entry" : "entries"}`;
const signed = (n: number) => (n < 0 ? `− ${rs(-n)}` : rs(n));

export default function Page() {
  // useSearchParams (?account=) needs a Suspense boundary in a static export.
  return (
    <Suspense>
      <CashBook />
    </Suspense>
  );
}

function CashBook() {
  const params = useSearchParams();
  const router = useRouter();
  const allowed = useMoneyAccess();
  const hydrated = useDemo((s) => s.hydrated);
  const { school, payments, vehicles, data } = useSchoolView();
  const accounts = useMemo(() => data.accounts ?? [], [data.accounts]);
  const removeTransfer = useDemo((s) => s.deleteTransfer);
  const [period, setPeriod] = useState<Period>("thisMonth");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [record, setRecord] = useState({ open: false, n: 0 });
  const [edit, setEdit] = useState<{ open: boolean; account?: (typeof accounts)[number]; n: number }>({ open: false, n: 0 });
  const [deleting, setDeleting] = useState<LedgerRow | null>(null);
  const [busy, setBusy] = useState(false);

  const sources: LedgerSources = useMemo(
    () => ({ accounts, payments, expenses: data.expenses ?? [], transfers: data.transfers ?? [], vehicles, nameOf: (id: string) => data.students.find((s) => s.id === id)?.name ?? "Student" }),
    [accounts, payments, data.expenses, data.transfers, data.students, vehicles],
  );
  const ledgers = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, ledger(a, sources)])), [accounts, sources]);
  const balances = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, ledgers[a.id].at(-1)?.balance ?? 0])), [accounts, ledgers]);
  const shown = accounts.filter((a) => a.active || params.get("account") === a.id);
  const account = accounts.find((a) => a.id === params.get("account")) ?? accounts[0];
  const total = shown.reduce((s, a) => s + balances[a.id], 0);
  const select = (id: string) => router.replace(`/school/cashbook/?account=${id}`, { scroll: false });

  const [lo, hi] = periodRange(period, new Date(), from, to);
  const view = account ? ledgerFor(ledgers[account.id], lo, hi) : null;
  const scope = period === "custom" ? `${lo ? fmtDate(lo) : "Start"} to ${hi ? fmtDate(hi) : "today"}` : PERIOD_LABEL[period];

  const exportAs = async (kind: "csv" | "xlsx" | "pdf") => {
    if (!account || !view?.rows.length) return toast("Nothing to export", "No entries in this period.", "info");
    setBusy(true);
    try {
      const { toCsv, toXlsx, toPdf, download } = await import("@/lib/export");
      const table = ledgerTable(account, view, { school: school.name, scope, generated: new Date() });
      const blob = kind === "csv" ? toCsv(table) : kind === "xlsx" ? toXlsx(table) : toPdf(table, signed);
      download(blob, `${school.slug}-${account.kind === "cash" ? "cash-book" : (account.bank ?? "bank").toLowerCase().replace(/[^a-z]+/g, "-")}-${isoDay(new Date())}.${kind}`);
      toast("Export ready", `${view.rows.length} entries · ${kind === "xlsx" ? "Excel" : kind.toUpperCase()}`);
    } catch {
      toast("Couldn't export", "Downloads may be blocked in this browser.", "warning");
    } finally {
      setBusy(false);
    }
  };

  if (hydrated && !allowed)
    return (
      <>
        <PageHeader title="Cash book" />
        <div className="card-surface flex flex-col items-center gap-3 px-6 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-base-200">
            <Lock className="size-5" aria-hidden />
          </span>
          <p className="font-semibold">Only the owner and accountant see the cash book</p>
        </div>
      </>
    );

  const action = (r: LedgerRow) =>
    r.kind === "fee" ? (
      <span className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full border border-base-300 px-2.5 text-xs text-muted" title="Goes with its transaction">
        <Lock className="size-3" aria-hidden /> Fee
      </span>
    ) : r.transferId && (r.kind === "transfer" || r.kind === "other") ? (
      <button className="btn btn-sm btn-square h-8 w-8 rounded-lg border-base-300 bg-base-100" onClick={() => setDeleting(r)} aria-label={`Delete ${r.title}`} title="Delete">
        <Trash2 className="size-3.5" aria-hidden />
      </button>
    ) : null;
  const title = (r: LedgerRow) =>
    r.enrolmentId ? (
      <Link href={`/school/student/?id=${r.enrolmentId}`} className="font-medium hover:underline">
        {r.title}
      </Link>
    ) : (
      <span className="font-medium">{r.title}</span>
    );

  return (
    <>
      <PageHeader
        eyebrow="Cash · banks · transfers"
        title="Cash book"
        sub={
          <>
            All accounts together: <span className="font-semibold text-base-content tnum">{signed(total)}</span>
          </>
        }
        actions={
          <>
            <button className="btn order-2 h-11 rounded-xl border-base-300 bg-base-100 sm:order-1" onClick={() => setEdit((e) => ({ open: true, account: undefined, n: e.n + 1 }))}>
              <Plus className="size-4" aria-hidden /> Add bank account
            </button>
            <button className="btn btn-primary order-1 h-11 rounded-xl sm:order-2" disabled={!account} onClick={() => setRecord((r) => ({ open: true, n: r.n + 1 }))}>
              <ArrowLeftRight className="size-4" aria-hidden /> Record transaction
            </button>
          </>
        }
      />

      {/* Accounts: the main cash book first, then each bank separately */}
      <div className="no-scrollbar -mx-4 -my-1 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 py-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3 xl:grid-cols-4" role="group" aria-label="Accounts">
        {shown.map((a) => {
          const on = a.id === account?.id;
          const Icon = a.kind === "cash" ? BookOpenText : Landmark;
          return (
            <button
              key={a.id}
              type="button"
              aria-pressed={on}
              onClick={() => select(a.id)}
              className={cn("card-surface flex w-[85%] max-w-[20rem] shrink-0 snap-start flex-col gap-3 p-4 text-left transition-colors only:w-full only:max-w-none sm:w-auto sm:max-w-none", on ? "ring-2 ring-[#161a2b] dark:ring-primary" : "hover:bg-base-200/50")}
            >
              <span className="flex items-start gap-3">
                <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors", on ? "bg-[#161a2b] text-primary dark:bg-primary dark:text-[#0e111b]" : "bg-base-200 text-base-content")}>
                  <Icon className="size-[1.1rem]" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{a.kind === "cash" ? "Main cash book" : a.bank}</span>
                  <span className="block truncate text-xs text-muted">{a.kind === "cash" ? "Cash in hand" : [a.branch, a.accountNo && `··${a.accountNo.replace(/\D/g, "").slice(-4)}`].filter(Boolean).join(" · ")}</span>
                </span>
              </span>
              <span>
                <span className="block text-xs text-muted">Balance{!a.active && " · closed"}</span>
                <span className={cn("block font-heading text-xl font-bold tnum", balances[a.id] < 0 && "text-error")}>{signed(balances[a.id])}</span>
              </span>
            </button>
          );
        })}
      </div>

      {account && view && (
        <section className="mt-8" aria-label={`${accountName(account)} ledger`}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2.5">
              <h2 className="t-h3 truncate font-heading text-lg font-bold">{accountName(account)}</h2>
              <button className="btn btn-sm btn-square h-8 w-8 shrink-0 rounded-lg border-base-300 bg-base-100" onClick={() => setEdit((e) => ({ open: true, account, n: e.n + 1 }))} aria-label={`Edit ${accountName(account)}`} title="Edit">
                <Pencil className="size-3.5" aria-hidden />
              </button>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2 sm:flex">
              <Select<Period> size="sm" className="h-10 sm:min-w-[11rem]" label="Period" icon={<CalendarRange className="size-4" />} value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p, label: PERIOD_LABEL[p] }))} />
              <Menu
                label="Export ledger"
                buttonClassName="btn h-10 rounded-full border-base-300 bg-base-100 px-4 text-sm"
                button={
                  <>
                    {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <FileDown className="size-4" aria-hidden />} Export
                  </>
                }
              >
                {(done) => (
                  <>
                    <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted">{scope}</p>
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
            </div>
          </div>
          {period === "custom" && (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:max-w-md">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted">From</span>
                <input type="date" className="input field-border h-10 text-sm" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted">To</span>
                <input type="date" className="input field-border h-10 text-sm" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>
          )}

          <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Brought forward", signed(view.broughtForward), "before this period"],
              ["Money in", rs(view.moneyIn), entries(view.rows.filter((r) => r.in > 0).length)],
              ["Money out", rs(view.moneyOut), entries(view.rows.filter((r) => r.out > 0).length)],
              ["Balance", signed(view.closing), hi && hi < isoDay(new Date()) ? `at ${fmtDate(hi)}` : "now"],
            ].map(([k, v, h]) => (
              <div key={k} className="card-surface p-4">
                <dt className="text-sm text-muted">{k}</dt>
                <dd className="mt-1 font-heading text-lg font-bold tnum sm:text-xl">{v}</dd>
                <dd className="text-xs text-muted">{h}</dd>
              </div>
            ))}
          </dl>

          {view.rows.length === 0 ? (
            <div className="card-surface mt-4 flex flex-col items-center gap-2 px-6 py-12 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-base-200">
                <ArrowLeftRight className="size-5" aria-hidden />
              </span>
              <p className="font-semibold">No entries in this period</p>
              <p className="max-w-sm text-sm text-muted">{account.kind === "cash" ? "Student payments, cash expenses and transfers show here as they happen." : "Deposits, withdrawals and expenses paid from this account show here."}</p>
            </div>
          ) : (
            <>
              {/* Tablets and desktop: the ledger, oldest first, with the running balance */}
              <div className="card-surface mt-4 hidden overflow-hidden md:block">
                <table className="w-full table-fixed text-left text-sm">
                  <colgroup>
                    <col className="w-[8.5rem]" />
                    <col />
                    <col className="w-[8.5rem]" />
                    <col className="w-[8.5rem]" />
                    <col className="w-[9.5rem]" />
                    <col className="w-[5rem]" />
                  </colgroup>
                  <thead className="border-b border-base-300 bg-base-200/60 text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="py-3 pl-5 pr-3 font-medium">Date</th>
                      <th scope="col" className="px-3 py-3 font-medium">Details</th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">In</th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">Out</th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">Balance</th>
                      <th scope="col" className="py-3 pl-3 pr-5">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-base-300">
                    {period !== "all" && (
                      <tr className="bg-base-200/30 text-muted">
                        <td className="py-2.5 pl-5 pr-3 tnum">{lo ? fmtDate(lo) : "—"}</td>
                        <td className="px-3 py-2.5 italic" colSpan={3}>
                          Brought forward
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium tnum">{signed(view.broughtForward)}</td>
                        <td />
                      </tr>
                    )}
                    {view.rows.map((r) => (
                      <tr key={r.id} className="transition-colors hover:bg-base-200/50">
                        <td className="whitespace-nowrap py-3 pl-5 pr-3 tnum">{day(r.date)}</td>
                        <td className="min-w-0 px-3 py-3">
                          <span className="block truncate">{title(r)}</span>
                          {r.detail && <span className="block truncate text-xs text-muted">{r.detail}</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tnum">{r.in ? rs(r.in) : ""}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tnum">{r.out ? `− ${rs(r.out)}` : ""}</td>
                        <td className={cn("whitespace-nowrap px-3 py-3 text-right tnum", r.balance < 0 && "text-error")}>{signed(r.balance)}</td>
                        <td className="py-3 pl-3 pr-5 text-right">{action(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Phones */}
              <ul className="card-surface mt-5 divide-y divide-base-300 overflow-hidden md:hidden">
                {view.rows.map((r) => (
                  <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-4 py-4">
                    <p className="line-clamp-2 text-sm leading-snug">{title(r)}</p>
                    <p className={"text-right text-sm font-semibold tnum"}>{r.in ? `+ ${rs(r.in)}` : `− ${rs(r.out)}`}</p>
                    <p className="min-w-0 truncate text-xs text-muted">{[day(r.date), r.detail].filter(Boolean).join(" · ")}</p>
                    <p className={cn("text-right text-xs text-muted tnum", r.balance < 0 && "text-error")}>Bal. {signed(r.balance)}</p>
                    {action(r) && <div className="col-span-2 mt-1.5 flex justify-end">{action(r)}</div>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {account && <TransactionDialog key={`t${record.n}-${account.id}`} open={record.open} account={account} balances={balances} onClose={() => setRecord((r) => ({ ...r, open: false }))} />}
      <AccountDialog key={`a${edit.n}`} open={edit.open} account={edit.account} onClose={() => setEdit((e) => ({ ...e, open: false }))} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete this transaction?"
        description={deleting ? `${deleting.title} · ${rs(deleting.in || deleting.out)} on ${day(deleting.date)}. It's removed from both accounts, with any inter-bank fee.` : undefined}
        confirmLabel="Delete"
        onConfirm={async () => {
          const r = deleting!;
          if (await attempt(() => removeTransfer(r.transferId!), "Couldn't delete the transaction")) toast("Transaction deleted", `${r.title} · ${rs(r.in || r.out)}`, "info");
        }}
      />
    </>
  );
}
