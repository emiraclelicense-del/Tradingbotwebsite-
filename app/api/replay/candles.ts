// The gold 1-minute candles of one trading week for the Golden Replay (Kaiser 22 Dec, item 9): Monday's trading day start
// (Sunday 17:00 New York) to Friday's end, as [unix minute, open, high, low, close, tick volume]. A past week is kept 6 hours
// (a refill shows within that time), the running week 1 minute.
import { createClient } from "@supabase/supabase-js";
import { addDay, tradingDayEnd, tradingDayStart } from "../../trading-day";

export type Bar = [number, number, number, number, number, number];
const kept = ((globalThis as { __replayCandles?: Map<string, { at: number; bars: Bar[] }> }).__replayCandles ??= new Map());

export async function weekCandles(week: string, symbol = "XAUUSD"): Promise<Bar[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) throw new Error("bad week");
  const from = tradingDayStart(week), to = tradingDayEnd(addDay(week, 4));
  const k = `${symbol}|${week}`, x = kept.get(k), keep = to < Date.now() - 3600000 ? 6 * 3600000 : 60000;
  if (x && Date.now() - x.at < keep) return x.bars;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("no database settings");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const q = (cols: string, opt?: { count: "exact"; head: boolean }) => db.from("m1_candles").select(cols, opt).eq("symbol", symbol)
    .gte("t", new Date(from).toISOString()).lt("t", new Date(to).toISOString());
  const { count, error } = await q("t", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  const parts = await Promise.all(Array.from({ length: Math.ceil((count ?? 0) / 1000) }, (_, i) => q("t,o,h,l,c,v").order("t").range(i * 1000, i * 1000 + 999)));
  const bars: Bar[] = [];
  for (const p of parts) {
    if (p.error) throw new Error(p.error.message);
    for (const c of (p.data ?? []) as unknown as { t: string; o: number; h: number; l: number; c: number; v: number | null }[])
      bars.push([Math.round(Date.parse(c.t) / 60000), Number(c.o), Number(c.h), Number(c.l), Number(c.c), Number(c.v ?? 0)]);
  }
  bars.sort((a, b) => a[0] - b[0]);
  kept.set(k, { at: Date.now(), bars });
  return bars;
}
