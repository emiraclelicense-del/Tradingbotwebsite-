import { alertWatch } from "../../site-rows-db";

// GET /api/alert-watch: { at, own, list: [{ kind, tf, since }] } = the TradingView alerts that are silent now (golden-demos/alert-watch.ts),
// own = the site writes the Golden Bounces of a silent chart itself. { list: [] } when this server has not looked. Reads nothing, costs nothing.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() { return Response.json(alertWatch() ?? { list: [] }, { headers: { "Cache-Control": "no-store" } }); }
