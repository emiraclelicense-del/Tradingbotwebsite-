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
import { createClient } from "@supabase/supabase-js";
import { beforeDayOpen, tradingDayOf } from "../../trading-day";
import { buildFour } from "../../golden-demos/four";
import { buildBreakouts } from "../../golden-breakout/breakout";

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
    const hi = new Map<string, number>(), lo = new Map<string, number>(), cl = new Map<string, number>(), op = new Map<string, number>(), nc = new Map<string, number>();
    const b4 = new Map<number, [number, number, number]>();   // 4-hour bar start (s) -> high, low, close
    const b1 = new Map<number, [number, number, number, number]>();   // H1 bar start (s) -> open, high, low, close
    let lastT = 0;
    const T: number[] = [], O: number[] = [], H: number[] = [], L: number[] = [], C: number[] = [];   // every candle, for the four switches
    const open18 = new Map<string, number>();   // trading day -> open of the 1-minute candle at 18:05 New York
    const shV = new Map<string, number>();   // UTC date -> 01:00-01:14 UTC signed tick volume
    for (let i = 0; i < (count ?? 0); i += 10000) {
      const parts = await Promise.all(Array.from({ length: 10 }, (_, k) => i + k * 1000).filter((f) => f < (count ?? 0)).map((f) =>
        db.from("m1_candles").select("t,o,h,l,c,v").eq("symbol", "XAUUSD").gte("t", FROM).order("t").range(f, f + 999)));
      for (const p of parts) {
        if (p.error) throw new Error(p.error.message);
        for (const c of (p.data ?? []) as { t: string; o: number; h: number; l: number; c: number; v: number | null }[]) {
          const d = tradingDayOf(Date.parse(c.t)), h = Number(c.h), l = Number(c.l);
          cl.set(d, Number(c.c));   // ordered by time: the last candle of the day stays
          nc.set(d, (nc.get(d) ?? 0) + 1);   // 23 Dec Move-day targets: 1-minute candles of the trading day (fewer than 300: not counted)
          if (!op.has(d)) op.set(d, Number(c.o));
          if (!(hi.get(d)! >= h)) hi.set(d, h);
          if (!(lo.get(d)! <= l)) lo.set(d, l);
          const ts = Math.floor(Date.parse(c.t) / 1000), s4 = ts - (ts % 14400), b = b4.get(s4);
          if (!b) b4.set(s4, [h, l, Number(c.c)]); else { if (h > b[0]) b[0] = h; if (l < b[1]) b[1] = l; b[2] = Number(c.c); }
          const s1 = ts - (ts % 3600), b1x = b1.get(s1);
          if (!b1x) b1.set(s1, [Number(c.o), h, l, Number(c.c)]); else { if (h > b1x[1]) b1x[1] = h; if (l < b1x[2]) b1x[2] = l; b1x[3] = Number(c.c); }
          if (ts > lastT) lastT = ts;
          T.push(ts); O.push(Number(c.o)); H.push(h); L.push(l); C.push(Number(c.c));
          // 17 Dec "V1 Shanghai volume": sum of sign(close - open) x tick volume of the candles 01:00-01:14 UTC, by UTC date
          const um = ts % 86400; if (um >= 3600 && um < 3600 + 15 * 60) { const k = new Date(ts * 1000).toISOString().slice(0, 10); shV.set(k, (shV.get(k) ?? 0) + Math.sign(Number(c.c) - Number(c.o)) * (Number(c.v) || 0)); }
          if (!open18.has(d) && !beforeDayOpen(ts * 1000)) open18.set(d, Number(c.o));   // the day's open: 18:05 New York
        }
      }
    }
    const list = [...hi.keys()].sort(), today = tradingDayOf(Date.now());
    const days: Record<string, { r: number; y: number | null; a: number | null; q: boolean | null; t?: number; e20?: number; e50?: number; n?: number }> = {};
    // the days before `d` that are closed (every listed day before today is closed)
    for (let i = 0; i < list.length; i++) {
      const d = list[i], prev = list.slice(Math.max(0, i - QUIET_DAYS), i);
      const r = Math.round((hi.get(d)! - lo.get(d)!) * 1000) / 1000;
      if (prev.length < QUIET_DAYS) { days[d] = { r, y: null, a: null, q: null, n: nc.get(d) ?? 0 }; continue; }
      const rs = prev.map((x) => hi.get(x)! - lo.get(x)!), y = rs[rs.length - 1], a = rs.reduce((s, x) => s + x, 0) / rs.length;
      days[d] = { r, y: Math.round(y * 1000) / 1000, a: Math.round(a * 1000) / 1000, q: y < QUIET_RATIO * a, n: nc.get(d) ?? 0 };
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
    // H4 ADX (Wilder 14: smoothed TR / +DM / -DM, first ADX = the average of the first 14 DX)
    const h4: Record<string, number> = {};
    { const N = 14, S = [...b4.keys()].sort((a, b) => a - b);
      let prev: [number, number, number] | null = null, i = 0, tr = 0, pd = 0, nd = 0, adx: number | null = null; const dxs: number[] = [];
      for (const s0 of S) {
        const [h, l, c] = b4.get(s0)!;
        if (prev) {
          const [ph, pl, pc] = prev, t = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)), up = h - ph, dn = pl - l;
          const p = up > dn && up > 0 ? up : 0, n = dn > up && dn > 0 ? dn : 0; i++;
          if (i <= N) { tr += t; pd += p; nd += n; } else { tr = tr - tr / N + t; pd = pd - pd / N + p; nd = nd - nd / N + n; }
          if (i >= N && tr > 0) {
            const pdi = (100 * pd) / tr, ndi = (100 * nd) / tr, dx = pdi + ndi > 0 ? (100 * Math.abs(pdi - ndi)) / (pdi + ndi) : 0;
            if (adx == null) { dxs.push(dx); if (dxs.length === N) adx = dxs.reduce((a, b) => a + b, 0) / N; } else adx = (adx * (N - 1) + dx) / N;
            if (adx != null && s0 + 14400 <= lastT + 60) h4[String(s0)] = Math.round(adx * 10000) / 10000;
          }
        }
        prev = [h, l, c];
      } }
    // C1 trend day bars (closed H1 bars only)
    const c1: Record<string, number> = {};
    { const S = [...b1.keys()].sort((a, b) => a - b);
      let pc: number | null = null, k = 0, sum = 0, atr: number | null = null, day = "", dOpen = 0, lo = 0, hi = 0, n = 0;
      for (const s0 of S) {
        if (s0 + 3600 > lastT + 60) break;
        const [o, h, l, c] = b1.get(s0)!;
        if (pc != null) { const t = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)); k++; if (k <= 14) { sum += t; if (k === 14) atr = sum / 14; } else atr = (atr! * 13 + t) / 14; }
        pc = c;
        const d = tradingDayOf(s0 * 1000);
        if (d !== day) { day = d; dOpen = open18.get(d) ?? o; lo = c; hi = c; n = 0; }
        n++; lo = Math.min(lo, c); hi = Math.max(hi, c);
        if (n < 3 || atr == null) continue;
        if (c <= lo && dOpen - c >= atr) c1[String(s0)] = -1;
        else if (c >= hi && c - dOpen >= atr) c1[String(s0)] = 1;
      } }
    // 17 Dec four switches: aligned charts (switch 2) and the day's move / stall (switch 3), see golden-demos/four.ts
    const four = buildFour(T, O, H, L, C, Date.parse("2026-10-01T00:00:00Z") / 1000, lastT);
    const sh: Record<string, number> = Object.fromEntries([...shV].map(([k, v]) => [k, Math.sign(v)]));
    // 20 Dec versions pack (R1 trend side, R5 ATR 14): the daily candles of the trading days (17:00 to 17:00 New York, Monday to
    // Friday) from the same 1-minute candles: d1[day] = [open, high, low, close]; the day still running is the last
    const d1: Record<string, [number, number, number, number]> = {};
    for (const d of list) { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); if (w >= 1 && w <= 5) d1[d] = [op.get(d)!, hi.get(d)!, lo.get(d)!, cl.get(d)!]; }
    // 24 Dec Golden Breakout: every breakout signal from 26 Oct with its points a-f, trend, entry, stop and exit (golden-breakout/breakout.ts)
    const bo = buildBreakouts(T, O, H, L, C);
    return Response.json({ days, h4, c1, four, sh, d1, bo }, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
  } catch (e) {
    return Response.json({ days: {}, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
