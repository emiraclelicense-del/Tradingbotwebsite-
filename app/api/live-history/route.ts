import { createClient } from "@supabase/supabase-js";
import { goldCandles } from "../../day-ranges";
import { IND0, IND_WARM, bars, bucket, ema5Run, indStep, type C1 } from "../../dashboard/live-ind";

// 29 Dec: GET /api/live-history?tf=60&before=<unix minute> - gold's candles of a timeframe before that minute for the live chart (the
// page itself reads only the last 3 days): 3 weeks, or 1,500 candles where that is longer (M30, H1, H4), from the site's 1-minute
// candles, which go back to 1 September 2026 (kept in memory, day-ranges.ts). The chart asks again for the ones before when it is
// moved to its left end. b = [minute, open, high, low, close, tick volume, M5 EMA 50 at its last minute] per candle; end = the last
// 1-minute candle in it; ind = the state of the ATR 14 / RSI 14 before the first candle; ema = of the M5 EMA 50 after the last one;
// more = older candles exist. Read only, an answer is kept 30 minutes.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TFS = new Set([1, 2, 3, 4, 5, 6, 10, 12, 15, 30, 60, 240]), WEEKS = 3, MIN_BARS = 1500, EMA_WARM = 3000;
const kept = new Map<string, { t: number; body: string }>(), busy = new Map<string, Promise<string>>();

async function make(tf: number, before: number): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("the database address is not set on the server");
  const rows = await goldCandles(createClient(url, key, { auth: { persistSession: false } })), M = (i: number) => Math.floor(Date.parse(rows[i].t) / 60000);
  let z = 0, b = rows.length; while (z < b) { const k = (z + b) >> 1; if (M(k) < before) z = k + 1; else b = k; }
  // back from the newest, whole candles only: the first one of the answer, then the older ones that only start the ATR, RSI and EMA
  const back = (i: number, enough: (n: number, bar: number, c1: number) => boolean) => { let n = 0, bar = NaN, at = i; for (let k = i - 1; k >= 0; k--) { const q = bucket(M(k), tf); if (q !== bar) { if (enough(n, bar, i - at)) break; bar = q; n++; } at = k; } return at; };
  const from = before - WEEKS * 7 * 1440, first = back(z, (n, bar) => n >= MIN_BARS && bar <= from), warm = back(first, (n, _, c1) => n >= IND_WARM && c1 >= EMA_WARM);
  const c1: C1[] = []; for (let i = warm; i < z; i++) { const x = rows[i]; c1.push({ m: M(i), o: Number(x.o), h: Number(x.h), l: Number(x.l), c: Number(x.c), v: Number(x.v ?? 0) }); }
  const all = bars(c1, tf), em = ema5Run(c1), m0 = first < z ? bucket(M(first), tf) : before; let ind = IND0; const out: number[][] = [];
  for (const x of all) { if (x.m < m0) ind = indStep(ind, x); else out.push([x.m, x.o, x.h, x.l, x.c, x.v, Math.round((em.at.get(x.last) ?? x.c) * 1000) / 1000]); }
  return JSON.stringify({ tf, before, end: z ? M(z - 1) : 0, more: first > 0, ind, ema: em.end, b: out });
}
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, tf = Number(q.get("tf")), before = Number(q.get("before")), now = Date.now();
  if (!TFS.has(tf) || !Number.isInteger(before) || before < 29_600_000 || before > now / 60000 + 1440) return Response.json({ error: "tf = the minutes of a timeframe from M1 to H4, before = a minute since 1970" }, { status: 400 });
  try {
    const k = `${tf}|${before}`; let x = kept.get(k);
    if (!x || now - x.t > 1_800_000) {
      let w = busy.get(k); if (!w) { w = make(tf, before).finally(() => { busy.delete(k); }); busy.set(k, w); }
      x = { t: now, body: await w }; if (kept.size >= 40) kept.delete(kept.keys().next().value!); kept.delete(k); kept.set(k, x);
    }
    return new Response(x.body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, max-age=600" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "could not read the candles" }, { status: 500 });
  }
}
