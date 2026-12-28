// 28 Dec (late entries, on PAPER): the orders that could wait at the broker BEFORE a trade triggers. The entry level of four plays is
// known in advance: Golden Bounce = the zone's E1 (limit), Golden Break = 8 pips beyond the zone SL after the first touch (stop),
// Golden Rebound = SL + 1.25 d after the break (limit, against the zone), Golden Reclaim = SL + 0.75 d after the break (stop, with it).
// Golden Breakout has none (it enters on the candle after its signal). Every level near the price is made a row "entered now" with
// what is known now (zones of zone_log, the scripts' own gate alerts, the Bounce limits the script has out, 1-minute candles); the page's
// own engine then decides on it: switches, 7% side limit and lot. Nothing here is read by a demo account.
import { minutePx, type FourData } from "./four";
import { kReader, type M1 } from "./kread";
import { BREAK_TFS, pulseRule, type BrRow, type RrRow, type ScriptZone } from "./engine";
import { LIVE_FILL } from "../live-fill";

/** a zone of zone_log: [chart, id (ms), side 1 / -1, top, bottom, SL, marked, first touch, left the list, mitigated] (minutes, 0 = not yet) */
export type WZone = [tf: string, zid: number, dir: number, top: number, bottom: number, sl: number, marked: number, touched: number, out: number, mit: number];
/** the newest gate alert of a chart: "decision|reason|gate inputs" for a buy and for a sell (Golden Rebound / Reclaim) */
export type WGate = { t: number; buy: string; sell: string };
export type Waits = { at: number; zones: WZone[]; gates: Record<string, WGate>; armed: Record<string, { pot: string; rel: string }> };
export type Wait = { key: string; play: number; tf: string; dir: number; type: "limit" | "stop"; level: number; stop: number };
export type WaitRows = { px: number; list: Wait[]; script: ScriptZone[]; skipped: ScriptZone[]; brk: BrRow[]; rb: RrRow[]; rc: RrRow[]; km: Record<string, (number | string)[]> };

const RR_TFS = new Set(["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30", "60"]);
const RR_WIN = 6900, H4 = 240, OLD_H = 72, REB_MIN_D = 4;
const NY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const LON = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" });
const nyMin = (m: number) => { const [h, x] = NY.format(new Date(m * 60000)).split(":").map(Number); return h * 60 + x; };
const isoM = (m: number) => new Date(m * 60000).toISOString().replace(".000Z", "+00:00");
const utcM = (m: number) => new Date(m * 60000).toISOString().slice(0, 19).replace("T", " ");

type Px = NonNullable<ReturnType<typeof minutePx>>;
type H1 = { s: number[]; adx: (number | null)[]; up: (number | null)[]; atr: (number | null)[]; c: number[] };
/** closed H1 candles of the 1-minute candles: Wilder ADX (14), EMA 50 against EMA 200, ATR (14) */
function hours(px: Px): H1 {
  const s: number[] = [], h: number[] = [], l: number[] = [], c: number[] = [];
  for (let i = 0; i < px.c.length; i++) {
    if (Number.isNaN(px.c[i])) continue;
    const k = Math.floor((px.pb + i) / 60);
    if (s[s.length - 1] !== k) { s.push(k); h.push(px.h[i]); l.push(px.l[i]); c.push(px.c[i]); }
    else { const j = s.length - 1; h[j] = Math.max(h[j], px.h[i]); l[j] = Math.min(l[j], px.l[i]); c[j] = px.c[i]; }
  }
  const n = 14, adx: (number | null)[] = [], up: (number | null)[] = [], atr: (number | null)[] = [];
  let tr = 0, dp = 0, dm = 0, dx: number[] = [], a: number | null = null, f = c[0], g = c[0];
  for (let i = 0; i < s.length; i++) {
    const t = i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i];
    const u = i ? h[i] - h[i - 1] : 0, d = i ? l[i - 1] - l[i] : 0, p = u > d && u > 0 ? u : 0, q = d > u && d > 0 ? d : 0;
    if (i < n) { tr += t / n; dp += p / n; dm += q / n; } else { tr += (t - tr) / n; dp += (p - dp) / n; dm += (q - dm) / n; }
    if (i >= n && tr > 0) {
      const sum = dp + dm, x = sum > 0 ? (100 * Math.abs(dp - dm)) / sum : 0;
      if (a == null) { dx.push(x); if (dx.length === n) { a = dx.reduce((y, z) => y + z, 0) / n; dx = []; } } else a += (x - a) / n;
    }
    f += (2 / 51) * (c[i] - f); g += (2 / 201) * (c[i] - g);
    adx.push(a); up.push(i > 200 ? (f > g ? 1 : -1) : null); atr.push(i >= n ? tr : null);
  }
  return { s, adx, up, atr, c };
}
/** the index of the last H1 candle closed at minute m */
const closedAt = (H: H1, m: number) => { const k = Math.floor(m / 60) - 1; let a = 0, b = H.s.length; while (a < b) { const x = (a + b) >> 1; if (H.s[x] <= k) a = x + 1; else b = x; } return a - 1; };

/** Golden Pulse of a Reclaim at minute m: H1 efficiency (12) and the day's range (from 22:00 UTC) in H1 ATR (14) */
export function pulseAt(px: Px, H: H1, m: number): { eff: number; drr: number } | null {
  const i = closedAt(H, m); if (i < 13 || H.atr[i] == null) return null;
  let den = 0; for (let k = i - 11; k <= i; k++) den += Math.abs(H.c[k] - H.c[k - 1]);
  const day = Math.floor((m - 1320) / 1440) * 1440 + 1320; let hi = -Infinity, lo = Infinity;
  for (let k = Math.max(day, px.pb); k < m && k - px.pb < px.c.length; k++) { const v = px.h[k - px.pb]; if (Number.isNaN(v)) continue; hi = Math.max(hi, v); lo = Math.min(lo, px.l[k - px.pb]); }
  return hi > lo ? { eff: den > 0 ? Math.abs(H.c[i] - H.c[i - 12]) / den : 0, drr: (hi - lo) / H.atr[i]! } : null;
}
export const h1Of = hours, h1At = closedAt;

/** the waiting levels within `range` $ of the last price, each as a row entered at minute `nowM`; dTrend = the daily trend of Golden Flow V1 (quiet[day].t) */
export function waitRows(w: Waits, four: FourData | null | undefined, has: (key: string) => boolean, opt: { nowM?: number; range?: number; dTrend?: number } = {}): WaitRows {
  const out: WaitRows = { px: NaN, list: [], script: [], skipped: [], brk: [], rb: [], rc: [], km: {} };
  const px = minutePx(four); if (!px) return out;
  let last = px.c.length - 1; while (last >= 0 && Number.isNaN(px.c[last])) last--;
  const end = px.pb + last, now = Math.min(opt.nowM ?? Math.floor(Date.now() / 60000), end + 1), p0 = px.c[Math.min(last, now - 1 - px.pb)], R = opt.range ?? 12;
  if (!Number.isFinite(p0)) return out;
  out.px = p0;
  const H = hours(px), hi = (m: number) => px.h[m - px.pb], lo = (m: number) => px.l[m - px.pb], nyNow = nyMin(now);
  // first minute in [a, now) where the price is at / beyond v (down: its low, else its high; past = truly beyond)
  const reach = (a: number, v: number, down: boolean, past = false) => { for (let m = Math.max(a, px.pb); m < now; m++) { const x = down ? lo(m) : hi(m); if (Number.isNaN(x)) continue; if (down ? (past ? x < v : x <= v) : past ? x > v : x >= v) return m; } return null; };
  const m1: M1[] = []; let reader: ReturnType<typeof kReader> | null = null; const kv = new Map<string, (number | string)[] | null>();
  const reading = (play: number, dr: number) => {
    const k = `${play}${dr}`; if (kv.has(k)) return kv.get(k)!;
    if (!reader) { let c = NaN; for (let i = Math.max(0, now - px.pb - 40 * 1440); i < now - px.pb && i <= last; i++) { if (Number.isNaN(px.c[i])) continue; m1.push({ t: (px.pb + i) * 60, o: Number.isNaN(c) ? px.c[i] : c, h: px.h[i], l: px.l[i], c: px.c[i] }); c = px.c[i]; } reader = kReader(m1); }
    const v = reader(now * 60, dr, play); kv.set(k, v); return v;
  };
  const add = (key: string, x: Omit<Wait, "key">) => { out.list.push({ key, ...x }); const v = reading(x.play, x.dir); if (v) out.km[key.replace("XAUUSD|", "")] = v; };
  const t0 = isoM(now), pulse = pulseAt(px, H, now);
  for (const [tf, zid, dir, top, bottom, sl, marked, touched, gone, mit] of w.zones) {
    if (!(marked > 0) || marked > now || !Number.isFinite(sl)) continue;
    const e1 = dir === 1 ? top : bottom, d = Math.abs(e1 - sl), side = (x: number) => (x === 1 ? "buy" : "sell"), near = (v: number) => Math.abs(v - p0) <= R, id = `XAUUSD|${tf}|${zid}`, f3 = (v: number) => v.toFixed(3);
    const tM = touched > 0 && touched <= now ? touched : reach(marked, e1, dir === 1);
    const g = (w.gates[tf] ?? w.gates["60"])?.[dir === 1 ? "sell" : "buy"]?.split("|") ?? null, gi = g?.[2]?.split(",") ?? [], own = w.gates[tf] ?? w.gates["60"];
    if (tM == null) {
      // Golden Bounce: a limit at E1 while the zone is in the live list
      const key = `BGXI|${id}`; if ((gone > 0 && gone <= now) || (mit > 0 && mit <= now) || !near(e1) || has(key)) continue;
      const arm = w.armed[key], a = Number(gi[14]), tr = own ? Number((own[dir === 1 ? "buy" : "sell"].split("|")[2] ?? "").split(",")[11]) === dir : false;
      const base = { key, tf, side: side(dir), touch: t0, entry: f3(e1), sl: f3(sl), tp: "", vres: "OPEN", strike: null, split: null, run: null, candle: utcM(now), exitT: "", guard: null, guardT: "", t1x: "", d100: false, closed: t0,
        limits: [f3(e1)], filled: null, runs: "", maxMove: null, maxAgainst: null, trend: "", market: "", tpHit: null, exitPx: null, vinfo: `${now * 60}|OPEN|||`, oldVer: false };
      const gl = (pot: string, d2: string, rel: string) => `${new Array(29).fill("").join(",")},NONE,,${pot},~-1~0~0~${d2}~~0~${rel}`;
      if (arm) out.script.push({ ...base, result: "be", adx: null, pot: arm.pot, gate: gl(arm.pot, arm.pot === "SKIP" && !arm.rel ? "2.00" : "", arm.rel), reason: LIVE_FILL });
      else {
        const open = tr ? (a >= 20 && a < 25) || (a >= 26 && a <= 40) : (a >= 21 && a < 25) || a > 40;
        const why = a < 20 ? `SKIP RANGING ADX ${a.toFixed(1)}` : open && nyNow >= 480 && nyNow < 540 ? "PAUSE: NEW YORK FIRST HOUR" : open && nyNow >= 960 && nyNow < 1140 ? "PAUSE: LATE HOURS" : "";
        if (!why || g?.[0] === "BLOCK") continue;
        out.skipped.push({ ...base, result: "blocked", adx: a, pot: "SKIP", gate: "", reason: why });
      }
      add(key, { play: 0, tf, dir, type: "limit", level: e1, stop: sl });
      continue;
    }
    // Golden Break: a stop 8 pips beyond the zone SL for 4 hours from the first touch, not in a Bounce pot and not in London at the touch
    const kb = `GBRK|${id}`, lb = sl - dir * 0.8;
    if (BREAK_TFS.has(tf) && now - tM <= H4 && near(lb) && !has(kb) && reach(tM, lb, dir === 1) == null) {
      const i = closedAt(H, tM), a = H.adx[i], up = H.up[i], tr = up === dir ? 1 : -1, lh = Number(LON.format(new Date(tM * 60000)));
      const pot = a != null && ((tr === 1 && a >= 25 && a <= 40) || (tr === -1 && ((a >= 20 && a < 25) || a > 40)));
      if (a != null && up != null && !pot && !(lh >= 8 && nyMin(tM) < 480)) {
        // the marks of the gate's reason at the touch (script v1.42 fields 38-40): A against the trend, B with a weak trend outside Asia
        const nt = nyMin(tM), sess = nt >= 1095 || nt < 120 ? "ASIA" : nt < 480 ? "LONDON" : nt < 1005 ? "NEW YORK" : "PAUSE", sa = tr === -1 && a >= 25, sb = tr === 1 && a >= 20 && a < 25 && sess !== "ASIA";
        out.brk.push({ key: kb, tf, side: side(-dir), t: t0, trig: true, paperTrig: true, ny: "", lh: "", ga: sa ? "1" : "0", gb: sb ? "1" : "0", gw: a < 20 ? "SKIP RANGING" : sa ? "SKIP DONT FIGHT IT" : tr === 1 && a > 40 ? "SKIP OVEREXTENDED" : `P4 ${sb ? `NOT IN ${sess}` : "ASIA"}`, t1x: "", hs: null, ls: null, sw: "", swSrc: "", fed: false, nowWhy: "", dop: "", r2: "", why: "", entry: f3(lb), stp: f3(dir === 1 ? bottom : top),
          tp: f3(lb - dir * (Number(tf) <= 5 ? 5 : Number(tf) < 15 ? 10 : 12)), res: null, exit: "", size: "", speed: "", adx: a.toFixed(2), v100c: null, v100t: null, mfe: null, mae: null, beyond: "", sess, touch: utcM(tM), d, v1: null, zid: String(zid), e1: f3(e1), sl0: f3(sl), exitPx: "", trend: String(tr), strike: null, split: null, runE4: null, m5stop: true } as BrRow);
        add(kb, { play: 1, tf, dir: -dir, type: "stop", level: lb, stop: lb + dir * 10 });
      }
    }
    if (!RR_TFS.has(tf) || !g || g[0] === "BLOCK") continue;
    for (const play of [2, 3]) {
      const lvl = sl + dir * (play === 2 ? 1.25 : 0.75) * d, key = `${play === 2 ? "GRB" : "GRC"}|${id}`; if (!near(lvl) || has(key)) continue;
      const b = reach(tM, sl - dir * (play === 2 ? 0 : 0.5) * d, dir === 1, true); if (b == null || b - tM > RR_WIN || now - b > RR_WIN || reach(b + 1, lvl, dir === -1) != null) continue;
      const td = play === 2 ? -dir : dir; let why = "";
      if (play === 2) why = d < REB_MIN_D ? "DEPTH FLOOR" : g[0] !== "TRADE" ? `GATE SKIP: ${g[1]}` : nyNow >= 960 && nyNow < 1140 ? "PAUSE: LATE HOURS" : "";
      else why = g[0] !== "SKIP" ? "GATE TRADE" : Number(gi[14]) < 20 && Number(gi[5]) === -td && opt.dTrend !== td ? "SKIP: GOLDEN FLOW" : pulse && pulseRule(pulse.eff, pulse.drr) ? `SKIP: GOLDEN PULSE eff ${pulse.eff.toFixed(3)} range ${pulse.drr.toFixed(2)}`
        : now - b > OLD_H * 60 ? `SKIP: OLD TRIGGER ${((now - b) / 60).toFixed(1)} h` : nyNow >= 480 && nyNow < 540 ? "PAUSE: NEW YORK FIRST HOUR" : "";
      (play === 2 ? out.rb : out.rc).push({ key, tf, side: side(td), trig: t0, traded: !why, why, gate: g[0], lvl: f3(lvl), stp: f3(sl + dir * (play === 2 ? 2.25 : -0.25) * d), d: Math.round(d * 100) / 100, own: null, v: [null, null, null, null, null, null, null], mfe: null, mae: null,
        brk: utcM(b), brkU: b * 60, touch: utcM(tM), m5: false, beyond: "", ginp: g[2] ?? "", zid: String(zid), e1: f3(e1), sl0: f3(sl), strike: null, split: null, exitT: "", exitU: null, t1x: "", fl: why === "SKIP: GOLDEN FLOW", eff: pulse?.eff ?? null, drr: pulse?.drr ?? null, pu: why.startsWith("SKIP: GOLDEN PULSE"), fpSrc: "script", fed: false, nowWhy: "" } as RrRow);
      add(key, { play, tf, dir: td, type: play === 2 ? "limit" : "stop", level: lvl, stop: sl + dir * (play === 2 ? 2.25 : -0.25) * d });
    }
  }
  return out;
}
