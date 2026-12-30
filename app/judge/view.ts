// The Golden Judge, what the strip, the section, the small form and the chart show at this moment: worked out from the reading of the
// hour and the 1-minute candles since then. A reading itself is never changed here.
import { marketOpen, tradingDayEnd, tradingDayOf } from "../trading-day";
import type { Judged, JudgeData, Reading, Shown, Word } from "./types";

export type M1 = { m: number; o: number; h: number; l: number; c: number };   // m = the minute, UTC
export const WORDS: Record<Word, { name: string; dir: number; tone: string }> = {
  BULLISH: { name: "Bullish", dir: 1, tone: "up" }, BEARISH: { name: "Bearish", dir: -1, tone: "dn" }, RANGING: { name: "Ranging", dir: 0, tone: "rg" }, "NO JUDGMENT": { name: "No judgment", dir: 0, tone: "no" } };
export const STRENGTH = ["a coin", "weak", "middle", "strong"];
export const pkt = (s: number) => new Date(s * 1000 + 5 * 3600000).toISOString().slice(11, 16);
export const p0 = (v: number | null | undefined) => (v == null ? "—" : Math.round(v).toLocaleString("en-US"));
export const p2 = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const usd = (v: number) => { const r = Math.round(v); return `${r < 0 ? "−" : r > 0 ? "+" : ""}$${Math.abs(r).toLocaleString("en-US")}`; };
/** when a box is over: 1, 2 or 4 hours after the reading, at the latest (0 = always) at the end of its trading day */
export const endOf = (t: number, h: 1 | 2 | 4 | 0) => { const e = tradingDayEnd(tradingDayOf(t * 1000)) / 1000; return h ? Math.min(t + h * 3600, e) : e; };

export type CallView = { from: Reading; dir: 1 | -1; t1: number; t2: number; lostAt: number; hit1: boolean; hit2: boolean; lost: boolean; gone: number; right: number; over: boolean };
/** the first strong call of the day, its targets by the candles since then (a day that is over: by its stored result) */
export function callOf(j: JudgeData, m1: M1[], px: number | null): CallView | null {
  const x = j.rows.find((r) => r.strong_call && !r.missing); if (!x) return null;
  const S = j.shown, d = x.strong_call === "UP" ? 1 : -1, u = x.usual_day, c = x.r.call, t1 = x.price + d * S.targets[0].move * u, t2 = x.price + d * S.targets[1].move * u, lostAt = x.price - d * S.lost * u;
  const B = m1.filter((b) => b.m * 60 >= x.t && b.m * 60 < endOf(x.t, 0)), hit = (y: number) => B.some((b) => (d === 1 ? b.h >= y : b.l <= y)), end = c?.over && c.close != null ? c.close : px ?? B[B.length - 1]?.c ?? x.price, gone = (end - x.price) * d;
  return { from: x, dir: d, t1, t2, lostAt, hit1: !!c?.reached_1 || hit(t1), hit2: !!c?.reached_2 || hit(t2), lost: !!c?.lost || B.some((b) => (b.c - lostAt) * d < 0), gone, over: !!c?.over, right: (S.bands.find((b) => gone / u < b.below) ?? S.bands[S.bands.length - 1]).right };
}

export type Now = { x: Judged; w: (typeof WORDS)[Word]; end: number; e4: number; side: "" | "failed" | "way" | "above" | "below"; move: number; market: string; stale: string; changed: Word | null; call: CallView | null; big: boolean; next: number };
/** the next full hour at which gold trades */
export const nextOf = (ms: number) => { let t = Math.floor(ms / 3600000) * 3600 + 3600; for (let i = 0; i < 100 && !marketOpen(t * 1000); i++) t += 3600; return t; };
/** ms = the clock, open = gold trades now */
export function nowOf(j: JudgeData, m1: M1[], px: number | null, ms: number, open: boolean): Now | null {
  const x = j.rows[j.rows.length - 1]; if (!x) return null;
  const w = WORDS[x.word], S = j.shown, end = endOf(x.t, 1), sec = ms / 1000; let side: Now["side"] = "";
  // the last 1-minute close of the hour beyond an edge of its box counts, and it stands until the next reading
  if (x.low_1h != null && x.high_1h != null) {
    if (w.dir) { for (const b of m1) if (b.m * 60 >= x.t && b.m * 60 < x.t + 3600) { const q = b.c > x.high_1h ? 1 : b.c < x.low_1h ? -1 : 0; if (q) side = q === w.dir ? "way" : "failed"; } }
    else if (x.word === "RANGING" && px != null && sec < x.t + 3600) side = px > x.high_1h ? "above" : px < x.low_1h ? "below" : "";
  }
  const move = x.move_6h + (px != null && sec < x.t + 3600 + 600 ? px - x.price : 0), lim = S.now * x.usual_day, prev = j.rows[j.rows.length - 2] ?? j.before;
  const beat = j.status ? (ms - Date.parse(j.status.at)) / 1000 : 0, late = open && sec > x.t + 3600 + 330;
  return { x, w, end, e4: endOf(x.t, 4), side, move, market: move >= lim ? "Rising" : move <= -lim ? "Falling" : "Sideways", stale: open && (late || beat > 420) ? "No new reading" : "", changed: prev && prev.word !== x.word ? prev.word : null, call: callOf(j, m1, px), big: x.big_release, next: nextOf(ms) };
}
/** the share that stands under a box: less in the hour of a big US number */
export const inside = (S: Shown, x: Reading, w: "1h" | "4h") => (x.big_release ? S.inside[`${w}_big_release`] : S.inside[w]);
