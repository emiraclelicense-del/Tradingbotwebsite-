// GET /api/golden-data (Kaiser 17 Dec, speed): the script rows of the Golden Gate Updated page (Golden Bounce / Break / Rebound /
// Reclaim from tv_trades, with the same fixes, Part K readings, quiet days, H4 ADX and C1 bars) read ONCE on the server with
// loadGolden and kept by the Vercel cache for a minute (served at once while a newer copy is read in the background). The page
// reads this one compressed answer instead of about twenty requests to Supabase; it adds the demo account trades itself with the
// visitor's login (they are not in this answer). Same rows as reading Supabase directly: the page works out the same numbers.
// ?fresh=<anything>: read again now. ?v=<mark>: read once per mark of the TradingView rows (/api/tv-sync "sig"), then cached.
import { createClient } from "@supabase/supabase-js";
import { gzipSync } from "zlib";
import { loadGolden } from "../../golden-demos/engine";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

// the last answer kept in this server's memory (own server, 20 Dec: no Vercel CDN there): a plain read gets it at once (rebuilt
// behind it when older than 60 s), the same ?v= mark too; reads that come at the same moment share one build
type Snap = { at: number; v: string; body: Uint8Array; readAt: string };
let last: Snap | null = null;
let building: Promise<Snap> | null = null;

async function build(v: string): Promise<Snap> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("no database settings");
  // the publishable key: exactly what a visitor's browser may read (no demo account trades)
  const d = await loadGolden(createClient(url, key, { auth: { persistSession: false } }), { live: false });
  if (d.error) throw new Error(d.error);
  // about 12 MB of JSON, about 1.5 MB compressed (a function answer may not be larger than 4.5 MB)
  // without the 1-minute and daily candles (/api/day-ranges failed): served, but not kept for a ?v= mark, so the next read tries again
  const snap: Snap = { at: Date.now(), v: d.four && d.d1 && Object.keys(d.d1).length ? v : "", body: new Uint8Array(gzipSync(Buffer.from(JSON.stringify({ ...d, live: [] })))), readAt: new Date().toISOString() };
  last = snap;
  return snap;
}

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, fresh = q.has("fresh"), v = /^[0-9a-f]{1,32}$/.test(q.get("v") ?? "") ? q.get("v")! : "";
  try {
    // a plain read never waits once a copy exists: an older copy (over 60 s) is served at once and a new one is built behind it
    const hit = last && !fresh && (v ? last.v === v : true) ? last : null;
    if (hit && !v && Date.now() - hit.at >= 60000 && !building) { building = build("").finally(() => { building = null; }); building.catch(() => undefined); }
    const out = hit ?? (await (building ??= build(v).finally(() => { building = null; })));
    return new Response(out.body.slice(), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Encoding": "gzip",
        // ?v=<mark of the rows>: the same mark = the same rows, kept a day (one read per change, shared by every page)
        "Cache-Control": fresh ? "no-store" : v ? "public, s-maxage=86400" : "public, s-maxage=60, stale-while-revalidate=600",
        "X-Read-At": out.readAt,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: msg === "no database settings" ? 500 : 502, headers: { "Cache-Control": "no-store" } });
  }
}
