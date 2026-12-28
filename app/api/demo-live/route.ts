import { createClient } from "@supabase/supabase-js";
import { demoLive } from "../../demo-accounts/demo-live";
import { FOLLOW, type FollowP, type GfRow } from "../../demo-accounts/follow";

// 29 Dec: GET /api/demo-live?p=grid|signals|harvest|breakout - the product's demo account, trade by trade: the open parts with their
// real price in and what is booked (app/demo-accounts/demo-live.ts), for the open trades table of the live chart. Read only, with the
// site's own reading key, at most every 4 seconds a product.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const last = new Map<FollowP, { t: number; body: string }>(), busy = new Map<FollowP, Promise<string>>();
async function make(p: FollowP): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("the database address is not set on the server");
  const db = createClient(url, key, { auth: { persistSession: false } }), now = Date.now(), since = new Date(now - 14 * 86400000).toISOString(), rows: GfRow[] = [];
  for (let k = 0; k < 20; k++) {
    const { data, error } = await db.from("trade_entries").select("ea_key,side,result,profit_usd,demo_info").like("demo_info", `GF|${p}|%`).gte("created_at", since)
      .order("ea_key", { ascending: true }).range(k * 1000, k * 1000 + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? [])); if (!data || data.length < 1000) break;
  }
  return JSON.stringify(demoLive(rows, p, now));
}
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams.get("p") as FollowP;
  if (!FOLLOW.some((a) => a.p === p)) return Response.json({ error: "p must be grid, signals, harvest or breakout" }, { status: 400 });
  try {
    let l = last.get(p);
    if (!l || Date.now() - l.t > 4000) {
      let b = busy.get(p); if (!b) { b = make(p).finally(() => { busy.delete(p); }); busy.set(p, b); }
      const body = await b; l = { t: Date.now(), body }; last.set(p, l);
    }
    return new Response(l.body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "could not read the demo record" }, { status: 500 });
  }
}
