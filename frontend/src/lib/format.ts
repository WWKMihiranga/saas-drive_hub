import type { SkillKey, VehicleClass, EventType, PaymentMethod } from "./types";

const money = new Intl.NumberFormat("en-LK", { maximumFractionDigits: 0 });
/** Non-breaking space: "Rs" never wraps away from its amount. */
export const rs = (n: number) => `Rs\u00a0${money.format(Math.round(n))}`;

export const fmtDate = (d: Date | string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) =>
  new Date(d).toLocaleDateString("en-GB", opts);
export const fmtDay = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
export const fmtTime = (d: Date | string) =>
  new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase().replace(" ", " ");
export const fmtRange = (a: string, b: string) => `${fmtTime(a)} – ${fmtTime(b)}`;

export const CLASS_LABEL: Record<VehicleClass, string> = { B: "Car", A: "Motorcycle", B1: "Three-wheeler", C: "Heavy vehicle" };

export const SKILL_LABEL: Record<SkillKey, string> = {
  mirrors: "Seatbelt, seat and mirrors",
  movingOff: "Moving off and stopping",
  steering: "Steering control",
  reverseParking: "Reverse parking",
  lManoeuvre: "L-manoeuvre",
  roadRules: "Road signs and rules",
  speed: "Speed control",
  junctions: "Junctions and roundabouts",
};

export const EVENT_LABEL: Record<EventType, string> = {
  lesson: "Practical lesson",
  theory: "Theory class",
  written: "Written exam",
  trial: "Practical trial",
  medical: "Medical",
  simulator: "Simulator",
  deadline: "Deadline",
};

/** Event colours: tinted fill + 3px left border (plan 7.3). Never the only cue — icons and labels too. */
export const EVENT_COLOR: Record<EventType, { light: string; dark: string }> = {
  lesson: { light: "#2563EB", dark: "#60A5FA" },
  theory: { light: "#7C3AED", dark: "#A78BFA" },
  written: { light: "#D97706", dark: "#FBBF24" },
  trial: { light: "#E11D48", dark: "#FB7185" },
  medical: { light: "#0D9488", dark: "#2DD4BF" },
  simulator: { light: "#0891B2", dark: "#22D3EE" },
  deadline: { light: "#64748B", dark: "#94A3B8" },
};

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  card: "Card",
  lankaqr: "LankaQR",
  ezcash: "eZ Cash",
  cash: "Cash",
  bank: "Bank transfer",
};

/** "Nadia (DriveHub)" → "N", "Kevin De Silva" → "KD": words that start with a letter only. */
export const initials = (name: string) =>
  name
    .split(" ")
    .filter((w) => /^\p{L}/u.test(w))
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** "1 expense", "3 expenses": a count with its noun. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
