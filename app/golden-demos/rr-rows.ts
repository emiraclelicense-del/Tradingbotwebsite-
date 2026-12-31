// 29 Dec (late entries): the Golden Rebound and Golden Reclaim rows the site writes itself, in the minute their level is reached. The
// scripts send them only when their chart's candle closes (M10 up to 9 minutes, M15 14, M20 19 after the entry): too late for the
// demo accounts, which take no trade more than 5 minutes after the page's entry. Same rules as Golden_Rebound.pine / Golden_Reclaim.pine:
// a touched zone, the break of its SL (Reclaim: half a zone beyond it), the way back to SL + 1.25 d (Reclaim 0.75 d), then the gate
// from the closed M15, M30 and H1 candles and the script's own skips. Written in the script's own layout with from_history = false: the
// script's row of the same key replaces it. A reading so near its limit that the script may decide otherwise is left to the script.
import { closedAt, hours, nyMin, pulseAt, pulseRule, type H1, type Px } from "./h1";
import { offAt, type SiteRow } from "./site-rows";
import type { WZone } from "./waiting";
import { tradingDayOf, tradingDayStart } from "../trading-day";

// 31 Dec: Golden Rebound of H2, H3 and H4 too (the script's row came up to 4 hours after the entry); Golden Reclaim stays M1 - H1
const TFS = new Set(["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30", "60", "120", "180", "240"]), WIN = 6900, MIN_D = 4, OLD_H = 72;

type Bars = { k: number[]; h: number[]; l: number[]; c: number[] };
/** the closed candles of n minutes (k = start / n); the last one only when its last minute is there */
function bars(px: Px, n: number): Bars {
  const k: number[] = [], h: number[] = [], l: number[] = [], c: number[] = []; let last = -1;
  for (let i = 0; i < px.c.length; i++) {
    if (Number.isNaN(px.c[i])) continue;
    const q = Math.floor((px.pb + i) / n), j = k.length - 1; last = px.pb + i;
    if (k[j] !== q) { k.push(q); h.push(px.h[i]); l.push(px.l[i]); c.push(px.c[i]); } else { if (px.h[i] > h[j]) h[j] = px.h[i]; if (px.l[i] < l[j]) l[j] = px.l[i]; c[j] = px.c[i]; }
  }
  return { k, h, l, c };
}
const ema = (c: number[], n: number) => { const o: number[] = []; let e = c[0]; for (const x of c) { e += (2 / (n + 1)) * (x - e); o.push(e); } return o; };
const atr = (b: Bars, n: number) => { const o: number[] = []; let a = 0; b.c.forEach((_, i) => { const t = i ? Math.max(b.h[i] - b.l[i], Math.abs(b.h[i] - b.c[i - 1]), Math.abs(b.l[i] - b.c[i - 1])) : b.h[i] - b.l[i]; a += i < n ? t / n : (t - a) / n; o.push(a); }); return o; };
/** structureDirection: 1 / -1 once a close has passed the last swing high / low of 3 candles each side */
function structure(b: Bars, n = 3): number[] {
  const o: number[] = []; let up = NaN, dn = NaN, d = 0;
  for (let i = 0; i < b.c.length; i++) {
    const p = i - n;
    if (p >= n) {
      let hi = true, lo = true;
      for (let j = p - n; j <= p + n; j++) { if (j === p) continue; if (j < p ? b.h[j] > b.h[p] : b.h[j] >= b.h[p]) hi = false; if (j < p ? b.l[j] < b.l[p] : b.l[j] <= b.l[p]) lo = false; }
      if (hi) up = b.h[p]; if (lo) dn = b.l[p];
    }
    if (b.c[i] > up) { up = NaN; d = 1; } else if (b.c[i] < dn) { dn = NaN; d = -1; }
    o.push(d);
  }
  return o;
}
export type Reads = { px: Px; H: H1; b60: Bars; base: number[]; gap: number[]; g50: number[]; f60: number[]; s60: number[]; b30: Bars; s30: number[]; e30: number[]; b15: Bars; f15: number[] };
/** the closed M15, M30 and H1 candles of the 1-minute candles with the gate's readings */
export function reads(px: Px, H: H1 = hours(px)): Reads {
  const b60 = bars(px, 60), b30 = bars(px, 30), b15 = bars(px, 15), sg = (a: number[], b: number[]) => a.map((x, i) => Math.sign(x - b[i]));
  const f = ema(b60.c, 50), s = ema(b60.c, 200), a14 = atr(b60, 14), a50 = atr(b60, 50);
  return { px, H, b60, base: f.map((x, i) => (x > s[i] ? 1 : -1)), gap: f.map((x, i) => Math.abs(x - s[i]) / a14[i]), g50: f.map((x, i) => Math.abs(x - s[i]) / a50[i]), f60: sg(ema(b60.c, 5), ema(b60.c, 13)), s60: structure(b60),
    b30, s30: structure(b30), e30: sg(ema(b30.c, 9), ema(b30.c, 21)), b15, f15: sg(ema(b15.c, 5), ema(b15.c, 13)) };
}
/** the last candle of n minutes closed at minute m */
const at = (b: Bars, n: number, m: number) => { const q = Math.floor(m / n) - 1; let x = 0, y = b.k.length; while (x < y) { const z = (x + y) >> 1; if (b.k[z] <= q) x = z + 1; else y = z; } return x - 1; };

const f2 = (v: number) => (Math.round((v + 1e-9) * 100) / 100).toFixed(2);
type G = { base: number; gap: number; g50: number; m30s: number; h1s: number; m15f: number; h1f: number; m30e: number; adx: number };
const readAt = (R: Reads, tf: number, m: number): G | null => {
  const i = at(R.b60, 60, m), j = at(R.b30, 30, m), k = at(R.b15, 15, m), a = R.H.adx[closedAt(R.H, m)]; if (i < 200 || j < 50 || k < 50 || a == null) return null;
  return { base: R.base[i], gap: R.gap[i], g50: R.g50[i], m30s: R.s30[j], h1s: R.s60[i], m15f: R.f15[k], h1f: R.f60[i], m30e: R.e30[j], adx: a };
};
/** Golden Gate v2.2 for a trade on side rd (rrGate): decision, reason, inputs */
function gate(g: G, tf: number, rd: number, sess: number): [string, string, string] {
  const hi = tf >= 10, low = tf <= 6, m10 = tf === 10, fast = g.m15f === 1 && g.h1f === 1 ? 1 : g.m15f === -1 && g.h1f === -1 ? -1 : 0, b = g.base;
  const hr = !hi ? "" : g.gap < (m10 ? 1 : 1.25) && g.m30s === -b && g.h1s === -b ? "HI_STRUCT" : g.gap < (m10 ? 1 : 1.25) && rd === -b ? "HI_BREAK" : g.gap < (m10 ? 2 : 1.5) && g.m30s === -b && fast === -b ? "HI_EARLY" : "";
  const lt = low && g.m30s === -b && g.m15f === -b && g.gap < 1.25 && g.adx >= 30 && g.adx <= 40;
  const ls = !low || lt ? "" : g.g50 < 1.5 && fast !== 0 && rd === -fast ? "LO_SKIP_G3" : g.gap < 1 && g.m30e === -b && rd === b ? "LO_SKIP_G1" : "";
  const tu = hr || lt ? -b : b, tw = tu === rd ? 1 : -1, a = g.adx;
  const p = tw === 1 && a >= 26 && a <= 40 ? 1 : tw === -1 && a >= 21 && a < 25 ? 2 : tw === -1 && a > 40 ? 3 : tw === 1 && a >= 20 && a < 25 ? 4 : 0, P = p ? `P${p}` : "SKIP", S = sess === 1 ? "ASIA" : sess === 2 ? "LONDON" : sess === 3 ? "NEW YORK" : "PAUSE";
  // the pots of each session: Asia all, London P1 - P3, New York P1 - P3 (P4 only in Asia)
  const why = sess === 0 ? "SESSION PAUSE" : p === 0 ? "SKIP (pot closed)" : p === 4 && sess !== 1 ? `${P} NOT IN ${S}` : ls;
  return [sess === 0 ? "BLOCK" : why ? "SKIP" : "TRADE", why, [b, f2(g.gap), f2(g.g50), g.m30s, g.h1s, g.m15f, g.h1f, fast, g.m30e, rd, hr || (lt ? "LO_TURN" : ls || "NONE"), tu, P, S, (Math.round(a * 10 + 1e-7) / 10).toFixed(1)].join(",")];
}
/** sessOf of the scripts: 1 Asia, 2 London, 3 New York, 0 pause (also the first hour after a gap of more than 3 hours) */
function sessAt(px: Px, tf: number, m: number): number {
  const n = nyMin(m), w = new Date(m * 60000 - 5 * 3600000).getUTCDay();
  const q = (x: number) => { const i = x - px.pb; return i >= 0 && i < px.c.length && !Number.isNaN(px.c[i]); };
  // the last gap: look back an hour and one candle for its end
  for (let x = m; x > m - 60 - tf; x--) if (q(x) && !q(x - 1)) { let y = x - 1; while (y > x - 181 && !q(y)) y--; if (x - y > 180 && m < Math.floor(x / tf) * tf + 60) return 0; }
  const eve = (w === 0 && n >= 1140) || (w >= 1 && w <= 4 && n >= 1095), day = w >= 1 && w <= 5 && n < 1005;
  return eve ? 1 : !day ? 0 : n < 120 ? 1 : n < 480 ? 2 : 3;
}

const isoM = (m: number) => new Date(m * 60000).toISOString(), f3 = (v: number) => v.toFixed(3);
/** the minute whose closed candles the script's gate reads: H2, H3 and H4 charts read them once, at the start of their own candle (those start
 *  at 17:00 New York, the trading day's start); up to H1 the minute itself */
export const gateMin = (tf: number, m: number) => { if (tf <= 60) return m; const d = Math.floor(tradingDayStart(tradingDayOf(m * 60000)) / 60000); return d + Math.floor((m - d) / tf) * tf; };
/** why the script takes no trade ("" = it does), with everything the row carries; null = too near a limit to say */
export function rrWhy(R: Reads, play: 2 | 3, tf: number, zdir: number, d: number, brk: number, m: number, dTrend: number | null): { why: string; dec: string; ginp: string; fl: boolean; eff: number | null; drr: number | null; pu: boolean } | null {
  const g = readAt(R, tf, gateMin(tf, m)); if (!g) return null;
  const sess = sessAt(R.px, tf, m), n = nyMin(m), td = play === 2 ? -zdir : zdir, pulse = play === 3 ? pulseAt(R.px, R.H, m) : null, old = Math.round((m - brk) / 6) / 10; if (play === 3 && !pulse) return null;
  const one = (x: G, e: number, r: number) => {
    const [dec, gw, ginp] = gate(x, tf, -zdir, sess), fl = Number((Math.round(x.adx * 10 + 1e-7) / 10).toFixed(1)) < 20 && x.m15f === -td, pu = play === 3 && pulseRule(e, r);
    let why = dec === "BLOCK" ? "BLOCKED TIME" : play === 2 && d < MIN_D ? "DEPTH FLOOR" : play === 2 && dec !== "TRADE" ? `GATE SKIP: ${gw}` : play === 3 && dec !== "SKIP" ? "GATE TRADE" : "";
    if (!why && play === 2 && n >= 960 && n < 1140) why = "PAUSE: LATE HOURS";
    if (!why && play === 3) why = fl && dTrend !== td ? (dTrend == null ? "?" : "SKIP: GOLDEN FLOW") : pu ? `SKIP: GOLDEN PULSE eff ${e.toFixed(3)} range ${r.toFixed(2)}` : old > OLD_H ? `SKIP: OLD TRIGGER ${old.toFixed(1)} h` : n >= 480 && n < 540 ? "PAUSE: NEW YORK FIRST HOUR" : "";
    return { why, dec, ginp, fl, eff: pulse?.eff ?? null, drr: pulse?.drr ?? null, pu };
  };
  const mid = one(g, pulse?.eff ?? 1, pulse?.drr ?? 3), kind = (x: { why: string; dec: string }) => `${x.dec}|${x.why.replace(/ (eff|TRIGGER) .*/, "")}`;
  if (mid.why === "?") return null;
  for (const s of [-1, 1]) for (const x of [one({ ...g, adx: g.adx + s * 0.06 }, pulse?.eff ?? 1, pulse?.drr ?? 3), one({ ...g, gap: g.gap + s * 0.02, g50: g.g50 + s * 0.02 }, pulse?.eff ?? 1, pulse?.drr ?? 3), one(g, (pulse?.eff ?? 1) + s * 0.002, pulse?.drr ?? 3), one(g, pulse?.eff ?? 1, (pulse?.drr ?? 3) + s * 0.02)]) if (kind(x) !== kind(mid)) return null;
  return mid;
}

/** per zone: searched up to minute `to`, first touch, breaks and level minutes of Rebound and Reclaim (-1 = never) */
export type RrState = { to: number; touch: number; brk: [number, number]; trig: [number, number] };
/** the rows whose level was reached in the minutes [from, to) */
export function rrRows(px: Px, zones: WZone[], from: number, to: number, dTrend: (m: number) => number | null, known: Map<string, RrState> = new Map(), R0?: Reads): SiteRow[] {
  const out: SiteRow[] = []; let R = R0 ?? null;
  const first = (a: number, v: number, down: boolean) => { for (let m = Math.max(a, px.pb); m < to; m++) { const i = m - px.pb; if (i >= px.c.length) return 0; if (Number.isNaN(px.c[i])) continue; if (down ? px.l[i] <= v : px.h[i] >= v) return m; } return 0; };
  // 1-minute candles in [a, b): the scripts count candles, not minutes
  const count = (a: number, b: number) => { if (b - a <= WIN) return b - a; let n = 0; for (let m = Math.max(a, px.pb); m < b; m++) if (!Number.isNaN(px.c[m - px.pb])) n++; return n; };
  for (const [tf, zid, dir, top, bottom, sl, marked, , gone] of zones) {
    if (!TFS.has(tf) || !(marked > 0) || marked >= to || !Number.isFinite(sl)) continue;
    const id = `${tf}|${zid}`, e1 = dir === 1 ? top : bottom, d = Math.abs(e1 - sl), s = known.get(id) ?? { to: marked, touch: 0, brk: [0, 0], trig: [0, 0] } as RrState, a = s.touch ? s.to - 5 : Math.max(marked, s.to - 5);
    known.set(id, s);
    if (!s.touch) s.touch = first(a, e1, dir === 1);
    if (s.touch > 0 && gone > 0 && gone <= s.touch) s.touch = -1;   // left the script's list before its first touch: no trade
    if (s.touch > 0) for (const p of Number(tf) > 60 ? [0] as const : [0, 1] as const) {
      const lvl = sl + dir * (p ? 0.75 : 1.25) * d;
      if (!s.brk[p]) { const m = first(Math.max(s.touch, a), sl - dir * (p ? 0.5 : 0) * d, dir === 1); if (m) s.brk[p] = count(s.touch, m) >= WIN ? -1 : m; }
      if (s.brk[p] > 0 && !s.trig[p]) { const m = first(Math.max(s.brk[p] + 1, a), lvl, dir === -1); if (m) s.trig[p] = count(s.brk[p] + 1, m) >= WIN ? -1 : m; }
      const m = s.trig[p]; if (!(m >= from && m < to)) continue;
      const play = p ? 3 : 2, n = nyMin(m); if (offAt(m) && n >= 450 && n < 540) continue;   // the US jobs report: the script decides
      const w = rrWhy((R ??= reads(px)), play, Number(tf), dir, d, s.brk[p], m, dTrend(m)); if (!w) continue;
      const td = p ? dir : -dir, i = m - px.pb, c = px.c[i], stp = sl + dir * (p ? -0.25 : 2.25) * d, m5 = p && Number(tf) <= 6, o1 = isoM(m);
      const adv = p ? c : td === 1 ? px.l[i] : px.h[i], fav = Math.max(0, (c - lvl) * td), ag = Math.max(0, (lvl - adv) * td);
      const v = [m * 60, play - 1, td, zid, f3(e1), f3(sl), f2(d), f3(lvl), f3(stp), w.why ? 0 : 1, w.why, w.dec, "", "", "", "", "", "", "", "", f2(fav), f2(ag), s.brk[p] * 60, s.touch * 60, m5 ? 1 : 0, "", w.ginp, "", "", "",
        p ? (w.fl ? 1 : 0) : "", p && w.eff != null ? w.eff.toFixed(4) : "", p && w.drr != null ? w.drr.toFixed(3) : "", p ? (w.pu ? 1 : 0) : "", ""].join("|");
      out.push({ key: `${p ? "GRC" : "GRB"}|XAUUSD|${tf}|${zid}`, symbol: "XAUUSD", tf, side: td === 1 ? "buy" : "sell", closed_at: o1, opened_at: o1, result: w.why ? "blocked" : "be", best_run: null, runs: null, entry: f3(lvl), stop_loss: f3(stp), take_profit: null, tp_hit: null, filled: null,
        max_move: Number(f2(fav)), max_against: Number(f2(ag)), trend: null, market: null, adx: null, pot: null, reason: w.why || null, gate_info: w.ginp, virtual_info: v, from_history: false });
    }
    s.to = to;
  }
  return out;
}
