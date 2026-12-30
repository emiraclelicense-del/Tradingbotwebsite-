// 29 Dec (user): the demo account beside each open trade of the live chart. The EA's own record of every open and close
// (trade_entries.demo_info, format in follow.ts) put together by trade: the parts still open with their real MT5 price in, and what is
// booked. The page works out the result of every second as MT5 does: a buy at the bid, a sell at the ask, x lots x 100.
import { FOLLOW_FROM, type FollowP, type GfRow } from "./follow";

export type DemoPart = [lot: number, e: number];
// o = the open parts, q = the quarter kept at the first target while open, v = booked so far (closed parts), x = the last close
// i = the first fill, s / g = the page's stop and target the order had (30 Dec: a trade the account has and the page does not list yet)
export type DemoLiveT = { d: 1 | -1; o: DemoPart[]; q?: DemoPart; v: number; x: number | null; i?: number; s?: number; g?: number };
export type DemoLive = { at: number; p: FollowP; login: string; from: number; t: Record<string, DemoLiveT> };

const START = Date.parse(`${FOLLOW_FROM}T00:00:00Z`) - 2 * 3600000;   // the first trading day opens the evening before (New York)
export const KEEP = 3 * 86400000;   // closed trades are listed for this long
export function demoLive(rows: GfRow[], p: FollowP, now: number): DemoLive {
  const from = Math.max(START, now - KEEP), t: Record<string, DemoLiveT> = {}, inMs: Record<string, number> = {};
  const L = rows.map((r) => ({ r, f: (r.demo_info ?? "").split("|") })).filter(({ f }) => f[0] === "GF" && f.length >= 14 && f[1] === p);
  // one account: the one of the newest entry
  let login = "", hi = -1;
  for (const { r, f } of L) if (Number(f[6]) > hi) { hi = Number(f[6]); login = r.ea_key.split("_")[1] ?? ""; }
  for (const { r, f } of L) {
    if ((r.ea_key.split("_")[1] ?? "") !== login) continue;
    const lot = Number(f[4]), e = Number(f[5]); if (!(lot > 0 && e > 0)) continue;
    const x = (t[f[2]] ??= { d: r.side === "buy" ? 1 : -1, o: [], v: 0, x: null });
    inMs[f[2]] = Math.max(inMs[f[2]] ?? 0, Number(f[6]) || 0);
    const ms = Number(f[6]) || 0; if (ms && ms < (x.i ?? Infinity)) x.i = ms;
    if (r.result === "open" && f[3][0] !== "Q") { if (Number(f[11]) > 0) x.s = Number(f[11]); if (Number(f[12]) > 0) x.g = Number(f[12]); }
    if (r.result === "open") { if (f[3][0] !== "Q") x.o.push([lot, e]); else x.q = x.q ? [Math.round((x.q[0] + lot) * 100) / 100, (x.q[0] * x.q[1] + lot * e) / (x.q[0] + lot)] : [lot, e]; }
    else { x.v = Math.round((x.v + Number(r.profit_usd ?? 0)) * 100) / 100; if (f[3][0] !== "X" && f[13] !== "lot") x.x = Math.max(x.x ?? 0, Number(f[8]) || 0); }   // (X = lots closed because the page had fewer, EA v1.16)
  }
  for (const k of Object.keys(t)) if (!t[k].o.length && !t[k].q && Math.max(inMs[k], t[k].x ?? 0) < from) delete t[k];
  return { at: now, p, login, from, t };
}

// the open result of some parts at the broker's price now, each part rounded to the cent as MT5 does
export const partsNow = (parts: DemoPart[], d: 1 | -1, bid: number, ask: number) =>
  parts.reduce((a, [lot, e]) => a + Math.round((d === 1 ? bid - e : e - ask) * lot * 10000) / 100, 0);
