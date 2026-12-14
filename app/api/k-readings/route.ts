// GET /api/k-readings: the Part K readings (15-minute trend, H4 Supertrend, clear trend, EMA cell) of the Golden rows after
// kmove.json, worked out from the site's own XAUUSD 1-minute candles (m1_candles). Nothing is stored; the answer is kept by the
// Vercel cache for 10 minutes. Read by loadGolden (golden-demos/engine.ts). Shape: { v: { key-without-"XAUUSD|": reading }, rows }
import { createClient } from "@supabase/supabase-js";
import { computeK } from "../../golden-demos/kfill";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Response.json({ v: {}, rows: 0, error: "no database settings" }, { status: 500 });
  try {
    const out = await computeK(createClient(url, key, { auth: { persistSession: false } }));
    return Response.json(out, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
  } catch (e) {
    return Response.json({ v: {}, rows: 0, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
