"use client";
import { remindOverdue } from "@/lib/data/owner";
import { attempt } from "@/lib/data/attempt";
import { USE_API } from "@/lib/data/config";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowDown, ArrowDownUp, ArrowUp, Banknote, BellRing, CalendarRange, CircleDollarSign, Clock, CreditCard, FileDown, FileSpreadsheet, FileText, Landmark,
  QrCode, Search, Smartphone, TriangleAlert, Wallet,
} from "lucide-react";
import { useSchoolView } from "@/lib/hooks";
import { KpiTile, PageHeader, StatusBadge } from "@/components/domain/portal";
import { PersonAvatar } from "@/components/ui/Brand";
import { Menu, MenuAction } from "@/components/ui/Popover";
import { Select } from "@/components/ui/Select";
import { toast } from "@/components/ui/Toast";
import { METHOD_LABEL, cn, fmtDate, rs } from "@/lib/format";
import { isoDay } from "@/lib/dates";
import { PERIOD_LABEL, filterPayments, paymentTotals, paymentsTable, periodRange, sortPayments, type PaySort, type PayStatus, type Period, type SortKey } from "@/lib/payments";
import type { Payment, PaymentMethod } from "@/lib/types";

const METHOD_ICON: Record<PaymentMethod, typeof Banknote> = { cash: Banknote, bank: Landmark, card: CreditCard, lankaqr: QrCode, ezcash: Smartphone };
const STATUS_LABEL: Record<Payment["status"], string> = { paid: "Paid", due: "Due", overdue: "Overdue", refunded: "Refunded" };

/** Phones: the column headers become one "Sort by" dropdown. */
const SORTS: [string, PaySort, string][] = [
  ["date-desc", { key: "date", dir: "desc" }, "Newest first"],
  ["date-asc", { key: "date", dir: "asc" }, "Oldest first"],
  ["amount-desc", { key: "amount", dir: "desc" }, "Amount: high to low"],
  ["amount-asc", { key: "amount", dir: "asc" }, "Amount: low to high"],
  ["student-asc", { key: "student", dir: "asc" }, "Student: A to Z"],
  ["student-desc", { key: "student", dir: "desc" }, "Student: Z to A"],
  ["status-asc", { key: "status", dir: "asc" }, "Overdue first"],
  ["method-asc", { key: "method", dir: "asc" }, "Method: A to Z"],
];

/** Neutral chip with the method's icon; unpaid rows have no method yet. */
function MethodChip({ p }: { p: Payment }) {
  if (p.status !== "paid" && p.status !== "refunded") return <span className="text-muted">—</span>;
  const Icon = METHOD_ICON[p.method];
  return (
    <span className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full bg-base-200 px-2.5 text-xs font-medium text-base-content">
      <Icon className="size-3.5" aria-hidden />
      {METHOD_LABEL[p.method]}
    </span>
  );
}

/** Column header that sorts the table: first click picks the column, the next flips the order. */
function SortHeader({ k, sort, onSort, children, right }: { k: SortKey; sort: PaySort; onSort: (k: SortKey) => void; children: React.ReactNode; right?: boolean }) {
  const on = sort.key === k;
  const Icon = !on ? ArrowDownUp : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("px-3 py-2.5 font-medium first:pl-5 last:pr-5", right && "text-right")}>
      <button type="button" onClick={() => onSort(k)} className={cn("inline-flex h-6 items-center gap-1.5 rounded-md text-xs uppercase tracking-wide transition-colors hover:text-base-content", on ? "font-semibold text-base-content" : "text-muted", right && "flex-row-reverse")}>
        {children}
        <Icon className={cn("size-3.5", !on && "opacity-60")} aria-hidden />
      </button>
    </th>
  );
}

export default function SchoolPayments() {
  const { data, payments, school } = useSchoolView();
  const [status, setStatus] = useState<PayStatus>("all");
  const [period, setPeriod] = useState<Period>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PaySort>({ key: "date", dir: "desc" });
  const [busy, setBusy] = useState(false);

  const name = (id: string) => data.students.find((s) => s.id === id)?.name ?? "—";
  const methodLabel = (p: Payment) => (p.status === "paid" || p.status === "refunded" ? METHOD_LABEL[p.method] : "");
  const base = { period, from, to, method, query };
  const inScope = useMemo(() => filterPayments(payments, { ...base, status: "all" }, name), [payments, period, from, to, method, query]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(
    () => sortPayments(status === "all" ? inScope : inScope.filter((p) => p.status === status), sort, name, methodLabel),
    [inScope, status, sort], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const totals = paymentTotals(rows);
  const all = paymentTotals(payments);
  const overdue = payments.filter((p) => p.status === "overdue");
  const count = (s: PayStatus) => (s === "all" ? inScope.length : inScope.filter((p) => p.status === s).length);

  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "date" || key === "amount" ? "desc" : "asc" }));
  const sortId = SORTS.find(([, s]) => s.key === sort.key && s.dir === sort.dir)?.[0] ?? "date-desc";

  /** "This month · Paid · Cash", for the file and its name. */
  const scope = () => {
    const [lo, hi] = periodRange(period, new Date(), from, to);
    const when = period === "custom" ? `${lo ? fmtDate(lo) : "Start"} to ${hi ? fmtDate(hi) : "today"}` : PERIOD_LABEL[period];
    return [when, status === "all" ? "All statuses" : STATUS_LABEL[status], method ? METHOD_LABEL[method] : "", query ? `“${query}”` : ""].filter(Boolean).join(" · ");
  };

  const exportAs = async (kind: "csv" | "xlsx" | "pdf") => {
    if (!rows.length) return toast("Nothing to export", "No payments match these filters.", "info");
    setBusy(true);
    try {
      const { toCsv, toXlsx, toPdf, download } = await import("@/lib/export");
      const table = paymentsTable(rows, { school: school.name, scope: scope(), nameOf: name, methodLabel, statusLabel: (p) => STATUS_LABEL[p.status], generated: new Date() });
      const blob = kind === "csv" ? toCsv(table) : kind === "xlsx" ? toXlsx(table) : toPdf(table, rs);
      download(blob, `${school.slug}-payments-${isoDay(new Date())}.${kind}`);
      toast("Export ready", `${rows.length} payments · ${kind === "xlsx" ? "Excel" : kind.toUpperCase()}`);
    } catch {
      toast("Couldn't export", "Downloads may be blocked in this browser.", "warning");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="PayHere · cash · bank"
        title="Payments"
        actions={
          <>
            <Menu
              label="Export payments"
              buttonClassName="btn h-11 rounded-xl border-base-300 bg-base-100"
              button={
                <>
                  {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <FileDown className="size-4" aria-hidden />} Export
                </>
              }
            >
              {(done) => (
                <>
                  <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted">{rows.length} payments, as filtered</p>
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
            {overdue.length > 0 && (
              <button
                className="btn btn-primary h-11 rounded-xl"
                onClick={async () => {
                  let sent = overdue.length;
                  if (USE_API && !(await attempt(async () => (sent = (await remindOverdue()).sent), "Couldn't send reminders"))) return;
                  toast("Reminders sent", `${sent} students reminded by SMS in their own language.`, "info");
                }}
              >
                <BellRing className="size-4" aria-hidden /> Remind {overdue.length} overdue
              </button>
            )}
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <div className="col-span-2 sm:col-span-1 [&>*]:h-full">
          <KpiTile label="Collected (all time)" value={rs(all.paid)} icon={CircleDollarSign} tone="success" />
        </div>
        <KpiTile label="Due, not yet late" value={rs(all.due)} icon={Clock} />
        <KpiTile label="Overdue" value={rs(all.overdue)} icon={TriangleAlert} tone="warning" hint={`${overdue.length} instalments`} />
      </div>

      {/* Filters: status chips, then period, method, search (and sort on phones) */}
      <div className="card-surface mt-5 p-4 sm:p-5">
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Status">
          {(["all", "paid", "due", "overdue"] as PayStatus[]).map((x) => (
            <button
              key={x}
              onClick={() => setStatus(x)}
              aria-pressed={status === x}
              className={cn("flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm capitalize", status === x ? "border-transparent bg-[#161a2b] font-semibold text-white dark:bg-primary dark:text-[#0e111b]" : "border-base-300 bg-base-100")}
            >
              {x}
              <span className={cn("rounded-full px-1.5 text-xs tnum", status === x ? "bg-white/15 dark:bg-[#0e111b]/15" : "bg-base-200")}>{count(x)}</span>
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
          <label className="relative block">
            <span className="sr-only">Search student, item or reference</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Student, item or receipt" className="input field-border h-10 rounded-full ps-10 text-sm" />
          </label>
          <Select<Period>
            size="sm"
            className="h-10"
            label="Period"
            icon={<CalendarRange className="size-4" />}
            value={period}
            onChange={setPeriod}
            options={(Object.keys(PERIOD_LABEL) as Period[]).map((p) => ({ value: p, label: PERIOD_LABEL[p] }))}
          />
          <Select<PaymentMethod | "">
            size="sm"
            className="h-10"
            label="Method"
            icon={<Wallet className="size-4" />}
            value={method}
            onChange={setMethod}
            options={[{ value: "", label: "All methods" }, ...(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => {
              const I = METHOD_ICON[m];
              return { value: m, label: METHOD_LABEL[m], icon: <I className="size-4" /> };
            })]}
          />
          <Select
            size="sm"
            className="h-10 md:hidden"
            label="Sort by"
            icon={<ArrowDownUp className="size-4" />}
            value={sortId}
            onChange={(v) => setSort(SORTS.find(([id]) => id === v)![1])}
            options={SORTS.map(([id, , l]) => ({ value: id, label: l }))}
          />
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
      </div>

      {/* Totals of what's shown */}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-sm" aria-live="polite">
        <span className="font-semibold">{totals.count} payments</span>
        <span className="text-muted">
          Paid <span className="font-semibold text-base-content tnum">{rs(totals.paid)}</span>
        </span>
        <span className="text-muted">
          Due <span className="font-semibold text-base-content tnum">{rs(totals.due)}</span>
        </span>
        <span className="text-muted">
          Overdue <span className="font-semibold text-base-content tnum">{rs(totals.overdue)}</span>
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="card-surface mt-3 flex flex-col items-center gap-2 px-6 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-base-200">
            <Wallet className="size-5 text-muted" aria-hidden />
          </span>
          <p className="font-semibold">No payments match</p>
          <p className="max-w-sm text-sm text-muted">Try another period or method, or clear the search.</p>
        </div>
      ) : (
        <>
          {/* Tablets and desktop: a sortable table */}
          <div className="card-surface mt-3 hidden overflow-hidden md:block">
            <table className="w-full table-fixed text-left text-sm">
              <colgroup>
                <col className="w-[24%]" />
                <col className="w-[16%]" />
                <col className="w-[12%]" />
                <col className="w-[15%]" />
                <col className="w-[13%]" />
                <col className="w-[11%]" />
                <col className="w-[9rem]" />
              </colgroup>
              <thead className="border-b border-base-300 bg-base-200/60">
                <tr>
                  <SortHeader k="student" sort={sort} onSort={toggleSort}>Student</SortHeader>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    <span className="inline-flex h-6 items-center text-xs uppercase tracking-wide text-muted">Item</span>
                  </th>
                  <SortHeader k="date" sort={sort} onSort={toggleSort}>Date</SortHeader>
                  <SortHeader k="method" sort={sort} onSort={toggleSort}>Method</SortHeader>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    <span className="inline-flex h-6 items-center text-xs uppercase tracking-wide text-muted">Reference</span>
                  </th>
                  <SortHeader k="amount" sort={sort} onSort={toggleSort} right>Amount</SortHeader>
                  <SortHeader k="status" sort={sort} onSort={toggleSort}>Status</SortHeader>
                </tr>
              </thead>
              <tbody className="divide-y divide-base-300">
                {rows.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-base-200/50">
                    <td className="py-3 pl-5 pr-3">
                      <Link href={`/school/student/?id=${p.enrolmentId}`} className="flex min-w-0 items-center gap-3 hover:underline">
                        <PersonAvatar name={name(p.studentId)} size="sm" />
                        <span className="truncate font-semibold">{name(p.studentId)}</span>
                      </Link>
                    </td>
                    <td className="truncate px-3 py-3">{p.label}</td>
                    <td className="whitespace-nowrap px-3 py-3 tnum">
                      {fmtDate(p.date)}
                      {p.status !== "paid" && p.status !== "refunded" && <span className="block text-xs text-muted">due date</span>}
                    </td>
                    <td className="px-3 py-3">
                      <MethodChip p={p} />
                    </td>
                    <td className="truncate px-3 py-3 text-muted">{p.status === "paid" || p.status === "refunded" ? <span className="font-mono text-xs">{p.ref}</span> : "—"}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tnum">{rs(p.amount)}</td>
                    <td className="py-3 pl-3 pr-5">
                      <StatusBadge status={p.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phones: cards with the method chip */}
          <ul className="card-surface mt-3 divide-y divide-base-300 overflow-hidden md:hidden">
            {rows.map((p) => (
              <li key={p.id}>
                <Link href={`/school/student/?id=${p.enrolmentId}`} className="flex gap-3 px-4 py-3.5 active:bg-base-200/60">
                  <PersonAvatar name={name(p.studentId)} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className="truncate text-sm font-semibold">{name(p.studentId)}</p>
                      <p className="shrink-0 text-sm font-semibold tnum">{rs(p.amount)}</p>
                    </div>
                    <p className="truncate text-xs text-muted">
                      {p.label} · {p.status === "paid" || p.status === "refunded" ? fmtDate(p.date) : `due ${fmtDate(p.date)}`}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <MethodChip p={p} />
                      <StatusBadge status={p.status} />
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
