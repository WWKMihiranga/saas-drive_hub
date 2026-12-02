"use client";
import { useEffect, useState } from "react";
import { Card, PageHeader } from "@/components/domain/portal";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/format";
import { USE_API } from "@/lib/data/config";
import { apiFetch } from "@/lib/data/api";
import { attempt } from "@/lib/data/attempt";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SLOTS = [
  ["Early", "6–9 am"],
  ["Morning", "9 am–12"],
  ["Afternoon", "1–4 pm"],
  ["Evening", "4–7 pm"],
] as const;

export default function AvailabilityPage() {
  const [grid, setGrid] = useState<boolean[][]>(() => DAYS.map((_, d) => SLOTS.map((_, s) => !(d === 5 && s === 3) && !(d === 2 && s === 2))));
  const [leave, setLeave] = useState("");
  // api mode: the instructor's saved hours (Mon–Sat × the four day parts above).
  useEffect(() => {
    if (!USE_API) return;
    apiFetch<{ open: boolean[][] }>("/instructor/me/availability")
      .then((r) => setGrid(r.open))
      .catch((e: Error) => toast("Couldn't load your hours", e.message, "warning"));
  }, []);
  const saveHours = async () => {
    if (USE_API && !(await attempt(() => apiFetch("/instructor/me/availability", { method: "PUT", body: JSON.stringify({ open: grid }) }), "Couldn't save your hours"))) return;
    toast("Availability saved", "Students see the change straight away.");
  };
  const requestLeave = async () => {
    if (USE_API && !(await attempt(() => apiFetch("/instructor/me/leave", { method: "POST", body: JSON.stringify({ date: leave }) }), "Couldn't request leave"))) return;
    toast("Leave requested", "The school will move any lessons booked that day.", "info");
    setLeave("");
  };
  const toggle = (d: number, s: number) => setGrid((g) => g.map((row, i) => (i === d ? row.map((v, j) => (j === s ? !v : v)) : row)));
  return (
    <>
      <PageHeader eyebrow="Students only see free slots inside these hours" title="Availability" />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] border-separate border-spacing-1.5">
            <thead>
              <tr>
                <th />
                {DAYS.map((d) => (
                  <th key={d} className="text-xs font-semibold uppercase tracking-wide text-muted">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SLOTS.map(([n, h], s) => (
                <tr key={n}>
                  <th className="pr-2 text-left text-sm font-medium">
                    {n}
                    <span className="block text-xs font-normal text-muted">{h}</span>
                  </th>
                  {DAYS.map((d, di) => (
                    <td key={d}>
                      <button
                        onClick={() => toggle(di, s)}
                        aria-pressed={grid[di][s]}
                        aria-label={`${d} ${n} ${grid[di][s] ? "available" : "unavailable"}`}
                        className={cn("h-12 w-full rounded-xl text-xs font-semibold transition-colors", grid[di][s] ? "bg-primary text-[#161a2b]" : "border border-dashed border-base-300 text-muted")}
                      >
                        {grid[di][s] ? "Open" : "Off"}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="btn btn-primary mt-4 h-11 rounded-xl" onClick={saveHours}>
          Save weekly hours
        </button>
      </Card>
      <Card title="Leave" className="mt-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block flex-1">
            <span className="mb-1.5 block text-sm font-medium">Day off</span>
            <input type="date" className="input field-border h-12" value={leave} onChange={(e) => setLeave(e.target.value)} />
          </label>
          <button className="btn h-12 rounded-xl border-base-300 bg-base-100" disabled={!leave} onClick={requestLeave}>
            Request leave
          </button>
        </div>
      </Card>
    </>
  );
}
