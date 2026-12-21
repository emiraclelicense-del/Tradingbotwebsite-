// The zones log for the Golden Dashboard's zones section (H): the zones marked in a period (from / to, YYYY-MM-DD, UTC), with their
// prices and times as the connector's zones tool reads them. zone_log is not readable with the publishable key, so the server reads
// it; each period's answer is kept 5 minutes in this server's memory.
import { createClient } from "@supabase/supabase-js";
import { loadZoneRows } from "../../dashboard/data-zones";
import type { ZoneRow } from "../mcp/zones";

export const dynamic = "force-dynamic";
const kept = new Map<string, { at: number; rows: ZoneRow[] }>();
const ymd = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "");

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, from = ymd(q.get("from")), to = ymd(q.get("to")), k = `${from}|${to}`;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return Response.json({ error: "no database settings" }, { status: 503 });
  const hit = kept.get(k);
  if (hit && Date.now() - hit.at < 300000) return Response.json({ rows: hit.rows });
  const rows = await loadZoneRows(createClient(url, key, { auth: { persistSession: false } }), from, to);
  if (!rows) return Response.json({ error: "the zones log could not be read" }, { status: 502 });
  if (kept.size > 20) kept.clear();
  kept.set(k, { at: Date.now(), rows });
  return Response.json({ rows });
}
