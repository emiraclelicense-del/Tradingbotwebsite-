import { exitMin } from "../../exit-mark";
import { tvMark } from "../../tv-mark";

// GET /api/tv-mark: { sig, age } = the mark of the TradingView rows as the last sync left them and the seconds since it changed;
// sig "" = no sync in the last 90 seconds (the page then asks /api/tv-sync itself, as before). Reads nothing, costs nothing.
// c (29 Dec) = the candle minute (UTC minutes) a copy must reach to show the newest exit worked out from the candles (exit-mark.ts), 0 = none
// b (30 Dec) = the version of the website that runs (app/renew.ts)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const b = process.env.NEXT_PUBLIC_BUILD_STAMP ?? "";
export function GET() {
  const m = tvMark();
  return Response.json(m ? { sig: m.sig, age: Math.round((Date.now() - m.since) / 1000), c: exitMin(), b } : { sig: "", b }, { headers: { "Cache-Control": "no-store" } });
}
