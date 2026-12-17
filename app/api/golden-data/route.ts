// GET /api/golden-data (Kaiser 17 Dec, speed): the script rows of the Golden Gate Updated page (Golden Bounce / Break / Rebound /
// Reclaim from tv_trades, with the same fixes, Part K readings, quiet days, H4 ADX and C1 bars) read ONCE on the server with
// loadGolden and kept by the Vercel cache for a minute (served at once while a newer copy is read in the background). The page
// reads this one compressed answer instead of about twenty requests to Supabase; it adds the demo account trades itself with the
// visitor's login (they are not in this answer). Same rows as reading Supabase directly: the page works out the same numbers.
// ?fresh=<anything>: read again now (the page asks for it after /api/tv-sync brought new TradingView rows).
import { createClient } from "@supabase/supabase-js";
import { gzipSync } from "zlib";
import { loadGolden } from "../../golden-demos/engine";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Response.json({ error: "no database settings" }, { status: 500 });
  try {
    // the publishable key: exactly what a visitor's browser may read (no demo account trades)
    const d = await loadGolden(createClient(url, key, { auth: { persistSession: false } }), { live: false });
    if (d.error) return Response.json({ error: d.error }, { status: 502, headers: { "Cache-Control": "no-store" } });
    // about 12 MB of JSON, about 1.5 MB compressed (a function answer may not be larger than 4.5 MB)
    const body = gzipSync(Buffer.from(JSON.stringify({ ...d, live: [] })));
    const fresh = new URL(request.url).searchParams.has("fresh");
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Encoding": "gzip",
        "Cache-Control": fresh ? "no-store" : "public, s-maxage=60, stale-while-revalidate=600",
        "X-Read-At": new Date().toISOString(),
      },
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
