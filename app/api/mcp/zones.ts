// Kaiser 17 Dec, item 1 "Missed zones": every zone the Golden scripts saw (zone_log, sent by the TradingView "Golden Zones Log"
// script), joined with the Golden rows of the four plays: TRADED / SKIPPED / MISSED / NEVER REACHED / ACTIVE, the entry and stop
// the play would use, the closest approach to that entry and the best move in the 4 hours after (1-minute candles of the site).
import { minutePx, type FourData } from "../../golden-demos/four";
import type { Row } from "../../golden-demos/engine";

export type ZoneRow = { key: string; symbol: string; tf: string; zid: number; dir: number; top: number; bottom: number; sl: number | null;
  marked_at: string | null; touched_at: string | null; out_at: string | null; mitigated_at: string | null; updated_at: string; touch_n?: number | null; touches?: string | null };

export const ZONE_PLAYS = ["Golden Bounce", "Golden Break", "Golden Rebound", "Golden Reclaim"] as const;
export const ZONE_STATUS = ["TRADED", "SKIPPED", "MISSED", "NEVER REACHED", "ACTIVE", "WAITING", "NO SCRIPT DATA"] as const;
type Status = (typeof ZONE_STATUS)[number];

// the play levels of the scripts (inputs of Golden_Rebound / Golden_Reclaim / Golden_Break, defaults)
const PIP = 0.1, BRK_ENTRY_PIPS = 8, BRK_STOP_PIPS = 100;
const RR = [null, null, { lvl: 1.25, stp: 2.25, brk: 0 }, { lvl: 0.75, stp: -0.25, brk: 0.5 }] as const;
const RR_WIN = 6900;          // break / return windows of Rebound / Reclaim (1-minute candles)
const H4 = 240;
// a row reason that means the play could not act (market closed), not a rule: MISSED
const MISS_WHY = /SESSION PAUSE|BLOCKED TIME|CLOSED/i;

const numOf = (s: unknown) => { const v = parseFloat(String(s ?? "").replace(/[^0-9.+-]/g, "")); return Number.isFinite(v) ? v : null; };
const r2 = (v: number | null) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const isoM = (m: number | null) => (m == null ? null : new Date(m * 60000).toISOString());
const minOf = (iso: string | null | undefined) => { const t = iso ? Date.parse(iso) : NaN; return Number.isFinite(t) ? Math.floor(t / 60000) : null; };

type Px = NonNullable<ReturnType<typeof minutePx>>;
// closest approach to `level` in minutes [a, b]: price coming DOWN to it (down = true: lowest low) or UP to it (highest high);
// gap = how far it stayed away ($, 0 or less = reached), at = the minute of the extreme (first minute it reached the level)
function approach(px: Px, a: number, b: number, level: number, down: boolean) {
  const n = px.c.length; let best: number | null = null, at: number | null = null;
  for (let m = Math.max(a, px.pb); m <= b && m - px.pb < n; m++) {
    const i = m - px.pb; const v = down ? px.l[i] : px.h[i]; if (Number.isNaN(v)) continue;
    const gap = down ? v - level : level - v;
    if (best == null || gap < best) { best = gap; at = m; }
    if (gap <= 0) break;
  }
  return { gap: best == null ? null : Math.max(0, best), at, reached: best != null && best <= 0 };
}
// best move in direction dir within 4 hours from minute m (from price p0): the furthest high (buy) / low (sell)
function best4h(px: Px, m: number, dir: number, p0: number) {
  const n = px.c.length; let best: number | null = null, at: number | null = null;
  for (let k = m; k <= m + H4 && k - px.pb < n; k++) {
    const i = k - px.pb; if (i < 0) continue; const v = dir === 1 ? px.h[i] : px.l[i]; if (Number.isNaN(v)) continue;
    const mv = (v - p0) * dir; if (best == null || mv > best) { best = mv; at = k; }
  }
  return { usd: best == null ? null : Math.max(0, best), at };
}
// first minute in [a, b] where price goes beyond `line` against the zone (Rebound / Reclaim break)
function firstBeyond(px: Px, a: number, b: number, line: number, dir: number) {
  const n = px.c.length;
  for (let m = Math.max(a, px.pb); m <= b && m - px.pb < n; m++) { const i = m - px.pb; const v = dir === 1 ? px.l[i] : px.h[i]; if (!Number.isNaN(v) && (dir === 1 ? v < line : v > line)) return m; }
  return null;
}

export type PlayOut = { status: Status; reason: string | null; trade_side: string; entry: number | null; stop: number | null; row_key: string | null; entry_utc: string | null;
  closest_approach_usd: number | null; closest_at_utc: string | null; reached: boolean | null; best_move_4h_usd: number | null; best_move_at_utc: string | null; note?: string };

export function zonesReport(zones: ZoneRow[], rows: Row[], four: FourData | undefined, reasonOf: (r: Row) => string | null, opt: { plays: number[] }) {
  const px = minutePx(four), nowM = Math.floor(Date.now() / 60000), pxEnd = px ? px.pb + px.c.length - 1 : null;
  // the Golden rows by play | chart | zone id, and from when each play sent rows on each chart
  const byZ = new Map<string, Row>(), from = new Map<string, number>();
  for (const r of rows) {
    const k = `${r.play}|${r.tf}|${r.zid}`, t = Date.parse(r.t);
    if (!byZ.has(k) || Date.parse(byZ.get(k)!.t) > t) byZ.set(k, r);
    const c = `${r.play}|${r.tf}`; if (Number.isFinite(t) && (!from.has(c) || from.get(c)! > t)) from.set(c, t);
  }
  const playOf = (z: ZoneRow, p: number, full: boolean): PlayOut => {
    const dir = z.dir, e1 = dir === 1 ? z.top : z.bottom, sl = z.sl ?? e1, d = Math.abs(e1 - sl);
    const tdir = p === 1 || p === 2 ? -dir : dir;
    let entry = p === 0 ? e1 : p === 1 ? sl - dir * BRK_ENTRY_PIPS * PIP : sl + dir * RR[p]!.lvl * d;
    let stop = p === 0 ? sl : p === 1 ? entry - tdir * BRK_STOP_PIPS * PIP : sl + dir * RR[p]!.stp * d;
    const tM = minOf(z.touched_at), endM = minOf(z.mitigated_at) ?? minOf(z.out_at), mkM = minOf(z.marked_at) ?? Math.floor(z.zid / 60000);
    const row = byZ.get(`${p}|${z.tf}|${z.zid}`) ?? null;
    let status: Status, reason: string | null = null, note: string | undefined, e0: number | null = null;
    if (row) {
      entry = numOf(row.entry) ?? entry; stop = numOf(row.stop) ?? stop; e0 = minOf(row.rl?.t0 ?? row.t);
      const taken = row.rl ? row.rl.inR : row.res !== "notraded";
      if (taken) status = "TRADED";
      else { reason = reasonOf(row) ?? "not traded"; status = MISS_WHY.test(reason) ? "MISSED" : "SKIPPED"; }
    } else if (tM == null) status = endM == null ? "ACTIVE" : "NEVER REACHED";
    else {
      const c = from.get(`${p}|${z.tf}`);
      if (c == null || tM * 60000 < c - 3600000) { status = "NO SCRIPT DATA"; reason = c == null ? "this play has no rows on this chart" : `this play's rows on this chart start ${new Date(c).toISOString().slice(0, 16)}Z`; }
      else if (p === 0) { status = "MISSED"; reason = "touched in the live list, no Golden Bounce row"; }
      else if (p === 1 && tM + H4 > nowM) { status = "WAITING"; reason = "touched less than 4 hours ago: a breaker may still fill"; }
      else if (p === 1) { status = "MISSED"; reason = "NOT PLACED: no breaker at the touch (POT zone = a bounce zone, or the London session)"; }
      else status = "MISSED";
    }
    const out: PlayOut = { status: status!, reason, trade_side: tdir === 1 ? "buy" : "sell", entry: r2(entry), stop: r2(stop), row_key: row ? row.tk ?? row.key : null, entry_utc: isoM(e0),
      closest_approach_usd: null, closest_at_utc: null, reached: null, best_move_4h_usd: null, best_move_at_utc: null };
    // Rebound / Reclaim without a row: the break and the return on the 1-minute candles say why it did not trigger
    const rrNoRow = !row && tM != null && (p === 2 || p === 3) && status !== "NO SCRIPT DATA";
    if (!px || (!full && !rrNoRow)) return { ...out, ...(note ? { note } : {}) };
    const winEnd = (a: number, len: number) => Math.min(a + len, nowM);
    if (row && e0 != null && entry != null) {
      const b = best4h(px, e0, tdir, entry);
      Object.assign(out, { closest_approach_usd: 0, closest_at_utc: isoM(e0), reached: true, best_move_4h_usd: r2(b.usd), best_move_at_utc: isoM(b.at) });
    } else if (tM == null) {
      // not touched: how close price came to E1 while the zone was in the list (all four plays need the first touch)
      const a = approach(px, mkM + 1, endM ?? nowM, e1, dir === 1);
      if (a.at != null) { const p0 = dir === 1 ? px.l[a.at - px.pb] : px.h[a.at - px.pb], b = best4h(px, a.at, dir, p0);
        Object.assign(out, { closest_approach_usd: r2(a.gap), closest_at_utc: isoM(a.at), reached: false, best_move_4h_usd: r2(b.usd), best_move_at_utc: isoM(b.at) }); }
      note = "closest approach to E1 (the first touch every play needs) while the zone was in the live list; best move from that price in the zone's direction";
    } else if (p === 0) {
      const b = best4h(px, tM, dir, e1);
      Object.assign(out, { closest_approach_usd: 0, closest_at_utc: isoM(tM), reached: true, best_move_4h_usd: r2(b.usd), best_move_at_utc: isoM(b.at) });
    } else if (p === 1) {
      // the breaker's stop entry, pending 4 hours after the touch
      const a = approach(px, tM, winEnd(tM, H4), entry, tdir === -1);
      if (a.at != null) { const p0 = a.reached ? entry : tdir === -1 ? px.l[a.at - px.pb] : px.h[a.at - px.pb], b = best4h(px, a.at, tdir, p0);
        Object.assign(out, { closest_approach_usd: r2(a.gap), closest_at_utc: isoM(a.at), reached: a.reached, best_move_4h_usd: r2(b.usd), best_move_at_utc: isoM(b.at) }); }
      note = "closest approach to the breaker's stop entry in the 4 hours after the touch";
    } else {
      const brkLn = sl - dir * RR[p]!.brk * d, wEnd = winEnd(tM, RR_WIN), open = tM + RR_WIN > nowM;
      const bm = firstBeyond(px, tM, wEnd, brkLn, dir);
      if (bm == null) { out.status = open ? "WAITING" : "MISSED"; out.reason = open ? "the break window is still open: zone not broken yet" : "NOT TRIGGERED: the zone was never broken (beyond the break line) within the window"; }
      else {
        // after the break: price must come back to the level (against the break: up for a buy zone, down for a sell zone)
        const a = approach(px, bm + 1, winEnd(bm, RR_WIN), entry, dir === -1);
        if (a.reached) { out.status = "MISSED"; out.reason = `NOT TRIGGERED: no row from the script (1-minute candles show the break ${isoM(bm)} and a return to the level ${isoM(a.at)})`; }
        else { out.status = open ? "WAITING" : "MISSED"; out.reason = open ? `broken ${isoM(bm)}, the return window is still open` : `NOT TRIGGERED: broken ${isoM(bm)}, no return to the level`; }
        if (full && a.at != null) { const p0 = a.reached ? entry : dir === 1 ? px.h[a.at - px.pb] : px.l[a.at - px.pb], b = best4h(px, a.at, tdir, p0);
          Object.assign(out, { closest_approach_usd: r2(a.gap), closest_at_utc: isoM(a.at), reached: a.reached, best_move_4h_usd: r2(b.usd), best_move_at_utc: isoM(b.at) }); }
        note = "after the break: closest approach to the play's level within the return window; best move from that price in the trade's direction";
      }
    }
    return { ...out, ...(note ? { note } : {}) };
  };

  const plays = opt.plays;
  const counts = Object.fromEntries(plays.map((p) => [ZONE_PLAYS[p], Object.fromEntries(ZONE_STATUS.map((s) => [s, 0]))])) as Record<string, Record<string, number>>;
  const byChart = new Map<string, Record<string, number>>();
  const items: { z: ZoneRow; ps: (readonly [number, PlayOut])[] }[] = [];
  for (const z of zones) {
    const ps = plays.map((p) => [p, playOf(z, p, false)] as const);
    for (const [p, o] of ps) { counts[ZONE_PLAYS[p]][o.status]++; const c = byChart.get(z.tf) ?? Object.fromEntries(ZONE_STATUS.map((s) => [s, 0])); c[o.status]++; byChart.set(z.tf, c); }
    items.push({ z, ps });
  }
  // the rows asked for: worked out again with the closest approach and the 4-hour move
  const full = (z: ZoneRow) => plays.map((p) => [p, playOf(z, p, true)] as const);
  return { counts, byChart, items, full, pricesTo: isoM(pxEnd) };
}

export const zoneEnd = (z: ZoneRow) => z.mitigated_at ? { ended_utc: z.mitigated_at, ended_how: "MITIGATED (price went through the zone)" } : z.out_at ? { ended_utc: z.out_at, ended_how: "LEFT THE LIVE LIST (5 newer zones)" } : { ended_utc: null, ended_how: null };
