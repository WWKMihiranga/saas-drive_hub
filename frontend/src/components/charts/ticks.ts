/** Chart axis helpers. Pure, unit tested in lib/reports.test.ts. */

/** 1, 2, 2.5, 5 x 10^n steps: clean axis numbers. */
function niceStep(raw: number) {
  const exp = 10 ** Math.floor(Math.log10(raw));
  const f = raw / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
}

export function ticksFor(min: number, max: number, count = 4): number[] {
  if (max <= min) max = min + 1;
  const step = niceStep((max - min) / count);
  const lo = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = lo; v < max + step * 0.999; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

/** Axis numbers: in full under 10,000, compact above (10K, 1.2M); one style per axis. */
export function compact(n: number, big: boolean) {
  const a = Math.abs(n);
  const s = n < 0 ? "−" : "";
  if (!big) return s + a.toLocaleString("en-GB");
  if (a >= 1_000_000) return `${s}${+(a / 1_000_000).toFixed(1)}M`;
  return `${s}${+(a / 1000).toFixed(a >= 100_000 ? 0 : 1)}K`;
}
