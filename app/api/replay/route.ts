// GET /api/replay (Kaiser 22 Dec, items 8 and 9): the data of the Golden Replay page, in the shapes of Kaiser's replay page.
//   ?part=days                 the trading days from 26 Oct: [day, start minute, end minute, taken, result (lot used, after cost),
//                              wins, losses, skipped]; minutes = unix minutes, the day from 18:00 to 16:58 New York
//   ?part=candles&week=Monday  the gold 1-minute candles of that trading week: [unix minute, open, high, low, close, tick volume]
//   ?part=trades&week=Monday   the Golden Grid rows (taken and skipped) of that trading week: a header row, then one array a row
//   &sw=key:0,key:1            (days / trades) the Golden Grid with these switches turned off (0) or on (1), for "with / without"
// The work is in data.ts (shared with the connector's replay tool).
import { addDay } from "../../trading-day";
import { weekCandles } from "./candles";
import { HEAD, build, mondayOf, parseSw, weekTrades } from "./data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, part = q.get("part") ?? "days", week = q.get("week") ?? "";
  try {
    if (part === "candles") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || mondayOf(week) !== week) return Response.json({ error: "week = a Monday, yyyy-mm-dd" }, { status: 400 });
      const candles = await weekCandles(week);
      const past = Date.parse(`${addDay(week, 5)}T00:00:00Z`) < Date.now() - 86400000;
      return Response.json({ week, candles }, { headers: { "cache-control": past ? "public, max-age=3600" : "no-store" } });
    }
    const b = await build(parseSw(q.get("sw")));
    if (part === "days") return Response.json({ days: b.days, readAt: b.readAt }, { headers: { "cache-control": "no-store" } });
    if (part === "trades") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return Response.json({ error: "week = a Monday, yyyy-mm-dd" }, { status: 400 });
      const rows = await weekTrades(b, week);
      return Response.json({ week, trades: [HEAD, ...rows] }, { headers: { "cache-control": "no-store" } });
    }
    return Response.json({ error: "part = days, candles or trades" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: String(e instanceof Error ? e.message : e) }, { status: 500 });
  }
}
