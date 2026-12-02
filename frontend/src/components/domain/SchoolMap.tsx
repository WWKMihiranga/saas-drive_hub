"use client";
import { useMemo } from "react";
import { cn } from "@/lib/format";

/**
 * Illustrated map of south-west Sri Lanka (R2's map finder, without map tiles —
 * zero network requests, crisp on any screen). Pins are numbered and synced
 * with the result list; overlapping pins are nudged apart.
 */
const COAST: [number, number][] = [
  [9.83, 80.23], [9.62, 80.5], [9.27, 80.82], [8.97, 80.95], [8.58, 81.23], [8.25, 81.42], [7.72, 81.7], [7.41, 81.83],
  [6.84, 81.84], [6.52, 81.72], [6.37, 81.52], [6.21, 81.33], [6.12, 81.12], [6.02, 80.8], [5.92, 80.59], [5.97, 80.42],
  [6.03, 80.21], [6.14, 80.1], [6.42, 80.0], [6.58, 79.96], [6.93, 79.84], [7.21, 79.83], [7.58, 79.79], [8.03, 79.75],
  [8.25, 79.74], [8.55, 79.88], [8.98, 79.9], [9.2, 80.05], [9.45, 80.12], [9.66, 80.01], [9.81, 80.05],
];
const ROADS: [number, number][][] = [
  [[6.93, 79.86], [7.06, 80.0], [7.25, 80.36], [7.29, 80.63]], // A1 Colombo–Kandy
  [[6.93, 79.86], [6.58, 79.97], [6.42, 80.0], [6.03, 80.22]], // A2 Colombo–Galle
  [[6.93, 79.86], [7.21, 79.84], [7.58, 79.8]], // A3 Negombo
  [[7.06, 80.0], [7.49, 80.36]], // A10 Kurunegala
  [[6.87, 79.89], [6.84, 80.02], [6.75, 80.37], [6.68, 80.4]], // A4 Ratnapura
];
const LABELS: { name: string; lat: number; lon: number }[] = [
  { name: "Colombo", lat: 6.93, lon: 79.81 },
  { name: "Negombo", lat: 7.21, lon: 79.8 },
  { name: "Kandy", lat: 7.33, lon: 80.66 },
  { name: "Kurunegala", lat: 7.53, lon: 80.4 },
  { name: "Galle", lat: 6.03, lon: 80.25 },
  { name: "Ratnapura", lat: 6.66, lon: 80.42 },
];

export interface MapPin {
  id: string;
  n: number;
  lat: number;
  lon: number;
  label: string;
}

const REGION = { latMin: 5.92, latMax: 7.66, lonMin: 79.66, lonMax: 80.82 };
const W = 400;
const H = Math.round(((REGION.latMax - REGION.latMin) / (REGION.lonMax - REGION.lonMin)) * W * 1.0);

const proj = (lat: number, lon: number): [number, number] => [
  ((lon - REGION.lonMin) / (REGION.lonMax - REGION.lonMin)) * W,
  ((REGION.latMax - lat) / (REGION.latMax - REGION.latMin)) * H,
];

function smoothPath(pts: [number, number][], closed: boolean) {
  const p = pts.map(([la, lo]) => proj(la, lo));
  if (p.length < 2) return "";
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  const n = p.length;
  const get = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + (closed ? "Z" : "");
}

export function SchoolMap({ pins, selected, onSelect, className }: { pins: MapPin[]; selected?: string; onSelect?: (id: string) => void; className?: string }) {
  const coast = useMemo(() => smoothPath(COAST, true), []);
  const roads = useMemo(() => ROADS.map((r) => smoothPath(r, false)), []);
  const placed = useMemo(() => {
    const pts = pins.map((p) => ({ ...p, xy: proj(p.lat, p.lon) as [number, number] }));
    // relax overlapping pins
    for (let it = 0; it < 30; it++)
      for (let i = 0; i < pts.length; i++)
        for (let j = i + 1; j < pts.length; j++) {
          const dx = pts[j].xy[0] - pts[i].xy[0], dy = pts[j].xy[1] - pts[i].xy[1];
          const d = Math.hypot(dx, dy) || 0.01;
          const min = 30;
          if (d < min) {
            const push = (min - d) / 2;
            const ux = dx / d || 1, uy = dy / d;
            pts[i].xy = [pts[i].xy[0] - ux * push, pts[i].xy[1] - uy * push];
            pts[j].xy = [pts[j].xy[0] + ux * push, pts[j].xy[1] + uy * push];
          }
        }
    return pts;
  }, [pins]);

  return (
    <div className={cn("relative overflow-hidden rounded-[1.25rem] bg-[#e9eef5] dark:bg-[#11182a]", className)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="size-full" role="img" aria-label="Map of driving schools in south-west Sri Lanka">
        <defs>
          <pattern id="sea" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
            <line x1="0" y1="0" x2="0" y2="14" className="stroke-[#d6deea] dark:stroke-[#17203a]" strokeWidth="1" />
          </pattern>
          <filter id="pin-shadow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#161a2b" floodOpacity=".25" />
          </filter>
        </defs>
        <rect width={W} height={H} fill="url(#sea)" />
        <path d={coast} className="fill-[#fbfaf6] stroke-[#cdd5e1] dark:fill-[#1b2236] dark:stroke-[#2b3552]" strokeWidth="1.5" />
        {roads.map((d, i) => (
          <path key={i} d={d} fill="none" className="stroke-[#e2c98f] dark:stroke-[#5b4a22]" strokeWidth="2.5" strokeLinecap="round" />
        ))}
        {LABELS.map((l) => {
          const [x, y] = proj(l.lat, l.lon);
          return (
            <text key={l.name} x={x} y={y} className="fill-[#8a90a2] dark:fill-[#6d7590]" fontSize="10" fontWeight="600" letterSpacing="0.06em" style={{ textTransform: "uppercase" }}>
              {l.name}
            </text>
          );
        })}
        {placed.map((p) => {
          const active = p.id === selected;
          return (
            <g
              key={p.id}
              transform={`translate(${p.xy[0]} ${p.xy[1]})`}
              className="cursor-pointer outline-none"
              tabIndex={onSelect ? 0 : -1}
              role={onSelect ? "button" : undefined}
              aria-label={`${p.n}. ${p.label}`}
              onClick={() => onSelect?.(p.id)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect?.(p.id)}
            >
              <g style={{ transform: active ? "scale(1.18)" : "scale(1)", transition: "transform 200ms cubic-bezier(.22,1,.36,1)" }} filter="url(#pin-shadow)">
                <path d="M0 0 C-4 -7 -12 -11 -12 -20 A12 12 0 1 1 12 -20 C12 -11 4 -7 0 0Z" fill={active ? "#161a2b" : "#ffb800"} stroke={active ? "#ffb800" : "#161a2b"} strokeWidth="1.5" />
                <text y="-15.5" textAnchor="middle" fontSize="11" fontWeight="800" fill={active ? "#ffb800" : "#161a2b"} style={{ fontFamily: "var(--font-heading)" }}>
                  {p.n}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
