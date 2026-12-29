// 28 Dec (late entries): the rows the site writes itself in the minute a level is reached, because the script reports them late:
// - a Golden Bounce the script skips as RANGING (it puts out no limit, so it sends no fill; its row comes when the chart candle
//   closes: an M10 or M12 trade reached the demo accounts 5 and 7 minutes after the entry, too late to be taken);
// - a Golden Break (the script's rows come when the trade is over, most of them at the day's close).
// The zones come from zone_log, the gate from the scripts' own gate alerts, the prices from the 1-minute candles. Written in the script's
// own layout with from_history = false (the mark of a row of the site): the script's row of the same key replaces it. When something is
// not certain (a gate rule fired, ADX at its limit, a moving day the script
// trades itself) nothing is written: the script's row decides.
import { tradingDayOf, tradingDayStart } from "../trading-day";
import { BREAK_TFS, closedAt, h4Gap, hours, lonHour, nyMin, type H1, type Px } from "./h1";
import type { WGate, WZone } from "./waiting";

export type SiteRow = { key: string; symbol: string; tf: string; side: string; closed_at: string; opened_at: string; result: string; best_run: null; runs: null; entry: string; stop_loss: string; take_profit: string | null; tp_hit: null; filled: null; max_move: number | null; max_against: number | null;
  trend: string | null; market: string | null; adx: number | null; pot: string | null; reason: string | null; gate_info: string | null; virtual_info: string; from_history: false };
/** a stored row the site wrote itself and the script has not reported yet */
export const isSiteRow = (r: { key?: unknown; from_history?: unknown; result?: unknown }) => r.from_history === false && (String(r.key).startsWith("GBRK|") || /^GR[BC]\|/.test(String(r.key)) || (String(r.key).startsWith("BGXI|") && r.result === "blocked"));

/** from this distance of E1 from the day's open (in H1 ATRs, the script's limit is 2) a RANGING Bounce is the script's own trade (moving day) */
export const MOVING = 1.989;
const H4 = 240, ADX_EDGE = 0.06, SPLIT2_LOW = 8, SPLIT2_X = 2, SPLIT_BE = 1;
// Golden_Break.pine blockAt: the stop order is off in the closed hours (16:45-18:15 New York, Friday 16:45 to Sunday 19:00) and around the
// US jobs report (first Friday of the month, 07:30-09:00 New York)
export const offAt = (m: number) => {
  const n = nyMin(m), d = new Date(m * 60000 - 5 * 3600000), w = d.getUTCDay();
  return w === 6 || (w === 0 && n < 1140) || (w === 5 && (n >= 1005 || (d.getUTCDate() <= 7 && n >= 450 && n < 540))) || (n >= 1005 && n < 1095);
};
/** the minute (before `to`) in which the stop order of a Golden Break zone first touched in minute t is hit, as the script fills it: none when
 *  the touch minute closes beyond it, from the minute after the touch for 4 hours; after closed hours only once a minute has closed on the near side */
function breakAt(px: Px, t: number, to: number, lb: number, dir: number): number | null {
  let on = true;
  for (let m = t; m < Math.min(to, t + H4); m++) {
    const i = m - px.pb, c = px.c[i]; if (!(i >= 0 && i < px.c.length) || Number.isNaN(c)) continue;
    const past = dir === 1 ? c <= lb : c >= lb;
    if (m === t && past) return null;
    if (offAt(m)) on = false; else if (!on) on = !past; else if (m > t && (dir === 1 ? px.l[i] <= lb : px.h[i] >= lb)) return m;
  }
  return null;
}
const isoM = (m: number) => new Date(m * 60000).toISOString();
const r3 = (v: number) => String(Math.round(v * 1000) / 1000), f3 = (v: number) => v.toFixed(3);
// the chart groups that share one gate: M1-M6, M10 (its own limits), M12 and up
const grp = (tf: string) => (Number(tf) <= 6 ? 0 : tf === "10" ? 1 : 2);

type M5Bars = Map<number, [c: number, e: number]>;
/** closed M5 candles by the minute they end: close and EMA 50 of the closes, from minute `from` */
function m5Bars(px: Px, from: number): M5Bars {
  const out: M5Bars = new Map(); let k = NaN, c = NaN, e = NaN;
  const put = () => { if (Number.isNaN(c)) return; e = Number.isNaN(e) ? c : e + (2 / 51) * (c - e); out.set((k + 1) * 5, [c, e]); };
  for (let i = Math.max(0, from - px.pb); i < px.c.length; i++) { if (Number.isNaN(px.c[i])) continue; const q = Math.floor((px.pb + i) / 5); if (q !== k) { put(); k = q; } c = px.c[i]; }
  if (!Number.isNaN(c) && (k + 1) * 5 <= px.pb + px.c.length) put();   // the last one only when its last minute is there
  return out;
}
/** the script's own results of a Golden Break filled in minute `f` (Golden_Break.pine brMinute / brM5 / brFinish), up to the minute before `to`: "" = still open.
 *  b = its side, half at the target; before it an M5 close $10 against (or $20 on touch), after it the entry, an M5 close beyond the EMA 50, or the daily close */
function breakRun(px: Px, m5: M5Bars, f: number, to: number, b: number, entry: number, e4: number, tp: number, tf: number) {
  const usd = (p: number) => (p - entry) * b * 100, h20 = entry - b * 20, s10 = entry - b * 10, t1 = (tp - entry) * b, t2 = entry + b * (tf < 10 && SPLIT2_LOW > t1 ? SPLIT2_LOW : t1 * SPLIT2_X), be = entry + b * SPLIT_BE;
  const flat = (() => { let m = f; while (nyMin(m) !== 1005) m += nyMin(m) < 1005 ? 1005 - nyMin(m) : 1440 - nyMin(m); return m; })();
  let st = 0, half = NaN, res = 0, why = "", xT = NaN, xP = NaN, last = NaN, up = 0, dn = 0;   // st: 0 open, 1 closed
  const v = [0, 0, 0], s = [0, 0, 0], h: number[] = [NaN, NaN, NaN];   // Strike, Split, runner with the zone stop: result, state (0 whole, 1 half, 2 closed), half at
  const end = (p: number) => { for (let k = 0; k < 3; k++) { if (s[k] === 0) v[k] = usd(p); else if (s[k] === 1) v[k] += 0.5 * usd(p); s[k] = 2; } };
  let fin = false;
  for (let m = f; m < to && !fin; m++) {
    const i = m - px.pb, c = px.c[i]; if (!(i >= 0 && i < px.c.length) || Number.isNaN(c)) continue;
    if (m >= flat) { const p = Number.isNaN(last) ? c : last; if (!st) { xP = p; xT = m; res += (Number.isNaN(half) ? 1 : 0.5) * usd(p); why = Number.isNaN(half) ? "DAILY CLOSE" : "TP + DAILY CLOSE"; st = 1; } end(p); fin = true; break; }
    const adv = m === f ? c : b === 1 ? px.l[i] : px.h[i], fav = b === 1 ? px.h[i] : px.l[i], hit = (p: number) => (adv - p) * b <= 0, won = (p: number) => (fav - p) * b >= 0;
    if (!st) {
      if (Number.isNaN(half)) { if (hit(h20)) { res = usd(h20); xP = h20; why = "EMERGENCY STOP 200p"; } else if (won(tp)) { res = 0.5 * usd(tp); half = m; } }
      else if (hit(entry)) { xP = entry; why = "TP + RUNNER STOP (fill)"; }
      if (!Number.isNaN(xP)) { xT = m; st = 1; }
    }
    up = Math.max(up, (fav - entry) * b); dn = Math.max(dn, (entry - adv) * b);
    for (let k = 0; k < 3; k++) {
      const stop = k === 2 ? e4 : h20;
      if (s[k] === 0) { if (hit(stop)) { v[k] = usd(stop); s[k] = 2; } else if (won(tp)) { v[k] = (k === 0 ? 1 : 0.5) * usd(tp); s[k] = k === 0 ? 2 : 1; h[k] = m; } }
      else if (s[k] === 1) { if (k === 1) { if (hit(be)) { v[k] += 0.5 * usd(be); s[k] = 2; } else if (won(t2)) { v[k] += 0.5 * usd(t2); s[k] = 2; } } else if (hit(entry)) s[k] = 2; }
    }
    last = c;
    const q = m5.get(m + 1); if (!q) continue;
    const [c5, e5] = q, far = (c5 - s10) * b <= 0, turn = b === 1 ? c5 < e5 : c5 > e5;
    if (!st && Number.isNaN(half) && far) { res = usd(c5); xP = c5; xT = m + 1; why = "M5 CLOSE STOP 100p"; st = 1; }
    for (let k = 0; k < 2; k++) if (s[k] === 0 && far) { v[k] = usd(c5); s[k] = 2; }
    if (s[2] === 1 && m + 1 > h[2] && turn) { v[2] += 0.5 * usd(c5); s[2] = 2; }
    if (!st && !Number.isNaN(half) && m + 1 > half && turn) { res += 0.5 * usd(c5); xP = c5; xT = m + 1; why = "TP + RUNNER EMA"; st = 1; }
  }
  const f2 = (x: number) => (Math.round(x * 100) / 100).toFixed(2), at = (k: number) => (s[k] === 2 ? f2(v[k]) : "");
  return { done: st === 1, res: st ? f2(res) : "", why, exit: st ? String(xT * 60) : "", px: st ? f3(xP) : "", up: st ? f2(up) : "", dn: st ? f2(dn) : "", strike: at(0), split: at(1), run4: at(2) };
}

// Golden_Bounce.pine planTrade: M1-M6 $5 and $8; higher charts four steps of the stop distance (M20 / M30: without the $3 added to the
// stop), each at most $8 (M15 and up $9): a longer way is cut into more steps, the first four of them are the targets
export const tpSteps = (tf: number, d: number) => {
  if (tf <= 6) return [5, 8];
  const R = tf === 20 || tf === 30 ? d - 3 : d, max = tf < 15 ? 8 : 9, n = Math.min(12, Math.max(4, Math.ceil((4 * R) / max - 1e-9))), step = R > max ? Math.min(4 * R, n * max) / n : R;
  return [1, 2, 3, 4].map((k) => k * step);
};

/** per zone: searched up to this minute, first touch */
export type Touches = Map<string, [to: number, touch: number | null]>;
/** the rows whose level was reached in the minutes [from, to) (1-minute candles by minute of the epoch; Golden Break: [fromK, to), each with its
 *  result so far) and that `has` does not hold yet; armed = the Bounce limits the script has out, busy = the charts on which the
 *  script has a Bounce trade or limits out: M20 and up are released by the script itself at times, then its row says why it was not placed */
export function siteRows(px: Px, zones: WZone[], gates: Record<string, WGate>, armed: Record<string, unknown>, has: (key: string) => boolean, from: number, to: number, H: H1 = hours(px), fromK = from, busy: Set<string> = new Set(), known: Touches = new Map()): SiteRow[] {
  let m5: M5Bars | null = null;
  const out: SiteRow[] = [], at = (m: number) => { const i = m - px.pb; return i >= 0 && i < px.c.length && !Number.isNaN(px.c[i]) ? i : -1; };
  const reach = (a: number, b: number, v: number, down: boolean) => { for (let m = Math.max(a, px.pb); m < b; m++) { const i = at(m); if (i >= 0 && (down ? px.l[i] <= v : px.h[i] >= v)) return m; } return null; };
  // the highest and lowest price of the window: a zone whose levels lie outside it is not looked at further
  let hi = -Infinity, lo = Infinity; for (let m = Math.min(from, fromK); m < to; m++) { const i = at(m); if (i >= 0) { hi = Math.max(hi, px.h[i]); lo = Math.min(lo, px.l[i]); } }
  if (!(hi >= lo)) return out;
  const inWin = (v: number, down: boolean) => (down ? lo <= v : hi >= v);
  const newest: (WGate | undefined)[] = []; for (const [tf, g] of Object.entries(gates)) { const k = grp(tf); if (!newest[k] || g.t > newest[k]!.t) newest[k] = g; }
  // the open of the daily candle (17:00 New York)
  const dayOpen = (m: number) => { for (let k = Math.floor(tradingDayStart(tradingDayOf(m * 60000)) / 60000); k <= m; k++) { const i = at(k); if (i >= 0) return px.o ? px.o[i] : NaN; } return NaN; };
  for (const [tf, zid, dir, top, bottom, sl, marked, , gone, mit] of zones) {
    if (!(marked > 0) || marked >= to || !Number.isFinite(sl)) continue;
    const e1 = dir === 1 ? top : bottom, e4 = dir === 1 ? bottom : top, down = dir === 1, id = `XAUUSD|${tf}|${zid}`, lb = sl - dir * 0.8, d = Math.abs(e1 - sl);
    const wantB = inWin(e1, down) && !has(`BGXI|${id}`), wantK = BREAK_TFS.has(tf) && inWin(lb, down) && !has(`GBRK|${id}`);
    if (!wantB && !wantK) continue;
    // the first touch, kept once found; else looked for from where the last search ended (a late candle: 5 minutes back)
    const was = known.get(id); let tM = was ? was[1] : null;
    if (tM == null) { tM = reach(was ? Math.max(marked, was[0] - 5) : marked, to, e1, down); known.set(id, [to, tM]); }
    if (tM == null || tM >= to) continue;
    const i = closedAt(H, tM), a = H.adx[i], up = H.up[i], atr = H.atr[i]; if (a == null || !up || atr == null) continue;
    const ny = nyMin(tM), t = up === dir ? 1 : -1;
    if (wantB && tM >= from && Number(tf) <= 60 && !(gone > 0 && gone <= tM) && !(mit > 0 && mit < tM) && !(`BGXI|${id}` in armed)) {
      // Golden Bounce: only a plain RANGING skip
      const g = newest[grp(tf)]?.[dir === 1 ? "buy" : "sell"].split("|")[2]?.split(",") ?? [], o = dayOpen(tM), dist = Number.isNaN(o) ? NaN : ((e1 - o) * dir) / atr;
      // Rule 1 (Sunday 19:00-22:00 New York): a with-trend trade against the H4 trend is marked and not taken
      const gap = t === 1 && ny >= 1140 && ny < 1320 && new Date((tM - 300) * 60000).getUTCDay() === 0 ? h4Gap(px, tM) : 0, r1 = gap * dir < 0;
      if (a < 20 - ADX_EDGE && g[10] === "NONE" && !(gap && Math.abs(gap) < 1) && !(dist > MOVING) && !(Number(tf) >= 20 && busy.has(tf))) {
        const o1 = isoM(tM), step = (e4 - e1) / 3, tfM = Number(tf);
        out.push({ key: `BGXI|${id}`, symbol: "XAUUSD", tf, side: dir === 1 ? "buy" : "sell", closed_at: o1, opened_at: o1, result: "blocked", best_run: null, runs: null, entry: [0, 1, 2, 3].map((k) => f3(e1 + k * step)).join(", "), stop_loss: f3(sl),
          take_profit: tpSteps(tfM, d).map((x) => f3(e1 + dir * x)).join(" / "), tp_hit: null, filled: null, max_move: null, max_against: null, trend: t === 1 ? "with" : "against", market: "ranging", adx: Math.round(a * 10) / 10, pot: "SKIP", reason: `SKIP RANGING ADX ${a.toFixed(1)}`,
          gate_info: `${new Array(29).fill("").join(",")},NONE,,SKIP,SKIP,,~-1~0~${r1 ? 1 : 0}~${Number.isNaN(dist) ? "" : dist.toFixed(2)}~${Number.isNaN(o) ? "" : r3(o)}~0~`, virtual_info: `${Math.floor(tM / tfM) * tfM * 60}|OPEN|||`, from_history: false });
      }
    }
    if (wantK && tM < to) {
      // Golden Break: a stop 8 pips beyond the zone SL for 4 hours from the first touch, not in a Bounce pot, not in London at the touch
      if (gone > 0 && gone <= tM) continue;   // left the script's list before its first touch
      const m = breakAt(px, tM, to, lb, dir); if (m == null || m < fromK) continue;
      const pot = (t === 1 && a >= 25 && a <= 40) || (t === -1 && ((a >= 20 && a < 25) || a > 40)), edge = [20, 25, 40].some((x) => Math.abs(a - x) < ADX_EDGE), lh = lonHour(tM);
      if (pot || edge || (lh >= 8 && ny < 480)) continue;
      const sess = ny >= 1095 || ny < 120 ? "ASIA" : ny < 480 ? "LONDON" : ny < 1005 ? "NEW YORK" : "PAUSE", o1 = isoM(m), tp = lb - dir * (Number(tf) <= 5 ? 5 : Number(tf) < 15 ? 10 : 12);
      const x = breakRun(px, (m5 ??= m5Bars(px, fromK - 7 * 1440)), m, to, -dir, Number(f3(lb)), e4, Number(f3(tp)), Number(tf)), r = Number(x.res);
      const v = [m * 60, -dir, zid, dir, f3(e1), f3(sl), d.toFixed(2), f3(lb), f3(e4), f3(tp), 1, x.why, x.res, x.exit, x.px, "", "", a.toFixed(2), t, "", "", x.up, x.dn, "", sess, tM * 60, "", x.strike, x.split, x.run4, "M5"].join("|");
      out.push({ key: `GBRK|${id}`, symbol: "XAUUSD", tf, side: dir === 1 ? "sell" : "buy", closed_at: x.exit ? isoM(Number(x.exit) / 60) : o1, opened_at: o1, result: r > 0 ? "target" : r < 0 ? "fail" : "be", best_run: null, runs: null, entry: f3(lb), stop_loss: f3(e4), take_profit: f3(tp), tp_hit: null, filled: null,
        max_move: x.up ? Number(x.up) : null, max_against: x.dn ? Number(x.dn) : null,
        trend: null, market: null, adx: Number(a.toFixed(2)), pot: null, reason: x.why || null, gate_info: null, virtual_info: v, from_history: false });
    }
  }
  return out;
}
