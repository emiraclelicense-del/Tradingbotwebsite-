// GET /api/m1-gaps?symbol=XAUUSD: Kaiser 22 Dec (item 7) - the days with 1-minute candles missing while the market was open, from
// 1 Sep 2026. The same rule as the M1 Data page's "Missing minutes": a gap of 1 minute to 3 hours between two stored candles (longer =
// the market was closed: weekend, holiday close); the daily break (a gap that starts 16:55-17:05 New York and ends by 18:30 New
// York) is not a gap. A gap counts on the Pakistan day of its first missing minute. Nothing is stored; the answer is kept 10 minutes.
// Shape: { symbol, from, to, days: [{ day: "YYYY-MM-DD" (PKT), mins, gaps, first: ISO time of the day's first missing minute }] }.
import { createClient } from "@supabase/supabase-js";
import { nyMinuteOfDay } from "../../trading-day";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const FROM = "2026-09-01T00:00:00Z";
const KEEP_MS = 10 * 60000;
const PKT = 5 * 3600000;
type Day = { day: string; mins: number; gaps: number; first: string };
type Answer = { symbol: string; from: string; to: string | null; candles: number; days: Day[] };
const kept = ((globalThis as { __m1Gaps?: Map<string, { at: number; a: Answer }> }).__m1Gaps ??= new Map());

async function work(symbol: string): Promise<Answer> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("no database settings");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { count, error: ce } = await db.from("m1_candles").select("t", { count: "exact", head: true }).eq("symbol", symbol).gte("t", FROM);
  if (ce) throw new Error(ce.message);
  const T: number[] = [];
  for (let i = 0; i < (count ?? 0); i += 10000) {
    const parts = await Promise.all(Array.from({ length: 10 }, (_, k) => i + k * 1000).filter((f) => f < (count ?? 0)).map((f) =>
      db.from("m1_candles").select("t").eq("symbol", symbol).gte("t", FROM).order("t").range(f, f + 999)));
    for (const p of parts) {
      if (p.error) throw new Error(p.error.message);
      for (const r of (p.data ?? []) as { t: string }[]) T.push(Date.parse(r.t));
    }
  }
  T.sort((a, b) => a - b);
  const by = new Map<string, Day>();
  for (let i = 1; i < T.length; i++) {
    const m = Math.round((T[i] - T[i - 1]) / 60000) - 1;
    if (m < 1 || m >= 180) continue;
    const s = nyMinuteOfDay(T[i - 1] + 60000), e = nyMinuteOfDay(T[i]);
    if (s >= 16 * 60 + 55 && s <= 17 * 60 + 5 && e <= 18 * 60 + 30) continue;
    const at = T[i - 1] + 60000, day = new Date(at + PKT).toISOString().slice(0, 10);
    const x = by.get(day);
    if (x) { x.mins += m; x.gaps++; } else by.set(day, { day, mins: m, gaps: 1, first: new Date(at).toISOString() });
  }
  return { symbol, from: FROM, to: T.length ? new Date(T[T.length - 1]).toISOString() : null, candles: T.length,
    days: [...by.values()].sort((a, b) => (a.day < b.day ? 1 : -1)) };
}

export async function GET(req: Request) {
  const symbol = (new URL(req.url).searchParams.get("symbol") || "XAUUSD").toUpperCase();
  if (!/^[A-Z0-9._!-]{1,20}$/.test(symbol)) return Response.json({ error: "bad symbol" }, { status: 400 });
  const k = kept.get(symbol);
  if (k && Date.now() - k.at < KEEP_MS) return Response.json(k.a);
  try {
    const a = await work(symbol);
    kept.set(symbol, { at: Date.now(), a });
    return Response.json(a);
  } catch (e) {
    return Response.json({ symbol, error: String(e instanceof Error ? e.message : e) }, { status: 500 });
  }
}
