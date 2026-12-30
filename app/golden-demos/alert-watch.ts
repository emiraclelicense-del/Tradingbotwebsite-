// 30 Dec (a TradingView alert can stop without a word: "triggered too often", an error, a deleted one): which alerts of the scripts are
// silent, from what the site knows itself. Pure: app/site-rows-db.ts keeps the result, /api/alert-watch gives it to the pages.
//   "bounce" Golden Bounce, per chart: a fill, limits or a touched zone it should have told (bounce-own.ts); the site writes these trades itself
//   "break"  Golden Break, per chart: it reports a trade after its trading day (16:45 New York); one it has not reported 75 minutes into the next one
//   "gate"   the gate alerts of Golden Rebound / Reclaim, per chart: they come at least once an hour
//   "zones"  Golden Zones Log, per chart: the price went into a zone and the log says nothing, or far longer quiet than it ever was
import type { Px } from "./h1";
import type { WZone } from "./waiting";
import type { Silent } from "./bounce-own";

export type Quiet = { kind: "bounce" | "break" | "gate" | "zones"; tf: string; since: number };   // since = unix s
export type AlertWatch = { at: number; own: boolean; list: Quiet[] };
const GATE_LATE = 130, REACHED = 0.3, LOOK = 1440;
/** twice the longest quiet time of the zones log per chart, 14-29 December 2026 (minutes with a candle) */
const ZONES_LATE: Record<string, number> = { 1: 150, 2: 200, 3: 325, 4: 400, 5: 510, 6: 780, 10: 980, 12: 950, 15: 1250 };

/** to = the minute after the newest candle; every time here is a UTC minute */
export function quietAlerts(px: Px, zones: WZone[], gates: Record<string, { t: number }>, silent: Silent, to: number): Quiet[] {
  const out: Quiet[] = [], n = Math.min(px.c.length, to - px.pb);
  // minutes with a candle since m (a weekend or the daily pause is no quiet time), counted no further than needed
  const since = (m: number, max: number) => { let k = 0; for (let i = n - 1; i >= 0 && i + px.pb >= m && k <= max; i--) if (!Number.isNaN(px.c[i])) k++; return k; };
  for (const [tf, s] of Object.entries(silent)) out.push({ kind: "bounce", tf, since: s.since });
  for (const [tf, g] of Object.entries(gates)) { const m = Math.floor(g.t / 60), max = GATE_LATE + Number(tf); if (Number(tf) <= 60 && since(m, max) > max) out.push({ kind: "gate", tf, since: g.t }); }
  const by = new Map<string, WZone[]>(); for (const z of zones) { const l = by.get(z[0]); if (l) l.push(z); else by.set(z[0], [z]); }
  for (const [tf, l] of by) {
    const f = Number(tf), max = ZONES_LATE[tf]; if (!(f >= 1 && f <= 60)) continue;
    let last = 0; for (const z of l) last = Math.max(last, z[6], z[7], z[8], z[9]);
    if (max && since(last, max) > max) { out.push({ kind: "zones", tf, since: last * 60 }); continue; }
    // the price is clearly inside a zone, the candle is over since half an hour, and the log of this chart said nothing at all from then on
    let at = 0; const lo = Math.max(last + 1, to - LOOK), end = to - f - 30;
    for (const z of l) { if (z[7] > 0 || z[8] > 0 || z[9] > 0) continue; const v = z[2] === 1 ? z[3] - REACHED : z[4] + REACHED;
      let before = false; for (let m = Math.max(z[6], lo - LOOK); m < lo && !before; m++) { const i = m - px.pb; before = z[2] === 1 ? px.l[i] <= v : px.h[i] >= v; }
      if (before) continue;   // reached earlier while the log was speaking: a zone the log never counted
      for (let m = Math.max(z[6], lo); m < end; m++) { const i = m - px.pb; if (z[2] === 1 ? px.l[i] <= v : px.h[i] >= v) { at = at ? Math.min(at, m) : m; break; } } }
    if (at) out.push({ kind: "zones", tf, since: at * 60 });
  }
  return out.sort((a, b) => (a.kind === b.kind ? Number(a.tf) - Number(b.tf) : a.kind < b.kind ? -1 : 1));
}
