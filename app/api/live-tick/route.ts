// /api/live-tick (user 23 Dec: the live chart every second, from MT5): the gold price now.
//   POST  from the MT5 tick feed (TV_Webhook/GoldenTickFeed.mq5 on the VPS, once a second):
//         {"token":"<M1_FEED_TOKEN>","sym":"XAUUSDp","bid":3607.12,"ask":3607.31,"tms":<the tick's time, broker ms>}
//   GET   for the pages: { px (mid of bid and ask), bid, ask, sym, t (ms UTC the newest tick arrived), age (ms), mins, hl, err }
//         hl (29 Dec) = the highest and lowest mid of every tick in this minute and the one before, [unix minute, high, low], from the
//         finished seconds: a jump and back inside one second closed four trades in MT5 at 13:06:10 UTC and no price of a page showed it.
//         mins = the MT5 mid at the close of each of the last 10 minutes, [unix minute, mid], so a page can measure the
//         broker's distance to the TradingView 1-minute closes (OANDA) and shift the price by it.
//   secs (23 Dec open list B6, feed v2): the finished seconds since the last send, [[t ms UTC, open, high, low, close, ticks,
//         spread_avg, spread_max], ...] of the mid ((bid + ask) / 2), at most 3600 a call; stored in tick_seconds (symbol
//         XAUUSD_PXBT for XAUUSDp, upsert by symbol + second, so a second sent again replaces its row). "hist": true = a back-fill
//         of older seconds (the live price is left as it is).
// The token is the M1 feed's (M1_FEED_TOKEN, else EA_LOG_TOKEN, in the server's settings). The live price lives in the server's memory.
import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "crypto";

export const dynamic = "force-dynamic";

type State = { px: number | null; bid: number | null; ask: number | null; sym: string; t: number; tms: number; mins: Map<number, number>; hl?: Map<number, [number, number]>; seed?: Promise<void> };
const S: State = ((globalThis as { __liveTick?: State }).__liveTick ??= { px: null, bid: null, ask: null, sym: "", t: 0, tms: 0, mins: new Map() });

// the stored symbol name of a broker symbol (PrimeXBT's XAUUSDp = XAUUSD_PXBT)
const symOf = (s: string) => (/^XAUUSD/i.test(s) ? "XAUUSD_PXBT" : s.toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 32));
const db = () => { const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY; return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null; };
async function saveSecs(sym: string, secs: unknown): Promise<string | number> {
  if (!Array.isArray(secs) || !secs.length) return 0;
  if (secs.length > 3600) return "at most 3600 seconds a call";
  const c = db(); if (!c) return "no database key on the server";
  const symbol = symOf(sym), rows: Record<string, string | number>[] = [];
  for (const a of secs) {
    if (!Array.isArray(a) || a.length < 8) continue;
    const [t, o, h, l, cl, n, sa, sm] = a.map(Number);
    if (!Number.isFinite(t) || t % 1000 !== 0 || ![o, h, l, cl].every((x) => x > 0) || h < l || !(n >= 1)) continue;
    rows.push({ symbol, s: new Date(t).toISOString(), open: o, high: h, low: l, close: cl, ticks: Math.round(n), spread_avg: Math.round(sa * 1000) / 1000, spread_max: Math.round(sm * 1000) / 1000, source: `PrimeXBT MT5 ${sym}`.slice(0, 80) });
  }
  for (let i = 0; i < rows.length; i += 1000) {
    const { error } = await c.from("tick_seconds").upsert(rows.slice(i, i + 1000), { onConflict: "symbol,s" });
    if (error) return error.message.slice(0, 200);
  }
  return rows.length;
}

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export async function POST(req: Request) {
  const want = process.env.M1_FEED_TOKEN || process.env.EA_LOG_TOKEN;
  if (!want) return Response.json({ error: "no feed token on the server" }, { status: 500 });
  let j: { token?: unknown; sym?: unknown; bid?: unknown; ask?: unknown; tms?: unknown; secs?: unknown; hist?: unknown };
  try { j = await req.json(); } catch { return Response.json({ error: "bad JSON" }, { status: 400 }); }
  if (typeof j.token !== "string" || !same(j.token, want)) return Response.json({ error: "bad token" }, { status: 401 });
  const sym = typeof j.sym === "string" ? j.sym.slice(0, 20) : "";
  if (j.hist === true) { const r = await saveSecs(sym, j.secs); return typeof r === "number" ? Response.json({ ok: true, saved: r }) : Response.json({ error: r }, { status: 500 }); }
  const bid = Number(j.bid), ask = Number(j.ask), tms = Number(j.tms);
  if (!(bid > 0 && ask > 0 && ask >= bid && ask - bid < 20)) return Response.json({ error: "bad price" }, { status: 400 });
  const now = Date.now(), mid = Math.round(((bid + ask) / 2) * 1000) / 1000;
  // a tick the feed sent before (the market is quiet or shut) keeps its first arrival time, so its age grows
  if (!Number.isFinite(tms) || tms !== S.tms || S.px == null) { S.tms = Number.isFinite(tms) ? tms : 0; S.t = now; }
  S.bid = bid; S.ask = ask; S.px = mid; S.sym = sym;
  // the mid at the close of this minute = the last one received in it
  const m = Math.floor(now / 60000); S.mins.set(m, mid);
  for (const k of S.mins.keys()) if (k < m - 180) S.mins.delete(k);
  const hl = (S.hl ??= new Map());
  if (Array.isArray(j.secs)) for (const a of j.secs) {
    const t = Number(a?.[0]), h = Number(a?.[2]), l = Number(a?.[3]); if (!(now - t < 180_000 && t <= now + 5000 && l > 0 && h >= l && Math.abs(h - mid) < 100 && Math.abs(l - mid) < 100)) continue;
    const k = Math.floor(t / 60000), x = hl.get(k); hl.set(k, x ? [Math.max(x[0], h), Math.min(x[1], l)] : [h, l]);
  }
  for (const k of hl.keys()) if (k < m - 5) hl.delete(k);
  const r = await saveSecs(sym, j.secs);
  return Response.json(typeof r === "number" ? { ok: true, saved: r } : { ok: true, saved: 0, secs_error: r });
}

// 30 Dec: a server that has just started (after an update) has no minute closes yet, so for 1 to 2 minutes the page's figures stood on the
// last 1-minute close while the demo's ran with the price ($197 apart). They are read once from the stored seconds; a failed read is tried again
async function seedMins() {
  const c = db(); if (!c) return;
  const m = Math.floor(Date.now() / 60000);
  const { data, error } = await c.from("tick_seconds").select("s,close").eq("symbol", symOf(S.sym || "XAUUSDp")).gte("s", new Date((m - 10) * 60000).toISOString()).lt("s", new Date(m * 60000).toISOString()).order("s", { ascending: true }).limit(700);
  if (error) throw new Error(error.message);
  const got = new Map<number, number>(); for (const x of data ?? []) { const v = Number(x.close); if (v > 0) got.set(Math.floor(Date.parse(x.s) / 60000), v); }
  for (const [k, v] of got) if (!S.mins.has(k)) S.mins.set(k, v);
}

export async function GET() {
  if (!S.seed) { S.seed = seedMins().catch(() => { setTimeout(() => { S.seed = undefined; }, 5000); }); }
  await Promise.race([S.seed, new Promise((r) => setTimeout(r, 1500))]);
  const now = Date.now(), m = Math.floor(now / 60000);
  const mins = [...S.mins.entries()].filter(([k]) => k < m).sort((a, b) => a[0] - b[0]).slice(-10);
  const age = S.t ? now - S.t : null;
  return Response.json({ px: S.px, bid: S.bid, ask: S.ask, sym: S.sym || null, t: S.t || null, age, mins, hl: [...(S.hl ?? [])].filter(([k]) => k >= m - 1).map(([k, [h, l]]) => [k, h, l]),
    err: S.px == null ? "no price from the MT5 tick feed yet" : age != null && age > 15000 ? "no new MT5 tick in the last 15 seconds" : null },
    { headers: { "cache-control": "no-store" } });
}
