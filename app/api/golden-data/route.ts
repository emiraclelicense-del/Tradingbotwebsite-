// GET /api/golden-data (17 Dec, speed): the script rows of the Golden Gate Updated page (Golden Bounce / Break / Rebound /
// Reclaim from tv_trades, with the same fixes, Part K readings, quiet days, H4 ADX and C1 bars) read ONCE on the server with
// loadGolden and kept for a minute (served at once while a newer copy is read in the background). The page reads this one
// compressed answer instead of about twenty database requests; it adds the demo account trades itself with the visitor's login
// (they are not in this answer). Same rows as reading the database directly: the page works out the same numbers.
// The kept copy lives in ../../golden-snapshot.ts (shared with the connector, 22 Dec). Sent as brotli (about 30 % smaller than
// gzip) once that is made, else gzip.
// ?fresh=<anything>: read again now. ?v=<mark>: read once per mark of the TradingView rows (/api/tv-sync "sig"), then cached.
// ?maxAge=<s>: a copy at most that old (the demo feed's minute round, 28 Dec).
import { goldenSnap } from "../../golden-snapshot";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, fresh = q.has("fresh"), v = /^[0-9a-f]{1,32}$/.test(q.get("v") ?? "") ? q.get("v")! : "";
  // ?maxAge=<seconds, 10-600> (28 Dec, demo feed): wait for a newer copy when the kept one is older (else served at once as before)
  const ma = Number(q.get("maxAge")), maxAgeMs = Number.isFinite(ma) && ma >= 10 && ma <= 600 ? ma * 1000 : undefined;
  try {
    const out = await goldenSnap({ fresh, v, maxAgeMs });
    const br = out.br && /\bbr\b/.test(request.headers.get("accept-encoding") ?? "") ? out.br : null;
    return new Response((br ?? out.body).slice(), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Encoding": br ? "br" : "gzip",
        Vary: "Accept-Encoding",
        // ?v=<mark of the rows>: the same mark = the same rows, kept a day (one read per change, shared by every page)
        "Cache-Control": fresh || maxAgeMs ? "no-store" : v ? "public, s-maxage=86400" : "public, s-maxage=60, stale-while-revalidate=600",
        "X-Read-At": out.readAt,
        "X-Mark": out.v,   // the mark of the TradingView rows this copy was read for ("" = none): the demo feed checks it (28 Dec)
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: msg === "no database settings" ? 500 : 502, headers: { "Cache-Control": "no-store" } });
  }
}
