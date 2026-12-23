// /api/live-tick (user 23 Dec: the live chart every second, from MT5): the gold price now.
//   POST  from the MT5 tick feed (TV_Webhook/GoldenTickFeed.mq5 on the VPS, once a second):
//         {"token":"<M1_FEED_TOKEN>","sym":"XAUUSDp","bid":3607.12,"ask":3607.31,"tms":<the tick's time, broker ms>}
//   GET   for the pages: { px (mid of bid and ask), bid, ask, sym, t (ms UTC the newest tick arrived), age (ms), mins, err }
//         mins = the MT5 mid at the close of each of the last 10 minutes, [unix minute, mid], so a page can measure the
//         broker's distance to the TradingView 1-minute closes (OANDA) and shift the price by it.
// The token is the M1 feed's (M1_FEED_TOKEN, else EA_LOG_TOKEN, in the server's settings). Nothing is stored: the price lives in the server's memory.
import { timingSafeEqual } from "crypto";

export const dynamic = "force-dynamic";

type State = { px: number | null; bid: number | null; ask: number | null; sym: string; t: number; tms: number; mins: Map<number, number> };
const S: State = ((globalThis as { __liveTick?: State }).__liveTick ??= { px: null, bid: null, ask: null, sym: "", t: 0, tms: 0, mins: new Map() });

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export async function POST(req: Request) {
  const want = process.env.M1_FEED_TOKEN || process.env.EA_LOG_TOKEN;
  if (!want) return Response.json({ error: "no feed token on the server" }, { status: 500 });
  let j: { token?: unknown; sym?: unknown; bid?: unknown; ask?: unknown; tms?: unknown };
  try { j = await req.json(); } catch { return Response.json({ error: "bad JSON" }, { status: 400 }); }
  if (typeof j.token !== "string" || !same(j.token, want)) return Response.json({ error: "bad token" }, { status: 401 });
  const bid = Number(j.bid), ask = Number(j.ask), tms = Number(j.tms);
  if (!(bid > 0 && ask > 0 && ask >= bid && ask - bid < 20)) return Response.json({ error: "bad price" }, { status: 400 });
  const now = Date.now(), mid = Math.round(((bid + ask) / 2) * 1000) / 1000;
  // a tick the feed sent before (the market is quiet or shut) keeps its first arrival time, so its age grows
  if (!Number.isFinite(tms) || tms !== S.tms || S.px == null) { S.tms = Number.isFinite(tms) ? tms : 0; S.t = now; }
  S.bid = bid; S.ask = ask; S.px = mid; S.sym = typeof j.sym === "string" ? j.sym.slice(0, 20) : "";
  // the mid at the close of this minute = the last one received in it
  const m = Math.floor(now / 60000); S.mins.set(m, mid);
  for (const k of S.mins.keys()) if (k < m - 180) S.mins.delete(k);
  return Response.json({ ok: true });
}

export async function GET() {
  const now = Date.now(), m = Math.floor(now / 60000);
  const mins = [...S.mins.entries()].filter(([k]) => k < m).sort((a, b) => a[0] - b[0]).slice(-10);
  const age = S.t ? now - S.t : null;
  return Response.json({ px: S.px, bid: S.bid, ask: S.ask, sym: S.sym || null, t: S.t || null, age, mins,
    err: S.px == null ? "no price from the MT5 tick feed yet" : age != null && age > 15000 ? "no new MT5 tick in the last 15 seconds" : null },
    { headers: { "cache-control": "no-store" } });
}
