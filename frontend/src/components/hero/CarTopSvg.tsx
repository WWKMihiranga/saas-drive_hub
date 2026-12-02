/** Top-down car illustration (R1 style). Used in the splash and as the 3D fallback. */
export function CarTopSvg({ className, learnerPlate = true }: { className?: string; learnerPlate?: boolean }) {
  return (
    <svg viewBox="0 0 120 240" className={className} aria-hidden>
      <defs>
        <linearGradient id="ct-body" x1="0" x2="1">
          <stop offset="0" stopColor="#dfe2ea" />
          <stop offset="0.18" stopColor="#ffffff" />
          <stop offset="0.82" stopColor="#ffffff" />
          <stop offset="1" stopColor="#cfd3dd" />
        </linearGradient>
        <linearGradient id="ct-glass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a3046" />
          <stop offset="1" stopColor="#11141f" />
        </linearGradient>
        <filter id="ct-shadow" x="-30%" y="-10%" width="160%" height="120%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      <rect x="14" y="12" width="92" height="220" rx="40" fill="#161a2b" opacity=".22" filter="url(#ct-shadow)" />
      {/* mirrors */}
      <rect x="6" y="78" width="14" height="9" rx="4" fill="#d5d9e2" />
      <rect x="100" y="78" width="14" height="9" rx="4" fill="#d5d9e2" />
      {/* body */}
      <rect x="16" y="8" width="88" height="222" rx="38" fill="url(#ct-body)" stroke="#c4c9d4" strokeWidth="1" />
      {/* bonnet crease */}
      <path d="M36 22 Q60 14 84 22" fill="none" stroke="#d9dde6" strokeWidth="2" />
      {/* windscreen */}
      <path d="M26 70 Q60 56 94 70 L88 98 Q60 92 32 98 Z" fill="url(#ct-glass)" />
      {/* roof */}
      <rect x="31" y="100" width="58" height="74" rx="10" fill="#f3f4f7" />
      {/* side windows */}
      <path d="M24 100 L30 102 L30 172 L24 176 Z" fill="#1d2133" />
      <path d="M96 100 L90 102 L90 172 L96 176 Z" fill="#1d2133" />
      {/* rear glass */}
      <path d="M32 176 Q60 182 88 176 L92 196 Q60 204 28 196 Z" fill="url(#ct-glass)" />
      {/* lights */}
      <rect x="24" y="12" width="16" height="6" rx="3" fill="#fff7d6" />
      <rect x="80" y="12" width="16" height="6" rx="3" fill="#fff7d6" />
      <rect x="24" y="221" width="16" height="5" rx="2.5" fill="#e11d48" />
      <rect x="80" y="221" width="16" height="5" rx="2.5" fill="#e11d48" />
      {learnerPlate && (
        <g transform="translate(48 124)">
          <rect width="24" height="24" rx="4" fill="#ffb800" />
          <text x="12" y="18" textAnchor="middle" fontFamily="var(--font-heading)" fontWeight="800" fontSize="17" fill="#161a2b">L</text>
        </g>
      )}
    </svg>
  );
}
