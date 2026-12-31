// 30 Dec (user): the sessions of the whole day on the live chart: the one now to its real end, and the ones still to come.
import { SESSION_LABELS, sessionOf, type Session } from "../golden-demos/engine";
import { GOLD_CLOSED } from "../golden-demos/quarter-switch";
import { earlyEndMs } from "../early-close";
import { marketOpen, tradingDayOf } from "../trading-day";

const PKT = 300;   // minutes
const STEP = 15;   // every session and every end of trading lies on a quarter of an hour
export type NextSess = { s: Session; a: number; b: number; oa: number; ob: number; lab: string; short: string };
const hm = (m: number) => { const q = (((m + PKT) % 1440) + 1440) % 1440; return `${String(Math.floor(q / 60)).padStart(2, "0")}:${String(q % 60).padStart(2, "0")}`; };
const open = (m: number) => { const ms = m * 60000, day = tradingDayOf(ms), e = earlyEndMs(day); return marketOpen(ms) && !GOLD_CLOSED.has(day) && !(e != null && ms >= e); };
/** the session of the last candle and the two after it. a, b = start and end (unix minutes); oa, ob = the same as minutes with the
 *  market open after the last candle's quarter of an hour, for the chart has no place for the hours it is shut */
export function nextSessions(lastM: number): NextSess[] {
  const m0 = Math.floor(lastM / STEP) * STEP, out: NextSess[] = []; let o = 0, gap = false;
  for (let m = m0; m < m0 + 7 * 1440; m += STEP) {
    if (m > m0 && !open(m)) { gap = true; continue; }
    const s = sessionOf(new Date(m * 60000).toISOString()), q = out[out.length - 1];
    if (q && q.s === s && !(gap && m - q.b >= 1440)) { q.b = m + STEP; q.ob = o + STEP; } else { if (out.length === 3) break; out.push({ s, a: m, b: m + STEP, oa: o, ob: o + STEP, lab: "", short: "" }); }
    gap = false; o += STEP;
  }
  for (const x of out) { const d = x.a - lastM >= 1440 ? `${new Date((x.a + PKT) * 60000).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })} ` : ""; x.short = `${SESSION_LABELS[x.s]} ${d}${hm(x.a)}`; x.lab = `${x.short}–${hm(x.b)} PKT`; }
  return out;
}
/** 31 Dec (user): the candles still to come, from the one after lastM's to the minute `to`: their starts (unix minutes), only while the market is
 *  open, and how many of them belong to the trading day of the last candle. The chart gets them as empty places, so its foot carries every hour */
export function comingBars(lastM: number, to: number, at: (m: number) => number): { t: number[]; day: number } {
  const t: number[] = [], d0 = tradingDayOf(lastM * 60000); let last = at(lastM), day = 0;
  for (let q = Math.floor(lastM / STEP) * STEP; q < to; q += STEP) { if (!open(q)) continue; const same = tradingDayOf(q * 60000) === d0;
    for (let m = q; m < q + STEP; m++) { const b = at(m); if (b > last) { last = b; t.push(b); if (same) day++; } } }
  return { t, day };
}
/** "in 2 h 26 min" */
export const inTime = (min: number) => { const h = Math.floor(min / 60), m = min % 60; return min < 1 ? "now" : `in ${h ? `${h} h ` : ""}${m || !h ? `${m} min` : ""}`.trim(); };
export const hmOf = hm;
