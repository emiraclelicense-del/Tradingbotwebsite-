// 28 Dec (late entries, on PAPER): the orders that could wait at the broker BEFORE a trade triggers. The entry level of four plays is
// known in advance: Golden Bounce = the zone's E1 (limit), Golden Break = 8 pips beyond the zone SL after the first touch (stop),
// Golden Rebound = SL + 1.25 d after the break (limit, against the zone), Golden Reclaim = SL + 0.75 d after the break (stop, with it).
// Golden Breakout has none (it enters on the candle after its signal). Every level near the price is made a row "entered now" with
// what is known now (zones of zone_log, the scripts' own gate alerts, the Bounce limits the script has out, 1-minute candles); the page's
// own engine then decides on it: switches, 7% side limit and lot. Nothing here is read by a demo account.
// 29 Dec: every row carries `alone`: in the rules that look at trades entered together (Rebound 3-zone target, one signal a block) it is
// looked at as if it alone were reached now, next to the trades really there, not together with every other level that waits.
import { minutePx, type FourData } from "./four";
import { kReader, type M1 } from "./kread";
import type { BrRow, RrRow, ScriptZone } from "./engine";
import { gateMin, reads, rrWhy, type Reads } from "./rr-rows";
import { LIVE_FILL } from "../live-fill";
import { MOVING, offAt, tpSteps } from "./site-rows";
import { BREAK_TFS, closedAt, hours, lonHour, nyMin, pulseAt, pulseRule } from "./h1";

/** a zone of zone_log: [chart, id (ms), side 1 / -1, top, bottom, SL, marked, first touch, left the list, mitigated] (minutes, 0 = not yet) */
export type WZone = [tf: string, zid: number, dir: number, top: number, bottom: number, sl: number, marked: number, touched: number, out: number, mit: number];
/** the newest gate alert of a chart: "decision|reason|gate inputs" for a buy and for a sell (Golden Rebound / Reclaim) */
export type WGate = { t: number; buy: string; sell: string; nb?: number; ne?: number };
export type Waits = { at: number; zones: WZone[]; gates: Record<string, WGate>; armed: Record<string, { pot: string; rel: string }> };
export type Wait = { key: string; play: number; tf: string; dir: number; type: "limit" | "stop"; level: number; stop: number };
/** a level the page's candles have reached while its row is not there yet: the row is expected until minute `until` */
export type Due = { key: string; until: number };
export type WaitRows = { px: number; due: Due[]; list: Wait[]; script: ScriptZone[]; skipped: ScriptZone[]; brk: BrRow[]; rb: RrRow[]; rc: RrRow[]; km: Record<string, (number | string)[]> };

const RR_TFS = new Set(["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30", "60"]);
// 31 Dec: Golden Rebound of H2, H3 and H4 too. Their gate alert comes only at the candle's close and tells the gate of the candle before:
// the gate is read from the 1-minute candles, as the row the site writes itself (rr-rows.ts)
const BIG_TFS = new Set(["120", "180", "240"]);
const RR_WIN = 6900, H4 = 240, OLD_H = 72, REB_MIN_D = 4;
const isoM = (m: number) => new Date(m * 60000).toISOString().replace(".000Z", "+00:00");
const utcM = (m: number) => new Date(m * 60000).toISOString().slice(0, 19).replace("T", " ");

export const h1Of = hours, h1At = closedAt;

/** the waiting levels within `range` $ of the last price, each as a row entered at minute `nowM`; dTrend = the daily trend of Golden Flow V1 (quiet[day].t),
 *  dayOpen = the open of the trading day (d1[day][0]) */
export function waitRows(w: Waits, four: FourData | null | undefined, has: (key: string) => boolean, opt: { nowM?: number; range?: number; dTrend?: number; dayOpen?: number } = {}): WaitRows {
  const out: WaitRows = { px: NaN, due: [], list: [], script: [], skipped: [], brk: [], rb: [], rc: [], km: {} };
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
  // a Break comes within 3 minutes (the site writes it), a Bounce up to 2 minutes after its chart's candle. 29 Dec: a Rebound / Reclaim up
  // to 4: since 22 Dec its M1 - M3 rows came as late as 3:04 after the candle (8 of 133 taken Reclaims over 2 minutes), then + the feed
  const barEnd = (m: number, tf: string, wait = 2) => { const f = Math.max(1, Number(tf) || 1); return (Math.floor(m / f) + 1) * f + wait; };
  const due = (key: string, m: number, until: number) => { if (m < now && until >= now && !has(key)) out.due.push({ key, until }); };
  const t0 = isoM(now), pulse = pulseAt(px, H, now); let rd: Reads | null = null;
  for (const [tf, zid, dir, top, bottom, sl, marked, touched, gone, mit] of w.zones) {
    if (!(marked > 0) || marked > now || !Number.isFinite(sl)) continue;
    const e1 = dir === 1 ? top : bottom, d = Math.abs(e1 - sl), side = (x: number) => (x === 1 ? "buy" : "sell"), near = (v: number) => Math.abs(v - p0) <= R, id = `XAUUSD|${tf}|${zid}`, f3 = (v: number) => v.toFixed(3);
    const tM = touched > 0 && touched <= now ? touched : reach(marked, e1, dir === 1);
    const g = (w.gates[tf] ?? w.gates["60"])?.[dir === 1 ? "sell" : "buy"]?.split("|") ?? null, gi = g?.[2]?.split(",") ?? [], own = w.gates[tf] ?? w.gates["60"];
    if (tM == null) {
      // Golden Bounce: a limit at E1 while the zone is in the live list
      const key = `BGXI|${id}`; if ((gone > 0 && gone <= now) || (mit > 0 && mit <= now) || !near(e1) || has(key)) continue;
      const arm = w.armed[key], a = Number(gi[14]), tr = own ? Number((own[dir === 1 ? "buy" : "sell"].split("|")[2] ?? "").split(",")[11]) === dir : false;
      const base = { alone: true, key, tf, side: side(dir), touch: t0, entry: f3(e1), sl: f3(sl), tp: tpSteps(Number(tf), d).map((x) => f3(e1 + dir * x)).join(" / "), vres: "OPEN", strike: null, split: null, run: null, candle: utcM(now), exitT: "", guard: null, guardT: "", t1x: "", d100: false, closed: t0,
        limits: [f3(e1)], filled: null, runs: "", maxMove: null, maxAgainst: null, trend: "", market: "", tpHit: null, exitPx: null, vinfo: `${now * 60}|OPEN|||`, oldVer: false };
      const gl = (pot: string, d2: string, rel: string) => `${new Array(29).fill("").join(",")},NONE,,${pot},~-1~0~0~${d2}~~0~${rel}`;
      if (arm) out.script.push({ ...base, result: "be", adx: null, pot: arm.pot, gate: gl(arm.pot, arm.pot === "SKIP" && !arm.rel ? "2.00" : "", arm.rel), reason: LIVE_FILL });
      else {
        const open = tr ? (a >= 20 && a < 25) || (a >= 26 && a <= 40) : (a >= 21 && a < 25) || a > 40;
        const why = a < 20 ? `SKIP RANGING ADX ${a.toFixed(1)}` : open && nyNow >= 480 && nyNow < 540 ? "PAUSE: NEW YORK FIRST HOUR" : open && nyNow >= 960 && nyNow < 1140 ? "PAUSE: LATE HOURS" : "";
        if (!why || g?.[0] === "BLOCK") continue;
        // 29 Dec: moving day (E1 2 x H1 ATR or more beyond the day's open): a trade of the script itself, not a RANGING skip. The site writes no
        // row for it (site-rows.ts), so without the script's limits (its alert stopped) an order here would be a trade the page does not have
        if (a < 20 && opt.dayOpen != null && ((e1 - opt.dayOpen) * dir) / (H.atr[closedAt(H, now)] ?? NaN) > MOVING) continue;
        out.skipped.push({ ...base, result: "blocked", adx: a, pot: "SKIP", gate: "", reason: why });
      }
      add(key, { play: 0, tf, dir, type: "limit", level: e1, stop: sl });
      continue;
    }
    due(`BGXI|${id}`, tM, barEnd(tM, tf));
    // a zone that left the script's list before its first touch has no trade of any play (0 of 3,487 rows since 14 Dec)
    if (gone > 0 && gone <= tM) continue;
    // Golden Break: a stop 8 pips beyond the zone SL for 4 hours from the first touch, not in a Bounce pot and not in London at the touch
    const kb = `GBRK|${id}`, lb = sl - dir * 0.8;
    const kM = BREAK_TFS.has(tf) && now - tM <= H4 && near(lb) && !has(kb) ? reach(tM, lb, dir === 1) : -1;
    if (kM != null && kM > tM) due(kb, kM, kM + 3);
    if (kM == null && !offAt(now)) {
      const i = closedAt(H, tM), a = H.adx[i], up = H.up[i], tr = up === dir ? 1 : -1, lh = lonHour(tM);
      const pot = a != null && ((tr === 1 && a >= 25 && a <= 40) || (tr === -1 && ((a >= 20 && a < 25) || a > 40)));
      if (a != null && up != null && !pot && !(lh >= 8 && nyMin(tM) < 480)) {
        // the marks of the gate's reason at the touch (script v1.42 fields 38-40): A against the trend, B with a weak trend outside Asia
        const nt = nyMin(tM), sess = nt >= 1095 || nt < 120 ? "ASIA" : nt < 480 ? "LONDON" : nt < 1005 ? "NEW YORK" : "PAUSE", sa = tr === -1 && a >= 25, sb = tr === 1 && a >= 20 && a < 25 && sess !== "ASIA";
        out.brk.push({ alone: true, key: kb, tf, side: side(-dir), t: t0, trig: true, paperTrig: true, ny: "", lh: "", ga: sa ? "1" : "0", gb: sb ? "1" : "0", gw: a < 20 ? "SKIP RANGING" : sa ? "SKIP DONT FIGHT IT" : tr === 1 && a > 40 ? "SKIP OVEREXTENDED" : `P4 ${sb ? `NOT IN ${sess}` : "ASIA"}`, t1x: "", hs: null, ls: null, sw: "", swSrc: "", fed: false, nowWhy: "", dop: "", r2: "", why: "", entry: f3(lb), stp: f3(dir === 1 ? bottom : top),
          tp: f3(lb - dir * (Number(tf) <= 5 ? 5 : Number(tf) < 15 ? 10 : 12)), res: null, exit: "", size: "", speed: "", adx: a.toFixed(2), v100c: null, v100t: null, mfe: null, mae: null, beyond: "", sess, touch: utcM(tM), d, v1: null, zid: String(zid), e1: f3(e1), sl0: f3(sl), exitPx: "", trend: String(tr), strike: null, split: null, runE4: null, m5stop: true } as BrRow);
        add(kb, { play: 1, tf, dir: -dir, type: "stop", level: lb, stop: lb + dir * 10 });
      }
    }
    const big = BIG_TFS.has(tf); if (!big && (!RR_TFS.has(tf) || !g || g[0] === "BLOCK")) continue;
    for (const play of big ? [2] : [2, 3]) {
      const lvl = sl + dir * (play === 2 ? 1.25 : 0.75) * d, key = `${play === 2 ? "GRB" : "GRC"}|${id}`; if (!near(lvl) || has(key)) continue;
      const b = reach(tM, sl - dir * (play === 2 ? 0 : 0.5) * d, dir === 1, true); if (b == null || b - tM > RR_WIN || now - b > RR_WIN) continue;
      const r = reach(b + 1, lvl, dir === -1); if (r != null) { due(key, r, big ? gateMin(Number(tf), r) + Number(tf) + 4 : barEnd(r, tf, 4)); continue; }
      const td = play === 2 ? -dir : dir, x = big ? rrWhy((rd ??= reads(px, H)), 2, Number(tf), dir, d, b, now, opt.dTrend ?? null) : null; let why = "";
      if (big && (!x || x.dec === "BLOCK")) continue;   // too near a limit to say, or no entries now
      const [dec, reason, ginp] = x ? [x.dec, "", x.ginp] : [g![0], g![1], g![2] ?? ""];
      if (x) why = x.why;
      else if (play === 2) why = d < REB_MIN_D ? "DEPTH FLOOR" : dec !== "TRADE" ? `GATE SKIP: ${reason}` : nyNow >= 960 && nyNow < 1140 ? "PAUSE: LATE HOURS" : "";
      else why = dec !== "SKIP" ? "GATE TRADE" : Number(gi[14]) < 20 && Number(gi[5]) === -td && opt.dTrend !== td ? "SKIP: GOLDEN FLOW" : pulse && pulseRule(pulse.eff, pulse.drr) ? `SKIP: GOLDEN PULSE eff ${pulse.eff.toFixed(3)} range ${pulse.drr.toFixed(2)}`
        : now - b > OLD_H * 60 ? `SKIP: OLD TRIGGER ${((now - b) / 60).toFixed(1)} h` : nyNow >= 480 && nyNow < 540 ? "PAUSE: NEW YORK FIRST HOUR" : "";
      // m5 as the scripts write it: a Reclaim of M1 - M6 has the M5-close stop $10 against ($20 on touch) and the $7 target, not the zone's
      (play === 2 ? out.rb : out.rc).push({ alone: true, key, tf, side: side(td), trig: t0, traded: !why, why, gate: dec, lvl: f3(lvl), stp: f3(sl + dir * (play === 2 ? 2.25 : -0.25) * d), d: Math.round(d * 100) / 100, own: null, v: [null, null, null, null, null, null, null], mfe: null, mae: null,
        brk: utcM(b), brkU: b * 60, touch: utcM(tM), m5: play === 3 && Number(tf) <= 6, beyond: "", ginp, zid: String(zid), e1: f3(e1), sl0: f3(sl), strike: null, split: null, exitT: "", exitU: null, t1x: "", fl: why === "SKIP: GOLDEN FLOW", eff: pulse?.eff ?? null, drr: pulse?.drr ?? null, pu: why.startsWith("SKIP: GOLDEN PULSE"), fpSrc: "script", fed: false, nowWhy: "" } as RrRow);
      add(key, { play, tf, dir: td, type: play === 2 ? "limit" : "stop", level: lvl, stop: sl + dir * (play === 2 ? 2.25 : -0.25) * d });
    }
  }
  return out;
}
