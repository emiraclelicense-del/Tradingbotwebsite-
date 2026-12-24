// GET /api/switch-snap?p=grid|harvest|signals (24 Dec, open list A1): the switch cards of one product as the server worked them
// out (scripts/switch-snap.ts, the VPS task GoldenSwitchSnap, every few minutes). 404 when there is none yet: the page then works
// them out itself as before.
import { readFile } from "node:fs/promises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DIR = process.env.SWITCH_SNAP_DIR || "C:\\sites\\data\\swsnap";

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams.get("p") ?? "";
  if (!["grid", "harvest", "signals"].includes(p)) return Response.json({ error: "p = grid, harvest or signals" }, { status: 400 });
  try {
    const body = await readFile(`${DIR}/${p}.json.gz`);
    return new Response(new Uint8Array(body), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Encoding": "gzip", "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "not worked out yet" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
}
