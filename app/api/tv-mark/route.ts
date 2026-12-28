import { tvMark } from "../../tv-mark";

// GET /api/tv-mark: { sig, age } = the mark of the TradingView rows as the last sync left them and the seconds since it changed;
// sig "" = no sync in the last 90 seconds (the page then asks /api/tv-sync itself, as before). Reads nothing, costs nothing.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const m = tvMark();
  return Response.json(m ? { sig: m.sig, age: Math.round((Date.now() - m.since) / 1000) } : { sig: "" }, { headers: { "Cache-Control": "no-store" } });
}
