"use client";
/**
 * Small, dependency-free charts (SVG + CSS) for the dashboard and reports. Thin marks with 4px
 * rounded data ends, hairline grid, a hover/focus tooltip on every mark, a legend for two or more
 * series, and a hidden table for screen readers. Colours come from the --viz-* tokens (validated for
 * colour-blind separation in light and dark); text always uses the text colours.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { compact, ticksFor } from "./ticks";

export { compact, ticksFor };

export interface Series {
  key: string;
  label: string;
  /** A CSS colour, e.g. "var(--viz-in)". */
  color: string;
  values: number[];
}

/** The rendered width of an element (charts draw at real pixels, so text stays crisp). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Column path with a 4px rounded data end and a square base. */
function column(x: number, base: number, top: number, w: number) {
  const up = top < base;
  const h = Math.abs(base - top);
  const r = Math.min(4, w / 2, h);
  if (h < 0.5) return "";
  return up
    ? `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z`
    : `M${x},${base}V${top - r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top - r}V${base}Z`;
}

export function Legend({ items, className }: { items: { label: string; color: string; line?: boolean }[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted", className)}>
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-1.5">
          <span className={i.line ? "h-0.5 w-3.5 rounded-full" : "size-2.5 rounded-[3px]"} style={{ background: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

function Tooltip({ x, width, children }: { x: number; width: number; children: React.ReactNode }) {
  const w = 176;
  const left = Math.max(0, Math.min(width - w, x - w / 2));
  return (
    <div className="pointer-events-none absolute top-0 z-10 rounded-xl border border-base-300 bg-base-100 px-3 py-2 text-xs shadow-float" style={{ left, width: w }} role="status">
      {children}
    </div>
  );
}

const TipRow = ({ color, label, value }: { color?: string; label: string; value: string }) => (
  <div className="flex items-center justify-between gap-3 py-0.5">
    <span className="inline-flex min-w-0 items-center gap-1.5 text-muted">
      {color && <span className="size-2 shrink-0 rounded-[2px]" style={{ background: color }} aria-hidden />}
      <span className="truncate">{label}</span>
    </span>
    <span className="font-semibold tnum text-base-content">{value}</span>
  </div>
);

/**
 * Columns per category (one or two series side by side). `extra(i)` adds rows to the tooltip, e.g.
 * profit for the month. `line` draws one more series of the same unit as a line over the columns
 * (e.g. profit, on the same axis: never a second scale).
 */
export function ColumnChart({
  labels,
  series,
  line,
  format,
  height = 220,
  title,
  extra,
  note,
}: {
  labels: string[];
  series: Series[];
  line?: Series;
  format: (n: number) => string;
  height?: number;
  /** For the hidden table and the chart's accessible name. */
  title: string;
  extra?: (i: number) => { label: string; value: string }[];
  /** A short note for a column's tooltip, e.g. "so far" on this month. */
  note?: (i: number) => string | undefined;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const all = [...series, ...(line ? [line] : [])].flatMap((s) => s.values);
  const ticks = ticksFor(Math.min(0, ...all), Math.max(1, ...all));
  const big = Math.max(Math.abs(ticks[0]), ticks.at(-1)!) >= 10_000;
  const left = big ? 40 : 34;
  const top = 10;
  const bottom = 26;
  const plotW = Math.max(0, width - left - 4);
  const plotH = height - top - bottom;
  const lo = ticks[0];
  const hi = ticks.at(-1)!;
  const y = (v: number) => top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const n = labels.length;
  const band = n ? plotW / n : 0;
  const barW = Math.max(4, Math.min(24, (band * 0.62 - (series.length - 1) * 2) / series.length));
  const groupW = barW * series.length + (series.length - 1) * 2;
  const every = band < 34 ? Math.ceil(34 / Math.max(1, band)) : 1;

  return (
    <figure className="min-w-0">
      {series.length + (line ? 1 : 0) > 1 && <Legend className="mb-3" items={[...series, ...(line ? [{ ...line, line: true }] : [])]} />}
      <div ref={ref} className="relative" style={{ height }} onPointerLeave={() => setActive(null)}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-labelledby={`${id}-t`} className="block overflow-visible">
            <title id={`${id}-t`}>{title}</title>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={width} y1={y(t)} y2={y(t)} stroke="var(--color-base-300)" strokeWidth={1} shapeRendering="crispEdges" />
                <text x={left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[10px] tnum">
                  {compact(t, big)}
                </text>
              </g>
            ))}
            {labels.map((label, i) => {
              const cx = left + band * i + band / 2;
              return (
                <g key={label + i}>
                  {active === i && <rect x={cx - Math.min(band, groupW + 16) / 2} y={top} width={Math.min(band, groupW + 16)} height={plotH} rx={6} fill="var(--color-base-200)" />}
                  {series.map((s, k) => (
                    <path key={s.key} className="dh-grow" d={column(cx - groupW / 2 + k * (barW + 2), y(0), y(s.values[i] ?? 0), barW)} fill={s.color} />
                  ))}
                  {i % every === 0 && (
                    <text x={cx} y={height - 8} textAnchor="middle" className={cn("text-[10px]", active === i ? "fill-base-content font-semibold" : "fill-muted")}>
                      {label}
                    </text>
                  )}
                  {/* Hit target: the whole band (bigger than the marks), keyboard reachable. */}
                  <rect
                    x={left + band * i}
                    y={0}
                    width={band}
                    height={height}
                    fill="transparent"
                    tabIndex={0}
                    className="cursor-default outline-none focus-visible:fill-base-content/5"
                    aria-label={`${label}: ${[...series, ...(line ? [line] : [])].map((s) => `${s.label} ${format(s.values[i] ?? 0)}`).join(", ")}`}
                    onPointerEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                  />
                </g>
              );
            })}
            {line && n > 0 && (
              <g className="pointer-events-none">
                <path className="dh-draw" pathLength={1} d={line.values.map((v, i) => `${i ? "L" : "M"}${(left + band * i + band / 2).toFixed(1)},${y(v).toFixed(1)}`).join("")} fill="none" stroke={line.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {line.values.map((v, i) => (
                  <circle key={i} cx={left + band * i + band / 2} cy={y(v)} r={active === i ? 4.5 : 3.5} fill={line.color} stroke="var(--color-base-100)" strokeWidth={2} />
                ))}
              </g>
            )}
          </svg>
        )}
        {active != null && width > 0 && (
          <Tooltip x={left + band * active + band / 2} width={width}>
            <p className="mb-1 font-semibold text-base-content">
              {labels[active]}
              {note?.(active) && <span className="font-normal text-muted"> ({note(active)})</span>}
            </p>
            {series.map((s) => (
              <TipRow key={s.key} color={s.color} label={s.label} value={format(s.values[active] ?? 0)} />
            ))}
            {line && <TipRow color={line.color} label={line.label} value={format(line.values[active] ?? 0)} />}
            {extra?.(active).map((r) => (
              <div key={r.label} className="mt-1 border-t border-base-300 pt-1">
                <TipRow label={r.label} value={r.value} />
              </div>
            ))}
          </Tooltip>
        )}
      </div>
      <div className="sr-only">
        <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            {[...series, ...(line ? [line] : [])].map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((l, i) => (
            <tr key={l + i}>
              <th scope="row">{l}</th>
              {[...series, ...(line ? [line] : [])].map((s) => (
                <td key={s.key}>{format(s.values[i] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}

/** One series over time: a 2px line over a 10% wash, a crosshair tooltip, the latest value labelled. */
export function AreaChart({ points, color, format, height = 200, title }: { points: { label: string; value: number }[]; color: string; format: (n: number) => string; height?: number; title: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const vals = points.map((p) => p.value);
  const ticks = ticksFor(Math.min(0, ...vals), Math.max(1, ...vals));
  const big = ticks.at(-1)! >= 10_000;
  const left = big ? 40 : 34;
  const top = 12;
  const bottom = 26;
  const right = 8;
  const plotW = Math.max(0, width - left - right);
  const plotH = height - top - bottom;
  const lo = ticks[0];
  const hi = ticks.at(-1)!;
  const n = points.length;
  const x = (i: number) => left + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
  const y = (v: number) => top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const area = n ? `${line}L${x(n - 1)},${y(Math.max(lo, 0))}L${x(0)},${y(Math.max(lo, 0))}Z` : "";
  // Dates along the bottom: first, a few between, last.
  const marks = n > 1 ? [0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1] : [0];
  const pick = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const i = Math.round(((clientX - r.left - left) / Math.max(1, plotW)) * (n - 1));
    setActive(Math.max(0, Math.min(n - 1, i)));
  };
  const last = points.at(-1);

  return (
    <figure className="min-w-0">
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && n > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-labelledby={`${id}-t`}
            tabIndex={0}
            className="block overflow-visible outline-none focus-visible:ring-2 focus-visible:ring-base-content/30"
            onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
            onPointerLeave={() => setActive(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? n) - 1));
              if (e.key === "ArrowRight") setActive((a) => Math.min(n - 1, (a ?? -1) + 1));
            }}
            onBlur={() => setActive(null)}
          >
            <title id={`${id}-t`}>{title}</title>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="var(--color-base-300)" strokeWidth={1} shapeRendering="crispEdges" />
                <text x={left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[10px] tnum">
                  {compact(t, big)}
                </text>
              </g>
            ))}
            <path d={area} fill={color} opacity={0.1} />
            <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {marks.map((i) => (
              <text key={i} x={x(i)} y={height - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="fill-muted text-[10px]">
                {points[i].label}
              </text>
            ))}
            {active != null && (
              <>
                <line x1={x(active)} x2={x(active)} y1={top} y2={top + plotH} stroke="var(--color-base-content)" strokeOpacity={0.25} strokeWidth={1} />
                <circle cx={x(active)} cy={y(points[active].value)} r={4.5} fill={color} stroke="var(--color-base-100)" strokeWidth={2} />
              </>
            )}
            {active == null && last && <circle cx={x(n - 1)} cy={y(last.value)} r={4.5} fill={color} stroke="var(--color-base-100)" strokeWidth={2} />}
          </svg>
        )}
        {active != null && width > 0 && (
          <Tooltip x={x(active)} width={width}>
            <TipRow label={points[active].label} value={format(points[active].value)} />
          </Tooltip>
        )}
      </div>
      <div className="sr-only">
        <table>
        <caption>{title}</caption>
        <tbody>
          {points.map((p, i) => (
            <tr key={i}>
              <th scope="row">{p.label}</th>
              <td>{format(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}

/** Ranked rows: a name, its figure, and a bar (one hue), aligned. */
export function MeterList({ rows, color, format, empty = "Nothing yet." }: { rows: { key: string; label: string; value: number; icon?: React.ReactNode; hint?: string; href?: string }[]; color: string; format: (n: number) => string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-4">
      {rows.map((r) => {
        const body = (
          <>
            {r.icon}
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate">
                  {r.label}
                  {r.hint && <span className="text-muted"> {r.hint}</span>}
                </span>
                <span className="shrink-0 font-semibold tnum">{format(r.value)}</span>
              </span>
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-base-200" aria-hidden>
                <span className="dh-grow-x block h-full rounded-full" style={{ width: `${r.value > 0 ? Math.max(2, (r.value / max) * 100) : 0}%`, background: color }} />
              </span>
            </span>
          </>
        );
        return (
          <li key={r.key}>
            {r.href ? (
              <Link href={r.href} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-1 transition-colors hover:bg-base-200/60">
                {body}
              </Link>
            ) : (
              <div className="flex items-center gap-3">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** One whole in a few parts (status colours, each with its label and figure; never colour alone). */
export function SegmentedBar({ parts, format }: { parts: { key: string; label: string; value: number; tone: "success" | "warning" | "error"; hint?: string; icon: React.ReactNode }[]; format: (n: number) => string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const bg = { success: "bg-success", warning: "bg-warning", error: "bg-error" } as const;
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-base-200" role="img" aria-label={parts.map((p) => `${p.label}: ${format(p.value)}`).join(", ")}>
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => <span key={p.key} className={cn("dh-grow-x h-full", bg[p.tone])} style={{ width: `${(p.value / total) * 100}%` }} />)}
      </div>
      <ul className="mt-5 space-y-3.5">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-3 text-sm">
            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg", bg[p.tone], p.tone === "success" ? "text-success-content" : p.tone === "warning" ? "text-warning-content" : "text-error-content")}>{p.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{p.label}</span>
              {p.hint && <span className="block text-xs text-muted">{p.hint}</span>}
            </span>
            <span className="shrink-0 font-semibold tnum">{format(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Several series over the same x steps, on one axis (e.g. this month against last month, day by day).
 * A series may stop early (this month runs to today). Crosshair tooltip, a legend, the end of each
 * line marked, and a hidden table. `tip(i)` titles the tooltip.
 */
export function LineChart({ labels, series, format, height = 200, title, tip, marks: markAt }: { labels: string[]; series: Series[]; format: (n: number) => string; height?: number; title: string; tip?: (i: number) => string; marks?: number[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const vals = series.flatMap((s) => s.values);
  const ticks = ticksFor(Math.min(0, ...vals), Math.max(1, ...vals));
  const big = ticks.at(-1)! >= 10_000;
  const left = big ? 40 : 34;
  const top = 12;
  const bottom = 26;
  const right = 8;
  const plotW = Math.max(0, width - left - right);
  const plotH = height - top - bottom;
  const lo = ticks[0];
  const hi = ticks.at(-1)!;
  const n = labels.length;
  const x = (i: number) => left + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
  const y = (v: number) => top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const path = (v: number[]) => v.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join("");
  const marks = markAt ?? (n > 1 ? [0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1] : [0]);
  const pick = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const i = Math.round(((clientX - r.left - left) / Math.max(1, plotW)) * (n - 1));
    setActive(Math.max(0, Math.min(n - 1, i)));
  };

  return (
    <figure className="min-w-0">
      {series.length > 1 && <Legend className="mb-3" items={series.map((s) => ({ ...s, line: true }))} />}
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && n > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-labelledby={`${id}-t`}
            tabIndex={0}
            className="block overflow-visible outline-none focus-visible:ring-2 focus-visible:ring-base-content/30"
            onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
            onPointerLeave={() => setActive(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? n) - 1));
              if (e.key === "ArrowRight") setActive((a) => Math.min(n - 1, (a ?? -1) + 1));
            }}
            onBlur={() => setActive(null)}
          >
            <title id={`${id}-t`}>{title}</title>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="var(--color-base-300)" strokeWidth={1} shapeRendering="crispEdges" />
                <text x={left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[10px] tnum">
                  {compact(t, big)}
                </text>
              </g>
            ))}
            {marks.map((i) => (
              <text key={i} x={x(i)} y={height - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="fill-muted text-[10px]">
                {labels[i]}
              </text>
            ))}
            {active != null && <line x1={x(active)} x2={x(active)} y1={top} y2={top + plotH} stroke="var(--color-base-content)" strokeOpacity={0.25} strokeWidth={1} />}
            {/* Drawn last series first, so the first (the one that matters) sits on top. */}
            {[...series].reverse().map((s) => (
              <g key={s.key}>
                {s.values.length > 1 && <path className="dh-draw" pathLength={1} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
                {active != null && s.values[active] != null ? (
                  <circle cx={x(active)} cy={y(s.values[active])} r={4.5} fill={s.color} stroke="var(--color-base-100)" strokeWidth={2} />
                ) : (
                  active == null && s.values.length > 0 && <circle cx={x(s.values.length - 1)} cy={y(s.values.at(-1)!)} r={4.5} fill={s.color} stroke="var(--color-base-100)" strokeWidth={2} />
                )}
              </g>
            ))}
          </svg>
        )}
        {active != null && width > 0 && (
          <Tooltip x={x(active)} width={width}>
            <p className="mb-1 font-semibold text-base-content">{tip ? tip(active) : labels[active]}</p>
            {series.map((s) => (s.values[active] != null ? <TipRow key={s.key} color={s.color} label={s.label} value={format(s.values[active])} /> : null))}
          </Tooltip>
        )}
      </div>
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              {series.map((s) => (
                <th key={s.key} scope="col">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {labels.map((l, i) => (
              <tr key={l + i}>
                <th scope="row">{l}</th>
                {series.map((s) => (
                  <td key={s.key}>{s.values[i] != null ? format(s.values[i]) : "No data"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/** A tiny trend line for a stat tile. Decorative: the tile's text carries the figure. */
export function Sparkline({ values, color, className }: { values: number[]; color: string; className?: string }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(26 - ((v - lo) / span) * 24).toFixed(2)}`);
  const line = `M${pts.join("L")}`;
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className={cn("block h-7 w-full overflow-visible", className)} aria-hidden>
      <path d={`${line}L100,28L0,28Z`} fill={color} opacity={0.1} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
