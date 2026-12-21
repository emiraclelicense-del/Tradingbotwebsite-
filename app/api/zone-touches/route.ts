// The touch times of the zones (zones log) for the Golden Dashboard's conditions and zones sections: chart, zone id and the times
// the zone was touched, nothing else (no prices). zone_log is not readable with the publishable key, so the server reads it; the
// answer is kept 5 minutes in this server's memory.
import { createClient } from "@supabase/supabase-js";
import { loadZoneTouches, type ZoneTouch } from "../../dashboard/data-cond";

export const dynamic = "force-dynamic";
let last: { at: number; rows: ZoneTouch[] } | null = null;

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return Response.json({ error: "no database settings" }, { status: 503 });
  if (!last || Date.now() - last.at > 300000) {
    const rows = await loadZoneTouches(createClient(url, key, { auth: { persistSession: false } }));
    if (!rows) return Response.json({ error: "the zones log could not be read" }, { status: 502 });
    last = { at: Date.now(), rows: rows.map((z) => ({ tf: z.tf, zid: Number(z.zid), touches: z.touches })) };
  }
  return Response.json({ rows: last.rows }, { headers: { "Cache-Control": "public, max-age=300" } });
}
