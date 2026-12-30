// 30 Dec (backup of the Golden Bounce alerts): what Golden_Bounce.pine does with its limits, worked out by the site from the zones of
// zone_log and the 1-minute candles alone: the gate (GG v2.2, EXTENDED), the pots and sessions, the pauses, Rule 1, the moving day,
// Release B / C, and which one zone of a chart has the limits (one setup at a time, the closest allowed one, chosen at every candle close).
// Used only for a chart whose Golden Bounce alert is silent (app/site-rows-db.ts); a running alert always decides itself.
import { tradingDayOf, tradingDayStart } from "../trading-day";
import { closedAt, h4Gap, hours, nyMin, type H1, type Px } from "./h1";
import { LIVE_FILL } from "../live-fill";
import { tpSteps, type SiteRow } from "./site-rows";
import type { WGate, WZone } from "./waiting";

type Bars = { s: number[]; h: number[]; l: number[]; c: number[] };
function bars(px: Px, f: number): Bars {
  const b: Bars = { s: [], h: [], l: [], c: [] };
  for (let i = 0; i < px.c.length; i++) {
    if (Number.isNaN(px.c[i])) continue;
    const k = Math.floor((px.pb + i) / f), j = b.s.length - 1;
    if (b.s[j] !== k) { b.s.push(k); b.h.push(px.h[i]); b.l.push(px.l[i]); b.c.push(px.c[i]); } else { b.h[j] = Math.max(b.h[j], px.h[i]); b.l[j] = Math.min(b.l[j], px.l[i]); b.c[j] = px.c[i]; }
  }
  return b;
}
const ema = (c: number[], n: number) => { let e = c[0]; return c.map((x) => (e += (2 / (n + 1)) * (x - e))); };
const rmaTr = (b: Bars, n: number) => { let a = 0; return b.c.map((_, i) => { const t = i ? Math.max(b.h[i] - b.l[i], Math.abs(b.h[i] - b.c[i - 1]), Math.abs(b.l[i] - b.c[i - 1])) : b.h[i] - b.l[i]; a += i < n ? t / n : (t - a) / n; return a; }); };
/** the script's structureDirection(): a close through the last 3 / 3 swing turns it */
function structure(b: Bars): number[] {
  let H = NaN, L = NaN, d = 0; const n = 3, out: number[] = [];
  for (let i = 0; i < b.c.length; i++) {
    const p = i - n;
    if (p >= n) {
      let hi = true, lo = true;
      for (let k = 1; k <= n; k++) { if (b.h[p - k] > b.h[p] || b.h[p + k] >= b.h[p]) hi = false; if (b.l[p - k] < b.l[p] || b.l[p + k] <= b.l[p]) lo = false; }
      if (hi) H = b.h[p]; if (lo) L = b.l[p];
    }
    if (b.c[i] > H) { H = NaN; d = 1; } else if (b.c[i] < L) { L = NaN; d = -1; }
    out.push(d);
  }
  return out;
}
const at = (s: number[], k: number) => { let a = 0, b = s.length; while (a < b) { const x = (a + b) >> 1; if (s[x] <= k) a = x + 1; else b = x; } return a - 1; };

export type Market = { base: number; gap: number; gap50: number; m30s: number; h1s: number; m15f: number; h1f: number; m30e: number; adx: number; atr: number; zb: number };
export type GateData = { px: Px; H: H1; read: (m: number) => Market | null; shock: (m: number) => boolean; dayOpen: (m: number) => number; h4: (m: number) => number; h4adx: (m: number) => number };
/** everything the gate reads, by minute: always the last closed H1 / M30 / M15 candle; zones = all of them (the zone-break event) */
export function gateData(px: Px, zones: WZone[], from: number, H: H1 = hours(px)): GateData {
  const b60 = bars(px, 60), b30 = bars(px, 30), b15 = bars(px, 15), e50 = ema(b60.c, 50), e200 = ema(b60.c, 200), a14 = rmaTr(b60, 14), a50 = rmaTr(b60, 50), s60 = structure(b60), s30 = structure(b30);
  const f60a = ema(b60.c, 5), f60b = ema(b60.c, 13), f15a = ema(b15.c, 5), f15b = ema(b15.c, 13), e30a = ema(b30.c, 9), e30b = ema(b30.c, 21);
  // zone-break events: an M30 - H4 zone touched, then at its SL within 72 hours; valid 8 hours, the newest counts
  const ev: [number, number][] = [];
  for (const [tf, , dir, top, bottom, sl, marked, touched, gone] of zones) {
    if (Number(tf) < 30) continue; const e1 = dir === 1 ? top : bottom; let t = touched > 0 ? touched : 0;
    if (gone > 0 && (!t || gone < t)) continue;
    for (let m = Math.max(t || marked, px.pb); m < px.pb + px.c.length; m++) {
      const i = m - px.pb; if (Number.isNaN(px.c[i])) continue; if (!t && (dir === 1 ? px.l[i] <= e1 : px.h[i] >= e1)) t = m; if (t && m > t + 4320) break;
      if (t && (dir === 1 ? px.l[i] <= sl : px.h[i] >= sl)) { ev.push([m, -dir]); break; }
    }
  }
  ev.sort((p, q) => p[0] - q[0]);
  // H4 ADX (14, Wilder) of the UTC 4-hour bars 00 / 04 / 08 ..., the script's h4AdxUtc(): sums, the first ADX = the mean of 14 DX
  const b4 = bars(px, 240), a4: number[] = []; { let st = 0, sp = 0, sm = 0, a = NaN, dx = 0, k = 0; for (let i = 0; i < b4.c.length; i++) { if (i) { const tr = Math.max(b4.h[i] - b4.l[i], Math.abs(b4.h[i] - b4.c[i - 1]), Math.abs(b4.l[i] - b4.c[i - 1])), u = b4.h[i] - b4.h[i - 1], d = b4.l[i - 1] - b4.l[i], p = u > d && u > 0 ? u : 0, q = d > u && d > 0 ? d : 0; if (i <= 14) { st += tr; sp += p; sm += q; } else { st += tr - st / 14; sp += p - sp / 14; sm += q - sm / 14; }
    if (i >= 14 && st > 0) { const v = sp + sm > 0 ? (100 * Math.abs(sp - sm)) / (sp + sm) : 0; if (Number.isNaN(a)) { dx += v; if (++k === 14) a = dx / 14; } else a = (a * 13 + v) / 14; } } a4.push(a); } }
  // price shock: a 1-minute candle over 8 x the mean range of the 240 before it, and over 80 cents
  const shocks: number[] = []; { const q: number[] = []; let sum = 0; for (let i = Math.max(0, from - 2880 - px.pb); i < px.c.length; i++) { if (Number.isNaN(px.c[i])) continue; const r = px.h[i] - px.l[i]; if (q.length === 240 && r > (8 * sum) / 240 && r > 0.8) shocks.push(px.pb + i + 1); q.push(r); sum += r; if (q.length > 240) sum -= q.shift()!; } }
  const memo = new Map<number, Market | null>(), opens = new Map<string, number>(), h4s = new Map<number, number>(), sg = Math.sign;
  return {
    px, H,
    read: (m) => {
      const k = Math.floor(m / 15); let v = memo.get(k);
      if (v === undefined) {
        const i = at(b60.s, Math.floor(m / 60) - 1), j = at(b30.s, Math.floor(m / 30) - 1), q = at(b15.s, k - 1), h = closedAt(H, m);
        v = i < 210 || H.adx[h] == null || H.atr[h] == null ? null : { base: e50[i] > e200[i] ? 1 : -1, gap: Math.abs(e50[i] - e200[i]) / a14[i], gap50: Math.abs(e50[i] - e200[i]) / a50[i], m30s: s30[j], h1s: s60[i], m15f: sg(f15a[q] - f15b[q]), h1f: sg(f60a[i] - f60b[i]), m30e: sg(e30a[j] - e30b[j]), adx: H.adx[h]!, atr: H.atr[h]!, zb: 0 };
        memo.set(k, v);
      }
      if (!v) return v; let zb = 0; for (let x = ev.length - 1; x >= 0; x--) if (ev[x][0] < m) { zb = m - ev[x][0] <= 480 ? ev[x][1] : 0; break; }
      return { ...v, zb };
    },
    shock: (m) => shocks.some((t) => m >= t && m < t + 30),
    dayOpen: (m) => { const d = tradingDayOf(m * 60000); let o = opens.get(d); if (o == null) { o = NaN; for (let k = Math.floor(tradingDayStart(d) / 60000); k <= m; k++) { const i = k - px.pb; if (i >= 0 && i < px.c.length && !Number.isNaN(px.c[i])) { o = px.o ? px.o[i] : NaN; break; } } if (!Number.isNaN(o)) opens.set(d, o); } return o; },
    h4adx: (m) => a4[at(b4.s, Math.floor(m / 240) - 1)] ?? NaN,
    h4: (m) => { const k = Math.floor((m + 120) / 240); let v = h4s.get(k); if (v == null) { v = h4Gap(px, m); h4s.set(k, v); } return v; },
  };
}

/** 1 Asia, 2 London, 3 New York, 0 pause (Golden_Bounce.pine sessOf; the first hour after a market gap of 3 hours or more is a pause too) */
function sessAt(px: Px, m: number, tf: number): number {
  const n = nyMin(m), w = new Date((m - 300) * 60000).getUTCDay();
  const eve = (w === 0 && n >= 1140) || (w >= 1 && w <= 4 && n >= 1095), day = w >= 1 && w <= 5 && n < 1005;
  if (!eve && !day) return 0;
  // the last hole of over 3 hours that ended less than an hour ago
  let hole = 0, first = m; for (let k = m - 1; k >= m - 60 - tf - 181; k--) { const i = k - px.pb, none = !(i >= 0 && i < px.c.length) || Number.isNaN(px.c[i]); if (none) { if (++hole > 180) return m < Math.floor(first / tf) * tf + 60 ? 0 : eve ? 1 : n < 120 ? 1 : n < 480 ? 2 : 3; } else { if (m - k > 60 + tf) break; hole = 0; first = k; } }
  return eve ? 1 : n < 120 ? 1 : n < 480 ? 2 : 3;
}
const SESS: Record<number, number[]> = { 1: [1, 2, 3, 4], 2: [1, 2, 3], 3: [1, 2, 3] };
export type Say = { ok: boolean; pot: number; rel: string; moving: boolean; why: string; edge: boolean; rule: string; trend: number; adx: number };
/** may a zone of this chart and side with E1 e1 have its limits at minute m (gateWhyAt, r4Ok, relTag of the script); edge = a reading lies at a limit */
export function mayTrade(G: GateData, tf: number, dir: number, e1: number, m: number): Say {
  const q = G.read(m), no = (why: string, x: Partial<Say> = {}): Say => ({ ok: false, pot: 0, rel: "", moving: false, why, edge: false, rule: "NONE", trend: 0, adx: q?.adx ?? NaN, ...x });
  if (!q) return no("NO H1 DATA", { edge: true });
  const { base: B, gap: g, gap50: g5, adx: a } = q, m10 = tf === 10, fast = q.m15f === 1 && q.h1f === 1 ? 1 : q.m15f === -1 && q.h1f === -1 ? -1 : 0, near = (x: number, v: number, by: number) => Math.abs(x - v) < by;
  let rule = "", edge = false;
  if (tf >= 10) {
    const st = m10 ? 1 : 1.25, ea = m10 ? 2 : 1.5, sf = q.m30s === -B && q.h1s === -B, ef = q.m30s === -B && fast === -B;
    if (g < st && sf) rule = "HI_STRUCT"; else if (g < st && q.zb === -B) rule = "HI_BREAK"; else if (g < ea && ef) rule = "HI_EARLY";
    edge = ((sf || q.zb === -B) && near(g, st, 0.06)) || (ef && near(g, ea, 0.06));
  }
  const lt = tf <= 6 && q.m30s === -B && q.m15f === -B && g < 1.25 && a >= 30 && a <= 40, tu = rule || lt ? -B : B;
  let low = ""; if (tf <= 6 && !lt) low = g5 < 1.5 && fast !== 0 && dir === -fast ? "LO_SKIP_G3 (FAST)" : g < 1 && q.m30e === -B && dir === B ? "LO_SKIP_G1 (EMA921)" : "";
  if (tf <= 6) edge ||= (near(g5, 1.5, 0.03) && fast !== 0 && dir === -fast) || (near(g, 1, 0.03) && q.m30e === -B && dir === B);
  const t = tu === dir ? 1 : -1, pot = t === 1 ? (a >= 26 && a <= 40 ? 1 : a >= 20 && a < 25 ? 4 : 0) : a >= 21 && a < 25 ? 2 : a > 40 ? 3 : 0;
  edge ||= (t === 1 ? [20, 25, 26, 40] : [20, 21, 25, 40]).some((x) => near(a, x, 0.06));
  const n = nyMin(m), ss = sessAt(G.px, m, tf), shock = G.shock(m), d = new Date((m - 300) * 60000), nfp = d.getUTCDay() === 5 && d.getUTCDate() <= 7 && n >= 450 && n < 540;
  const pause = n >= 480 && n < 540 ? "PAUSE: NEW YORK FIRST HOUR" : n >= 960 && n < 1140 ? "PAUSE: LATE HOURS" : "", gap = t === 1 && d.getUTCDay() === 0 && n >= 1140 && n < 1320 ? G.h4(m) : 0, r1 = gap * dir < 0;
  const x = { edge: edge || (gap !== 0 && Math.abs(gap) < 1), rule: rule || (lt ? "LO_TURN" : low ? low.slice(0, 10) : "NONE"), trend: t, pot };
  const why = !pot ? (a < 20 ? "RANGING" : "POT CLOSED") : !ss ? "SESSION PAUSE" : !SESS[ss].includes(pot) ? `P${pot} NOT IN SESSION` : low || (shock || nfp ? "NEWS PAUSE" : "") || (r1 ? "MONDAY START" : "") || pause;
  if (!why) return { ...no("", x), ok: true };
  if (a < 20 && ss && !shock && !nfp && !low && !r1 && !pause) {
    const o = G.dayOpen(m), dist = ((e1 - o) * dir) / q.atr;
    if (dist >= 2) return { ...no("", x), ok: true, moving: true, edge: x.edge || dist < 2.02 };
    if (Number.isNaN(dist) || dist > 1.98) x.edge = true;
    if (tf >= 20 && new Date(m * 60000).getUTCHours() < 13) return { ...no("", x), ok: true, rel: "B" };
    const h4 = tf === 20 || tf === 30 ? G.h4adx(m) : NaN; if (h4 < 20) return { ...no("", x), ok: true, rel: "C", edge: x.edge || h4 > 19.8 };
    if (h4 < 20.2) x.edge = true;
  }
  return no(why, x);
}

export type OwnFill = { zone: WZone; m: number; say: Say; since: number; end: number };
export type OwnTouch = { zone: WZone; m: number; why: string };
/** one chart from the start of the trading day to minute `to`: the zones that got a fill, and the touched ones that had no limits.
 *  has = true the script's own running trade / limits are not known here: the sim keeps its own */
export function bounceDay(G: GateData, zones: WZone[], tf: number, start: number, to: number, seen?: (m: number, z: WZone) => void): { fills: OwnFill[]; touches: OwnTouch[]; pending: { zone: WZone; since: number } | null } {
  const { px } = G, L = (i: number) => px.l[i], Hh = (i: number) => px.h[i], n = px.c.length;
  type S = { z: WZone; e1: number; dir: number; first: number; used: boolean };
  const list: S[] = [];
  for (const z of zones) { if (Number(z[0]) !== tf || z[6] >= to || (z[8] > 0 && z[8] <= start) || (z[9] > 0 && z[9] < start)) continue;
    const dir = z[2], e1 = dir === 1 ? z[3] : z[4]; let first = Infinity; for (let m = Math.max(z[6], px.pb); m < to; m++) { const i = m - px.pb; if (i < n && (dir === 1 ? L(i) <= e1 : Hh(i) >= e1)) { first = m; break; } }
    if (first >= start) list.push({ z, e1, dir, first, used: false }); }
  const fills: OwnFill[] = [], touches: OwnTouch[] = [];
  let pend: S | null = null, since = 0, run: { s: S; stop: number; hit: number; tps: number[]; fill: OwnFill } | null = null, last = NaN;
  for (let T = Math.floor(start / tf) * tf; T < to; T += tf) {
    let had = false;
    for (let m = T; m < Math.min(T + tf, to); m++) {
      const i = m - px.pb; if (!(i >= 0 && i < n) || Number.isNaN(px.c[i])) continue; had = true; last = px.c[i];
      let filled = false;
      if (pend && !run) {
        const say = mayTrade(G, tf, pend.dir, pend.e1, m);
        if (!say.ok) pend = null;
        else if (pend.first === m) { const f: OwnFill = { zone: pend.z, m, say, since, end: 0 }; fills.push(f); pend.used = true; run = { s: pend, stop: pend.z[5], hit: 0, tps: tpSteps(tf, Math.abs(pend.e1 - pend.z[5])).map((x) => pend!.e1 + pend!.dir * x), fill: f }; pend = null; filled = true; }
      }
      if (run && !run.fill.end) {
        const d = run.s.dir, bad = d === 1 ? L(i) : Hh(i), good = d === 1 ? Hh(i) : L(i);
        if ((bad - run.stop) * d <= 0) run.fill.end = m + 1;
        else if (!filled) { while (run.hit < run.tps.length && (good - run.tps[run.hit]) * d >= 0) { run.hit++; if (run.hit === 1) run.stop = run.s.e1 + d; else run.stop = run.tps[run.hit - 2]; } if (run.hit >= run.tps.length) run.fill.end = m + 1; }
        if (nyMin(m + 1) === 1005 && !run.fill.end) run.fill.end = m + 1;
      }
      for (const s of list) if (s.first === m && !s.used && s.z[6] <= T && !(s.z[8] > 0 && s.z[8] <= T)) { s.used = true; touches.push({ zone: s.z, m, why: mayTrade(G, tf, s.dir, s.e1, m).why || (run ? "ANOTHER TRADE RUNNING" : "ANOTHER OB HAD THE LIMITS") }); }
    }
    if (!had || T + tf > to) continue;
    // the close of the candle: the trade that ended is gone, the limits go to the closest zone that may have them
    const e = T + tf; if (run?.fill.end) run = null; if (run) continue;
    if (pend && ((pend.z[8] > 0 && pend.z[8] <= e) || !mayTrade(G, tf, pend.dir, pend.e1, e).ok)) pend = null;
    let best: S | null = null, bd = Infinity;
    for (let k = list.length - 1; k >= 0; k--) { const s = list[k]; if (s.used || s.first < e || s.z[6] > e || (s.z[8] > 0 && s.z[8] <= e) || (s.z[9] > 0 && s.z[9] < e)) continue; const x = Math.abs(last - s.e1); if (x < bd && mayTrade(G, tf, s.dir, s.e1, e).ok) { best = s; bd = x; } }
    if (best && (!pend || bd < Math.abs(last - pend.e1))) { pend = best; since = e; }
    if (pend && seen) seen(e, pend.z);
  }
  return { fills, touches, pending: pend ? { zone: pend.z, since } : null };
}

/** what was heard from the Golden Bounce alerts (unix s): the newest message of each chart, and the newest limits / cancel / fill / close of each zone */
// (from = heard without a gap since then: what should have been told before it can not be called missing; gate = the newest gate alert of each chart)
export type Heard = { last: Record<string, number>; out: Record<string, { t: number; on: boolean; ev: string }>; from?: number; gate?: Record<string, number> };
/** a chart whose Golden Bounce alert is silent: since = the first thing it should have told (unix s), last = its last message (0 = none known) */
export type Silent = Record<string, { since: number; last: number; missed: number }>;
export const OWN_TFS = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60];
const ISO = (m: number) => new Date(m * 60000).toISOString(), F3 = (v: number) => v.toFixed(3);
// seconds a fill, new limits (after one more candle: when the hour changes the script tells them a candle later), the row of a touched zone
// may take; minutes a row may be late
const HEAR = 15, LIMITS = 90, ROW = 240, KEEP = 10;

/** the backup: every chart worked out from the start of the trading day; for a chart that is silent the rows of the zones touched in the last
 *  minutes and the zone that would have its limits out. A chart that speaks gets nothing. now = unix s */
export function ownBounce(px: Px, zones: WZone[], gates: Record<string, WGate>, heard: Heard, start: number, to: number, now: number, H?: H1): { rows: SiteRow[]; silent: Silent; armed: Record<string, { pot: string; rel: string }> } {
  const G = gateData(px, zones, start, H), rows: SiteRow[] = [], silent: Silent = {}, armed: Record<string, { pot: string; rel: string }> = {};
  const news = Object.values(gates).some((g) => g.nb && g.ne && now >= g.nb && now < g.ne), grp = (tf: number) => (tf <= 6 ? 0 : tf === 10 ? 1 : 2);
  // the newest gate alert of the same charts (Golden Rebound / Reclaim), when it is of this hour: it must see the same trend and pot
  const agree = (tf: number, dir: number, s: Say) => {
    let g: WGate | null = null; for (const [k, x] of Object.entries(gates)) if (grp(Number(k)) === grp(tf) && (!g || x.t > g.t)) g = x;
    if (!g || g.t < Math.floor(now / 3600) * 3600) return true;
    const v = (dir === 1 ? g.buy : g.sell).split("|")[2]?.split(",") ?? []; return v[10] === "HI_BREAK" || s.rule === "HI_BREAK" ? false : Number(v[11]) === s.trend * dir && (v[12] ?? "") === (s.pot ? `P${s.pot}` : "SKIP");
  };
  for (const tf of OWN_TFS) {
    const day = bounceDay(G, zones, tf, start, to), last = heard.last[tf] ?? 0, id = (z: WZone) => `BGXI|XAUUSD|${tf}|${z[1]}`, said = (z: WZone, m: number) => (heard.out[id(z)]?.t ?? 0) >= m * 60;
    // what the script should have told and did not: a fill within seconds, its limits, a row for every touched zone after the candle
    let since = Infinity, missed = 0;
    const lost = (m: number, by: number) => { if (last < m * 60 - 5 && m * 60 >= (heard.from ?? 0) && now >= by) { since = Math.min(since, m * 60); return true; } return false; };
    const deep = (z: WZone, m: number) => { const v = z[2] === 1 ? z[3] - 0.3 : z[4] + 0.3; for (let k = m; k < to; k++) { const i = k - px.pb; if (z[2] === 1 ? px.l[i] <= v : px.h[i] >= v) return true; } return false; };
    let quiet = false, touched = 0;
    for (const f of day.fills) { if (f.say.rel || f.say.edge) continue; const o = heard.out[id(f.zone)]; if (said(f.zone, f.m) || (o && !o.on && o.t >= f.since * 60)) continue; 
      // its limits were never told (or only for an earlier wait of the same zone): silent. They were told and no fill came: only once the price went clearly through the level (the script's own
      // candles can miss a touch by cents) and two minutes are over
      if (o?.on && o.t >= (f.since - tf - 1) * 60 ? deep(f.zone, f.m) && lost(f.m, (f.m + 2) * 60 + HEAR) : last < f.since * 60 - 5 && lost(f.m, (f.m + 1) * 60 + HEAR)) { quiet = true; missed++; } }
    for (const t of day.touches) if (lost(t.m, (Math.floor(t.m / tf) + 1) * tf * 60 + ROW)) touched++;
    if (touched >= 2) quiet = true;
    const p = day.pending, ps = p ? mayTrade(G, tf, p.zone[2], p.zone[2] === 1 ? p.zone[3] : p.zone[4], to) : null;
    if (p && ps?.ok && !ps.rel && !ps.edge && !heard.out[id(p.zone)]?.on && lost(p.since, (p.since + tf) * 60 + LIMITS)) quiet = true;
    if (!quiet) continue;
    silent[tf] = { since, last, missed: missed + touched };
    if (news) continue;
    const row = (z: WZone, m: number, s: Say, why: string) => {
      const dir = z[2], e1 = dir === 1 ? z[3] : z[4], e4 = dir === 1 ? z[4] : z[3], sl = z[5], o = G.dayOpen(m), q = G.read(m)!, t = ISO(m), g = new Array(33).fill(""), pot = s.pot ? `P${s.pot}` : "SKIP"; g[29] = s.rule; g[31] = pot; g[32] = why ? "SKIP" : "TRADE";
      rows.push({ key: id(z), symbol: "XAUUSD", tf: String(tf), side: dir === 1 ? "buy" : "sell", closed_at: t, opened_at: t, result: why ? "blocked" : "be", best_run: null, runs: null, entry: [0, 1, 2, 3].map((k) => F3(e1 + (k * (e4 - e1)) / 3)).join(", "), stop_loss: F3(sl), take_profit: tpSteps(tf, Math.abs(e1 - sl)).map((x) => F3(e1 + dir * x)).join(" / "),
        tp_hit: null, filled: null, max_move: null, max_against: null, trend: s.trend === 1 ? "with" : "against", market: s.adx < 20 ? "ranging" : q.base === 1 ? "bullish" : "bearish", adx: Math.round(s.adx * 10) / 10, pot, reason: why || LIVE_FILL,
        gate_info: `${g.join(",")},SITE,~-1~0~0~${Number.isNaN(o) ? "" : (((e1 - o) * dir) / q.atr).toFixed(2)}~${Number.isNaN(o) ? "" : String(Math.round(o * 1000) / 1000)}~0~`, virtual_info: `${Math.floor(m / tf) * tf * 60}|OPEN|||`, from_history: false });
    };
    for (const f of day.fills) if (f.m >= to - KEEP && !f.say.rel && !f.say.edge && agree(tf, f.zone[2], f.say)) row(f.zone, f.m, f.say, "");
    for (const t of day.touches) if (t.m >= to - KEEP) { const s = mayTrade(G, tf, t.zone[2], t.zone[2] === 1 ? t.zone[3] : t.zone[4], t.m), a = ` ADX ${s.adx.toFixed(1)}`; if (s.edge || s.rel || /^RANGING|^NEWS|^NO H1/.test(t.why)) continue; row(t.zone, t.m, s, `${t.why === "POT CLOSED" ? potWhy(s) : t.why === "SESSION PAUSE" ? "SESSION PAUSE (02:45-04:15 PKT / weekend / holiday)" : t.why.replace("IN SESSION", `IN ${["PAUSE", "ASIA", "LONDON", "NEW YORK"][sessAt(px, t.m, tf)]}`)}${a}`); }
    if (p && ps?.ok && !ps.rel && !ps.edge && agree(tf, p.zone[2], ps)) armed[id(p.zone)] = { pot: ps.pot ? `P${ps.pot}` : "SKIP", rel: "" };
  }
  return { rows, silent, armed };
}
// the script's words for a side whose pot is closed (potWhy)
const potWhy = (s: Say) => `SKIP ${s.trend === 1 ? (s.adx < 26 ? "BELOW P1 MINIMUM" : "OVEREXTENDED") : s.adx < 21 ? "BELOW P2 MINIMUM" : "DONT FIGHT IT"}`;
