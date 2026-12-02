/**
 * Hand-built Lottie animations in brand colours (each < 5 KB as JSON).
 * Generated in code so colours and timing stay in sync with the design tokens.
 */
type V = number | number[];
const hex = (h: string): number[] => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
};
const st = (k: unknown) => ({ a: 0, k });
const dims = (v: V) => (Array.isArray(v) ? v.length : 1);
const ease = (n: number, x: number, y: number) => ({ x: Array(n).fill(x), y: Array(n).fill(y) });
function an(frames: [number, V][], out = [0.33, 0], inn = [0.2, 1]) {
  return {
    a: 1,
    k: frames.map(([t, v], i) => {
      const s = Array.isArray(v) ? v : [v];
      if (i === frames.length - 1) return { t, s };
      const n = dims(v);
      return { t, s, o: ease(n, out[0], out[1]), i: ease(n, inn[0], inn[1]) };
    }),
  };
}
const tr = () => ({ ty: "tr", p: st([0, 0]), a: st([0, 0]), s: st([100, 100]), r: st(0), o: st(100), sk: st(0), sa: st(0), nm: "Transform" });
const group = (nm: string, it: unknown[]) => ({ ty: "gr", nm, np: it.length, cix: 2, bm: 0, ix: 1, hd: false, it: [...it, tr()] });
const ellipse = (w: number, h = w, p: [number, number] = [0, 0]) => ({ d: 1, ty: "el", s: st([w, h]), p: st(p), nm: "Ellipse", hd: false });
const fill = (c: string, o: unknown = st(100)) => ({ ty: "fl", c: st(hex(c)), o, r: 1, bm: 0, nm: "Fill", hd: false });
const stroke = (c: string, w: number) => ({ ty: "st", c: st(hex(c)), o: st(100), w: st(w), lc: 2, lj: 2, bm: 0, nm: "Stroke", hd: false });
const trim = (e: unknown) => ({ ty: "tm", s: st(0), e, o: st(0), m: 1, ix: 2, nm: "Trim", hd: false });
const path = (v: number[][], closed = false, i?: number[][], o?: number[][]) => ({
  ind: 0, ty: "sh", ix: 1, nm: "Path", hd: false,
  ks: st({ i: i ?? v.map(() => [0, 0]), o: o ?? v.map(() => [0, 0]), v, c: closed }),
});
let ind = 0;
const layer = (nm: string, shapes: unknown[], ks: Record<string, unknown>, op: number) => ({
  ddd: 0, ind: ++ind, ty: 4, nm, sr: 1, ao: 0, ip: 0, op, st: 0, bm: 0, shapes,
  ks: { o: st(100), r: st(0), p: st([100, 100, 0]), a: st([0, 0, 0]), s: st([100, 100, 100]), ...ks },
});
const comp = (nm: string, op: number, layers: unknown[]) => ({ v: "5.7.4", fr: 60, ip: 0, op, w: 200, h: 200, nm, ddd: 0, assets: [], layers });

/** Booking / payment confirmed: yellow disc pops, navy tick draws, sparks burst. */
export function successAnimation(dark = false) {
  ind = 0;
  const OP = 96;
  const ink = dark ? "#0e111b" : "#161a2b";
  const sparks = Array.from({ length: 8 }, (_, k) => {
    const a = (k / 8) * Math.PI * 2 + 0.3;
    const r1 = 58, r2 = 86;
    return layer(
      `spark${k}`,
      [group("dot", [ellipse(k % 2 ? 9 : 6), fill(k % 3 === 0 ? "#f2620f" : "#ffb800")])],
      {
        p: an([[16, [100 + Math.cos(a) * r1, 100 + Math.sin(a) * r1, 0]], [44, [100 + Math.cos(a) * r2, 100 + Math.sin(a) * r2, 0]]], [0.2, 0], [0.3, 1]),
        o: an([[14, 0], [18, 100], [40, 100], [56, 0]]),
        s: an([[16, [100, 100, 100]], [56, [30, 30, 100]]]),
      },
      OP,
    );
  });
  const tick = layer(
    "tick",
    [group("tick", [path([[-26, 2], [-7, 21], [28, -16]]), trim(an([[22, 0], [48, 100]], [0.6, 0], [0.2, 1])), stroke(ink, 11)])],
    {},
    OP,
  );
  const disc = layer(
    "disc",
    [group("disc", [ellipse(112), fill("#ffb800")])],
    { s: an([[0, [0, 0, 100]], [16, [112, 112, 100]], [26, [96, 96, 100]], [34, [100, 100, 100]]]) },
    OP,
  );
  const halo = layer(
    "halo",
    [group("halo", [ellipse(112), stroke("#ffc400", 4)])],
    { s: an([[10, [100, 100, 100]], [50, [160, 160, 100]]]), o: an([[10, 80], [50, 0]]) },
    OP,
  );
  return comp("success", OP, [tick, disc, ...sparks, halo]);
}

/** Empty / searching state: a map pin hops while its shadow squashes, with a ripple. */
export function pinAnimation() {
  ind = 0;
  const OP = 90;
  const pinPath = path(
    [[0, 34], [-24, 0], [0, -28], [24, 0]],
    true,
    [[0, 0], [0, 16], [-14, 0], [0, -16]],
    [[0, 0], [0, -16], [14, 0], [0, 16]],
  );
  const pin = layer(
    "pin",
    [group("hole", [ellipse(16, 16, [0, -2]), fill("#ffffff")]), group("pin", [pinPath, fill("#ffb800")])],
    { p: an([[0, [100, 92, 0]], [30, [100, 64, 0]], [60, [100, 92, 0]], [90, [100, 92, 0]]], [0.4, 0], [0.6, 1]) },
    OP,
  );
  const shadow = layer(
    "shadow",
    [group("shadow", [ellipse(44, 10), fill("#161a2b", st(18))])],
    { p: st([100, 134, 0]), s: an([[0, [100, 100, 100]], [30, [60, 60, 100]], [60, [100, 100, 100]], [90, [100, 100, 100]]], [0.4, 0], [0.6, 1]) },
    OP,
  );
  const ripple = layer(
    "ripple",
    [group("ripple", [ellipse(60, 16), stroke("#f2620f", 2)])],
    { p: st([100, 134, 0]), s: an([[58, [40, 40, 100]], [88, [150, 150, 100]]]), o: an([[58, 90], [88, 0]]) },
    OP,
  );
  return comp("pin", OP, [pin, shadow, ripple]);
}
