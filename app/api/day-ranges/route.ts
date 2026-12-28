// GET /api/day-ranges: gold's trading-day range (high minus low, from the XAUUSD 1-minute candles of m1_candles) and the QUIET
// DAY of the team's "Selected exit" (15 Dec 2026): read at the restart from closed days only, a day is quiet when yesterday's
// trading-day range is below 0.9 x the average range of the last 20 trading days (yesterday included). Nothing is stored;
// the Vercel cache keeps the answer 10 minutes. Shape: { days: { "YYYY-MM-DD": { r, y, a, q } } } (r = the day's own range so far,
// y = yesterday's range, a = the 20-day average, q = quiet; y / a / q null when fewer than 20 closed days come before it).
// 15 Dec Golden Flow V1: the DAILY TREND reading of a trading day, from the last completed daily candle (close at 17:00
// New York): EMA 20 and EMA 50 of the daily closes; t = 1 bullish (EMA 20 above EMA 50), -1 bearish, 0 equal; e20 / e50 = the
// values read. The EMAs run on from their values after the trading day of 31 Aug 2026 (the team's 1-minute files from June 2024,
// SMA start), each later trading day's close = its last 1-minute candle in m1_candles.
// DEMO V1 (16 Dec): h4 = ADX(14, Wilder) of the 4-hour bars on the UTC clock (00/04/08/12/16/20) built from the same 1-minute
// candles, by bar start (unix seconds), closed bars only. A row reads the last closed bar (the 08:00 bar from 12:00).
// 17 Dec C1 TREND DAY: c1 = the closed H1 bars (UTC hours, from the same 1-minute candles; by bar start, unix seconds) whose
// close is the lowest (-1) / highest (1) H1 close of its trading day so far, with at least 3 H1 candles of the day closed, and lies at
// least 1 x ATR(14, Wilder; first ATR = average of 14 true ranges) of that bar beyond the trading day's open (open of the day's first
// H1 candle) in that direction. 17 Dec version 2: the day's open = the open of the 1-minute candle at 18:05 New York (the
// first at or after it), the same open as switch 3. Only those bars are listed; a row reads the last closed H1 bar at its entry.
// 28 Dec: worked out in ../../day-ranges.ts (shared with the demo feed's light copy).
import { createClient } from "@supabase/supabase-js";
import { dayRanges } from "../../day-ranges";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Response.json({ days: {}, error: "no database settings" }, { status: 500 });
  try {
    const db = createClient(url, key, { auth: { persistSession: false } });
    return Response.json(await dayRanges(db), { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
  } catch (e) {
    return Response.json({ days: {}, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
