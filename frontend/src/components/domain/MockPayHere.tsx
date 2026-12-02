"use client";
import { useState } from "react";
import { CreditCard, Loader2, Lock, QrCode, Smartphone } from "lucide-react";
import type { PaymentMethod } from "@/lib/types";
import { cn, rs } from "@/lib/format";

export const PAY_METHODS: {
  id: PaymentMethod;
  label: string;
  sub: string;
  icon: typeof CreditCard;
}[] = [
  {
    id: "card",
    label: "Card",
    sub: "Visa, Mastercard, Amex",
    icon: CreditCard,
  },
  {
    id: "lankaqr",
    label: "LankaQR",
    sub: "Scan with any banking app",
    icon: QrCode,
  },
  { id: "ezcash", label: "eZ Cash", sub: "Mobile wallet", icon: Smartphone },
];

/**
 * Demo checkout in the shape of a PayHere hosted page. Clearly labelled as a
 * demo; collects no real card data. Pass `method`/`onMethodChange` and leave out `onPaid` when the
 * page has its own Pay button (the enrolment step bar keeps it on screen).
 */
export function MockPayHere({
  amount,
  merchant,
  onPaid,
  method: controlled,
  onMethodChange,
}: {
  amount: number;
  merchant: string;
  onPaid?: (m: PaymentMethod) => void | Promise<void>;
  method?: PaymentMethod;
  onMethodChange?: (m: PaymentMethod) => void;
}) {
  const [own, setOwn] = useState<PaymentMethod>("card");
  const method = controlled ?? own;
  const setMethod = onMethodChange ?? setOwn;
  const [busy, setBusy] = useState(false);
  return (
    <div className="overflow-hidden rounded-2xl border border-base-300">
      <div className="flex items-center justify-between bg-[#161a2b] px-4 py-3 text-white">
        <div>
          <p className="text-xs text-white/60">Paying {merchant}</p>
          <p className="font-heading text-xl font-extrabold tnum">{rs(amount)}</p>
        </div>
        <span className="rounded-[4px] bg-primary px-2 py-0.5 text-[0.65rem] font-extrabold uppercase tracking-wider text-[#161a2b]">Demo payment</span>
      </div>
      <div className="space-y-2 p-4">
        <p className="text-sm font-medium">Choose how to pay</p>
        {PAY_METHODS.map((m) => (
          <label
            key={m.id}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors",
              method === m.id ? "border-[#161a2b] bg-base-200 dark:border-primary" : "border-base-300 hover:border-field",
            )}
          >
            <input type="radio" name="pay-method" className="radio radio-sm" checked={method === m.id} onChange={() => setMethod(m.id)} />
            <m.icon className="size-5 text-muted" aria-hidden />
            <span className="flex-1">
              <span className="block text-sm font-semibold">{m.label}</span>
              <span className="block text-xs text-muted">{m.sub}</span>
            </span>
          </label>
        ))}
        {method === "card" && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <input className="input field-border col-span-2 h-11" placeholder="4242 4242 4242 4242 (demo)" inputMode="numeric" aria-label="Card number (demo)" readOnly value="4242 4242 4242 4242" />
            <input className="input field-border h-11" aria-label="Expiry (demo)" readOnly value="12 / 29" />
            <input className="input field-border h-11" aria-label="CVC (demo)" readOnly value="•••" />
          </div>
        )}
        {method === "lankaqr" && (
          <div className="flex items-center gap-4 rounded-xl bg-base-200 p-3">
            <FakeQr />
            <p className="text-sm text-muted">Scan with your bank app, then tap Pay to simulate a successful scan.</p>
          </div>
        )}
        {onPaid && (
          <button
            className="btn btn-primary mt-2 h-12 w-full rounded-xl text-base"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              // Stays busy until the caller has recorded the payment (so it can't be paid twice).
              setTimeout(() => void Promise.resolve(onPaid(method)).finally(() => setBusy(false)), 1100);
            }}
          >
            {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Lock className="size-4" aria-hidden />}
            {busy ? "Processing…" : `Pay ${rs(amount)}`}
          </button>
        )}
        <p className="text-center text-xs text-muted">No real payment is taken in this demo.</p>
      </div>
    </div>
  );
}

function FakeQr() {
  const cells = Array.from({ length: 121 }, (_, i) => ((i * 7 + (i % 11) * 3) % 5 < 2 ? 1 : 0));
  return (
    <svg viewBox="0 0 11 11" className="size-24 shrink-0 rounded-lg bg-white p-1.5" aria-hidden shapeRendering="crispEdges">
      {cells.map((c, i) => (c ? <rect key={i} x={i % 11} y={Math.floor(i / 11)} width="1" height="1" fill="#161a2b" /> : null))}
      {[
        [0, 0],
        [8, 0],
        [0, 8],
      ].map(([x, y]) => (
        <g key={`${x}${y}`}>
          <rect x={x} y={y} width="3" height="3" fill="#161a2b" />
          <rect x={x + 0.6} y={y + 0.6} width="1.8" height="1.8" fill="#fff" />
          <rect x={x + 1} y={y + 1} width="1" height="1" fill="#161a2b" />
        </g>
      ))}
    </svg>
  );
}
