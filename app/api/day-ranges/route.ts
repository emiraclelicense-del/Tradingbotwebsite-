// GET /api/day-ranges: gold's trading-day range (high minus low, from the XAUUSD 1-minute candles of m1_candles) and the QUIET
// DAY of Kaiser's "Selected exit" (15 Dec 2026): read at the restart from closed days only, a day is quiet when yesterday's
// trading-day range is below 0.9 x the average range of the last 20 trading days (yesterday included). Nothing is stored;
// the Vercel cache keeps the answer 10 minutes. Shape: { days: { "YYYY-MM-DD": { r, y, a, q } } } (r = the day's own range so far,
// y = yesterday's range, a = the 20-day average, q = quiet; y / a / q null when fewer than 20 closed days come before it).
// Kaiser 15 Dec Golden Flow V1: the DAILY TREND reading of a trading day, from the last completed daily candle (close at 17:00
// New York): EMA 20 and EMA 50 of the daily closes; t = 1 bullish (EMA 20 above EMA 50), -1 bearish, 0 equal; e20 / e50 = the
// values read. The EMAs run on from their values after the trading day of 31 Aug 2026 (Kaiser's 1-minute files from June 2024,
// SMA start), each later trading day's close = its last 1-minute candle in m1_candles.
import { createClient } from "@supabase/supabase-js";
import { tradingDayOf } from "../../trading-day";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const FROM = "2026-09-01T00:00:00Z";
const QUIET_RATIO = 0.9, QUIET_DAYS = 20;
const EMA_SEED = { day: "2026-08-31", e20: 4431.83512469843, e50: 4335.809584234039 };

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Response.json({ days: {}, error: "no database settings" }, { status: 500 });
  try {
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { count, error: ce } = await db.from("m1_candles").select("t", { count: "exact", head: true }).eq("symbol", "XAUUSD").gte("t", FROM);
    if (ce) throw new Error(ce.message);
    const hi = new Map<string, number>(), lo = new Map<string, number>(), cl = new Map<string, number>();
    for (let i = 0; i < (count ?? 0); i += 10000) {
      const parts = await Promise.all(Array.from({ length: 10 }, (_, k) => i + k * 1000).filter((f) => f < (count ?? 0)).map((f) =>
        db.from("m1_candles").select("t,h,l,c").eq("symbol", "XAUUSD").gte("t", FROM).order("t").range(f, f + 999)));
      for (const p of parts) {
        if (p.error) throw new Error(p.error.message);
        for (const c of (p.data ?? []) as { t: string; h: number; l: number; c: number }[]) {
          const d = tradingDayOf(Date.parse(c.t)), h = Number(c.h), l = Number(c.l);
          cl.set(d, Number(c.c));   // ordered by time: the last candle of the day stays
          if (!(hi.get(d)! >= h)) hi.set(d, h);
          if (!(lo.get(d)! <= l)) lo.set(d, l);
        }
      }
    }
    const list = [...hi.keys()].sort(), today = tradingDayOf(Date.now());
    const days: Record<string, { r: number; y: number | null; a: number | null; q: boolean | null; t?: number; e20?: number; e50?: number }> = {};
    // the days before `d` that are closed (every listed day before today is closed)
    for (let i = 0; i < list.length; i++) {
      const d = list[i], prev = list.slice(Math.max(0, i - QUIET_DAYS), i);
      const r = Math.round((hi.get(d)! - lo.get(d)!) * 1000) / 1000;
      if (prev.length < QUIET_DAYS) { days[d] = { r, y: null, a: null, q: null }; continue; }
      const rs = prev.map((x) => hi.get(x)! - lo.get(x)!), y = rs[rs.length - 1], a = rs.reduce((s, x) => s + x, 0) / rs.length;
      days[d] = { r, y: Math.round(y * 1000) / 1000, a: Math.round(a * 1000) / 1000, q: y < QUIET_RATIO * a };
    }
    // the next trading day (no candle yet, e.g. at the weekend): read from the last closed days already
    const last = list[list.length - 1];
    if (last && last < today && list.length >= QUIET_DAYS) {
      const rs = list.slice(-QUIET_DAYS).map((x) => hi.get(x)! - lo.get(x)!), y = rs[rs.length - 1], a = rs.reduce((s, x) => s + x, 0) / rs.length;
      days[today] = { r: 0, y: Math.round(y * 1000) / 1000, a: Math.round(a * 1000) / 1000, q: y < QUIET_RATIO * a };
    }
    // daily trend reading: before each listed day (and today) the EMAs of the closed days before it
    const wd = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
    let e20 = EMA_SEED.e20, e50 = EMA_SEED.e50;
    const k20 = 2 / 21, k50 = 2 / 51, rd = (x: number) => Math.round(x * 100) / 100;
    for (const d of [...new Set([...list, today])].sort()) {
      if (d <= EMA_SEED.day) continue;
      if (days[d]) Object.assign(days[d], { t: e20 > e50 ? 1 : e20 < e50 ? -1 : 0, e20: rd(e20), e50: rd(e50) });
      if (d < today && cl.has(d) && wd(d) >= 1 && wd(d) <= 5) { const c = cl.get(d)!; e20 = k20 * c + (1 - k20) * e20; e50 = k50 * c + (1 - k50) * e50; }
    }
    return Response.json({ days }, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
  } catch (e) {
    return Response.json({ days: {}, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
