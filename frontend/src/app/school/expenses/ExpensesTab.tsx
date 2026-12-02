"use client";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp, CalendarRange, Car, FileDown, FileSpreadsheet, FileText, Lock, Pencil, ReceiptText, Search, Trash2 } from "lucide-react";
import { CATEGORY_ICON, CategoryChip, CategoryIconTile, ExpenseMethodChip } from "@/components/domain/ExpenseBits";
import { ExpenseDialog } from "@/components/domain/ExpenseDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Menu, MenuAction } from "@/components/ui/Popover";
import { Select } from "@/components/ui/Select";
import { toast } from "@/components/ui/Toast";
import { attempt } from "@/lib/data/attempt";
import { CATEGORIES, CATEGORY_LABEL, describe, expenseTotals, expensesTable, filterExpenses, sortExpenses, type ExpenseSort, type ExpenseSortKey } from "@/lib/expenses";
import { PERIOD_LABEL, periodRange, type Period } from "@/lib/payments";
import { useSchoolView } from "@/lib/hooks";
import { useDemo } from "@/lib/store";
import { isoDay } from "@/lib/dates";
import { cn, fmtDate, rs } from "@/lib/format";
import type { Expense, ExpenseCategory } from "@/lib/types";

const PERIODS: Period[] = ["thisMonth", "lastMonth", "next30", "all", "custom"];
const PERIOD_TEXT: Record<Period, string> = { ...PERIOD_LABEL, next30: "Last 30 days" };

const SORTS: [string, ExpenseSort, string][] = [
  ["date-desc", { key: "date", dir: "desc" }, "Newest first"],
  ["date-asc", { key: "date", dir: "asc" }, "Oldest first"],
  ["amount-desc", { key: "amount", dir: "desc" }, "Amount: high to low"],
  ["amount-asc", { key: "amount", dir: "asc" }, "Amount: low to high"],
  ["category-asc", { key: "category", dir: "asc" }, "Category: A to Z"],
  ["method-asc", { key: "method", dir: "asc" }, "Method: A to Z"],
];

function SortHeader({ k, sort, onSort, children, right }: { k: ExpenseSortKey; sort: ExpenseSort; onSort: (k: ExpenseSortKey) => void; children: React.ReactNode; right?: boolean }) {
  const on = sort.key === k;
  const Icon = !on ? ArrowDownUp : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("px-3 py-2.5 font-medium first:pl-5", right && "text-right")}>
      <button type="button" onClick={() => onSort(k)} className={cn("inline-flex h-6 items-center gap-1.5 rounded-md text-xs uppercase tracking-wide transition-colors hover:text-base-content", on ? "font-semibold text-base-content" : "text-muted", right && "flex-row-reverse")}>
        {children}
        <Icon className={cn("size-3.5", !on && "opacity-60")} aria-hidden />
      </button>
    </th>
  );
}

const Plain = ({ children }: { children: React.ReactNode }) => (
  <th scope="col" className="px-3 py-2.5 font-medium">
    <span className="inline-flex h-6 items-center text-xs uppercase tracking-wide text-muted">{children}</span>
  </th>
);

export function ExpensesTab() {
  const { school, vehicles } = useSchoolView();
  const stored = useDemo((s) => s.data.expenses);
  const all = useMemo(() => stored ?? [], [stored]);
  const remove = useDemo((s) => s.deleteExpense);
  const [period, setPeriod] = useState<Period>("thisMonth");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [category, setCategory] = useState<ExpenseCategory | "">("");
  const [vehicleId, setVehicleId] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ExpenseSort>({ key: "date", dir: "desc" });
  const [editing, setEditing] = useState<{ open: boolean; expense?: Expense; n: number }>({ open: false, n: 0 });
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const [busy, setBusy] = useState(false);

  const inPeriod = useMemo(() => filterExpenses(all, { period, from, to, category: "", vehicleId, query }, vehicles), [all, period, from, to, vehicleId, query, vehicles]);
  const rows = useMemo(() => sortExpenses(category ? inPeriod.filter((e) => e.category === category) : inPeriod, sort), [inPeriod, category, sort]);
  const totals = expenseTotals(rows);
  const breakdown = expenseTotals(inPeriod);
  const count = (c: ExpenseCategory | "") => (c ? inPeriod.filter((e) => e.category === c).length : inPeriod.length);
  const reg = (id?: string) => vehicles.find((v) => v.id === id)?.reg;

  const toggleSort = (key: ExpenseSortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "date" || key === "amount" ? "desc" : "asc" }));
  const sortId = SORTS.find(([, s]) => s.key === sort.key && s.dir === sort.dir)?.[0] ?? "date-desc";
  const edit = (e: Expense) => setEditing((d) => ({ open: true, expense: e, n: d.n + 1 }));

  const scope = () => {
    const [lo, hi] = periodRange(period === "next30" ? "all" : period, new Date(), from, to);
    const when = period === "custom" ? `${lo ? fmtDate(lo) : "Start"} to ${hi ? fmtDate(hi) : "today"}` : PERIOD_TEXT[period];
    return [when, category ? CATEGORY_LABEL[category] : "All categories", vehicleId ? reg(vehicleId) : "", query ? `“${query}”` : ""].filter(Boolean).join(" · ");
  };

  const exportAs = async (kind: "csv" | "xlsx" | "pdf") => {
    if (!rows.length) return toast("Nothing to export", "No expenses match these filters.", "info");
    setBusy(true);
    try {
      const { toCsv, toXlsx, toPdf, download } = await import("@/lib/export");
      const table = expensesTable(rows, { school: school.name, scope: scope(), vehicles, generated: new Date() });
      const blob = kind === "csv" ? toCsv(table) : kind === "xlsx" ? toXlsx(table) : toPdf(table, rs);
      download(blob, `${school.slug}-expenses-${isoDay(new Date())}.${kind}`);
      toast("Export ready", `${rows.length} expenses · ${kind === "xlsx" ? "Excel" : kind.toUpperCase()}`);
    } catch {
      toast("Couldn't export", "Downloads may be blocked in this browser.", "warning");
    } finally {
      setBusy(false);
    }
  };

  const actions = (e: Expense) =>
    e.salaryRunId || e.transferId || e.parentExpenseId ? (
      <span className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full border border-base-300 px-2.5 text-xs text-muted" title={e.salaryRunId ? "Part of a salary run" : "Goes with its transaction"}>
        <Lock className="size-3" aria-hidden /> {e.salaryRunId ? "Salary run" : "Bank fee"}
      </span>
    ) : (
      <span className="flex justify-end gap-1.5">
        <button className="btn btn-sm btn-square h-8 w-8 rounded-lg border-base-300 bg-base-100" onClick={() => edit(e)} aria-label={`Edit ${CATEGORY_LABEL[e.category]} ${rs(e.amount)}`} title="Edit">
          <Pencil className="size-3.5" aria-hidden />
        </button>
        <button className="btn btn-sm btn-square h-8 w-8 rounded-lg border-base-300 bg-base-100" onClick={() => setDeleting(e)} aria-label={`Delete ${CATEGORY_LABEL[e.category]} ${rs(e.amount)}`} title="Delete">
          <Trash2 className="size-3.5" aria-hidden />
        </button>
      </span>
    );

  return (
    <>
      {/* Filters: categories, then period, vehicle, search, sort (phones) and export */}
      <div className="card-surface p-4 sm:p-5">
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Category">
          {(["", ...CATEGORIES] as (ExpenseCategory | "")[]).map((x) => {
            const on = category === x;
            const Icon = x ? CATEGORY_ICON[x] : ReceiptText;
            return (
              <button
                key={x || "all"}
                onClick={() => setCategory(x)}
                aria-pressed={on}
                className={cn("flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm", on ? "border-transparent bg-[#161a2b] font-semibold text-white dark:bg-primary dark:text-[#0e111b]" : "border-base-300 bg-base-100")}
              >
                <Icon className="size-4" aria-hidden />
                {x ? CATEGORY_LABEL[x] : "All"}
                <span className={cn("rounded-full px-1.5 text-xs tnum", on ? "bg-white/15 dark:bg-[#0e111b]/15" : "bg-base-200")}>{count(x)}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="relative block">
            <span className="sr-only">Search details, paid to or receipt</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Details, paid to or receipt" className="input field-border h-10 rounded-full ps-10 text-sm" />
          </label>
          <Select<Period> size="sm" className="h-10" label="Period" icon={<CalendarRange className="size-4" />} value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p, label: PERIOD_TEXT[p] }))} />
          <Select
            size="sm"
            className="h-10"
            label="Vehicle"
            icon={<Car className="size-4" />}
            value={vehicleId}
            onChange={setVehicleId}
            options={[{ value: "", label: "All vehicles" }, ...vehicles.filter((v) => v.status !== "retired").map((v) => ({ value: v.id, label: v.reg, hint: v.model }))]}
          />
          <div className="flex gap-2">
            <Select size="sm" className="h-10 min-w-0 flex-1 md:hidden" label="Sort by" icon={<ArrowDownUp className="size-4" />} value={sortId} onChange={(v) => setSort(SORTS.find(([id]) => id === v)![1])} options={SORTS.map(([id, , l]) => ({ value: id, label: l }))} />
            <Menu
              label="Export expenses"
              buttonClassName="btn h-10 shrink-0 rounded-full border-base-300 bg-base-100 px-4 text-sm md:w-full"
              button={
                <>
                  {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : <FileDown className="size-4" aria-hidden />} Export
                </>
              }
            >
              {(done) => (
                <>
                  <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted">{rows.length} expenses, as filtered</p>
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
      </div>

      {/* Where the money went in this period (all categories) */}
      {breakdown.categories.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Spent by category">
          {breakdown.categories.map((c) => (
            <li key={c.category}>
              <button
                type="button"
                onClick={() => setCategory(category === c.category ? "" : c.category)}
                aria-pressed={category === c.category}
                className={cn("card-surface flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-base-200/50", category === c.category && "ring-2 ring-[#161a2b] dark:ring-primary")}
              >
                <CategoryIconTile category={c.category} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs text-muted">{CATEGORY_LABEL[c.category]}</span>
                  <span className="block truncate text-sm font-semibold tnum">{rs(c.total)}</span>
                  <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-base-200" aria-hidden>
                    <span className="block h-full rounded-full bg-muted" style={{ width: `${Math.max(4, Math.round((c.total / breakdown.total) * 100))}%` }} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-sm" aria-live="polite">
        <span className="font-semibold">{totals.count} expenses</span>
        <span className="text-muted">
          Total <span className="font-semibold text-base-content tnum">{rs(totals.total)}</span>
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="card-surface mt-3 flex flex-col items-center gap-2 px-6 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-base-200">
            <ReceiptText className="size-5" aria-hidden />
          </span>
          <p className="font-semibold">{all.length ? "No expenses match" : "No expenses yet"}</p>
          <p className="max-w-sm text-sm text-muted">{all.length ? "Try another period, category or vehicle, or clear the search." : "Add rent, bills, fuel and repairs as you pay them, to see where the money goes."}</p>
        </div>
      ) : (
        <>
          {/* Tablets and desktop: a sortable table */}
          <div className="card-surface mt-3 hidden overflow-hidden md:block">
            <table className="w-full table-fixed text-left text-sm">
              <colgroup>
                <col className="w-[13%]" />
                <col className="w-[16%]" />
                <col />
                <col className="w-[15%]" />
                <col className="w-[14%]" />
                <col className="w-[8.5rem]" />
              </colgroup>
              <thead className="border-b border-base-300 bg-base-200/60">
                <tr>
                  <SortHeader k="date" sort={sort} onSort={toggleSort}>Date</SortHeader>
                  <SortHeader k="category" sort={sort} onSort={toggleSort}>Category</SortHeader>
                  <Plain>Details</Plain>
                  <SortHeader k="method" sort={sort} onSort={toggleSort}>Method</SortHeader>
                  <SortHeader k="amount" sort={sort} onSort={toggleSort} right>Amount</SortHeader>
                  <th scope="col" className="py-2.5 pl-3 pr-5">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-base-300">
                {rows.map((e) => {
                  const details = describe(e, vehicles);
                  return (
                    <tr key={e.id} className="transition-colors hover:bg-base-200/50">
                      <td className="whitespace-nowrap py-3 pl-5 pr-3 tnum">{fmtDate(`${e.date}T00:00:00`)}</td>
                      <td className="px-3 py-3">
                        <CategoryChip category={e.category} />
                      </td>
                      <td className="min-w-0 px-3 py-3">
                        <span className={cn("block truncate", details ? "font-medium" : "text-muted")}>{details || e.vendor || "—"}</span>
                        {details && (e.vendor || e.reference) && <span className="block truncate text-xs text-muted">{[e.vendor, e.reference && `#${e.reference}`].filter(Boolean).join(" · ")}</span>}
                      </td>
                      <td className="px-3 py-3">
                        <ExpenseMethodChip method={e.method} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tnum">{rs(e.amount)}</td>
                      <td className="py-3 pl-3 pr-5 text-right">{actions(e)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Phones: cards */}
          <ul className="card-surface mt-3 divide-y divide-base-300 overflow-hidden md:hidden">
            {rows.map((e) => {
              const details = describe(e, vehicles);
              return (
                <li key={e.id} className="flex gap-3 px-4 py-3.5">
                  <CategoryIconTile category={e.category} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className="truncate text-sm font-semibold">{CATEGORY_LABEL[e.category]}</p>
                      <p className="shrink-0 text-sm font-semibold tnum">{rs(e.amount)}</p>
                    </div>
                    <p className="truncate text-xs text-muted">{[fmtDate(`${e.date}T00:00:00`), details || e.vendor].filter(Boolean).join(" · ")}</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <ExpenseMethodChip method={e.method} />
                      {actions(e)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <ExpenseDialog key={editing.n} open={editing.open} expense={editing.expense} onClose={() => setEditing((d) => ({ ...d, open: false }))} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete this expense?"
        description={deleting ? `${CATEGORY_LABEL[deleting.category]} · ${rs(deleting.amount)} on ${fmtDate(`${deleting.date}T00:00:00`)}. Only for one entered by mistake.` : undefined}
        confirmLabel="Delete"
        onConfirm={async () => {
          const e = deleting!;
          if (await attempt(() => remove(e.id), "Couldn't delete the expense")) toast("Expense deleted", `${CATEGORY_LABEL[e.category]} · ${rs(e.amount)}`, "info");
        }}
      />
    </>
  );
}
