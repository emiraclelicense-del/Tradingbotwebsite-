import { createClient } from "@supabase/supabase-js";
import { goldCandles } from "../../day-ranges";
import { IND_WARM, bars, bucket, type C1 } from "../../dashboard/live-ind";

// 29 Dec: GET /api/ind-history?tf=60&before=<unix minute> - gold's last 300 candles of a timeframe before that minute, as [minute, high,
// low, close], from the site's 1-minute candles (kept in memory, day-ranges.ts). The live chart reads only 3 days itself; its ATR 14
// and RSI 14 need these older candles to be right from the first one shown (H1, H4 above all). Read only, kept 10 minutes.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TFS = new Set([1, 2, 3, 4, 5, 6, 10, 12, 15, 30, 60, 240]);
const kept = new Map<string, { t: number; body: string }>();

async function make(tf: number, before: number): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("the database address is not set on the server");
  const rows = await goldCandles(createClient(url, key, { auth: { persistSession: false } })), M = (i: number) => Math.floor(Date.parse(rows[i].t) / 60000);
  let a = 0, b = rows.length; while (a < b) { const k = (a + b) >> 1; if (M(k) < before) a = k + 1; else b = k; }
  const c1: C1[] = []; let n = 0, last = NaN;
  for (let i = a - 1; i >= 0; i--) {   // back from the newest, until one candle more than wanted has begun
    const m = M(i), k = bucket(m, tf); if (k !== last) { last = k; if (++n > IND_WARM) break; }
    const x = rows[i]; c1.push({ m, o: Number(x.o), h: Number(x.h), l: Number(x.l), c: Number(x.c) });
  }
  return JSON.stringify({ tf, before, b: bars(c1.reverse(), tf).map((x) => [x.m, x.h, x.l, x.c]) });
}
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, tf = Number(q.get("tf")), before = Number(q.get("before")), now = Date.now();
  if (!TFS.has(tf) || !Number.isInteger(before) || before < 29_600_000 || before > now / 60000 + 1440) return Response.json({ error: "tf = the minutes of a timeframe from M1 to H4, before = a minute since 1970" }, { status: 400 });
  try {
    const k = `${tf}|${before}`; let x = kept.get(k);
    if (!x || now - x.t > 600_000) { x = { t: now, body: await make(tf, before) }; if (kept.size > 60) kept.clear(); kept.set(k, x); }
    return new Response(x.body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, max-age=300" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "could not read the candles" }, { status: 500 });
  }
}
