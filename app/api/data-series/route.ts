import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";

// Data Series page (Kaiser 21 Dec) -> data_series: ONE table for every series that is not a price candle, 6 columns
// (series_id, as_of, available_from_utc, value, unit, source). The page converts each file in the browser (app/data-series/convert.ts)
// and posts {"token":"...","rows":[...]}; rows are upserted by (series_id, as_of), so a file uploaded twice is stored once and a
// corrected value replaces the old one. {"token":"...","delete":"SERIES_ID"} (or a list) removes whole series, or with "from" / "to" (as_of) a part of them. The token is the Upload key of the
// M1 Data page (M1_FEED_TOKEN, else EA_LOG_TOKEN). Reading needs no key (the table is public): the page and the connector read it.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function tokenOk(given: unknown, expected: string) {
  if (typeof given !== "string" || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
const ID = /^[A-Z0-9_]{1,64}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(request: Request) {
  const token = process.env.M1_FEED_TOKEN || process.env.EA_LOG_TOKEN, url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token || !url || !key) return Response.json({ error: "M1_FEED_TOKEN / SUPABASE_SERVICE_ROLE_KEY not set on the server" }, { status: 500 });
  let body: Record<string, unknown>;
  try { body = JSON.parse(await request.text()); } catch { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!tokenOk(body.token, token)) return Response.json({ error: "bad upload key" }, { status: 401 });
  const db = createClient(url, key, { auth: { persistSession: false } });

  // {"delete":"SERIES_ID"} or {"delete":["A","B",...]}: every row of those series; Kaiser 23 Dec: with "from" / "to" (as_of days,
  // both included; either may be left out) only that part of the series. {"count":...} with the same fields only counts the rows.
  if (body.delete !== undefined || body.count !== undefined) {
    const counting = body.delete === undefined, v = counting ? body.count : body.delete;
    const ids = (Array.isArray(v) ? v : [v]).map((x) => String(x).toUpperCase());
    if (!ids.length || ids.length > 500 || !ids.every((x) => ID.test(x))) return Response.json({ error: "delete = a series_id or a list of them" }, { status: 400 });
    const from = body.from == null || body.from === "" ? null : String(body.from), to = body.to == null || body.to === "" ? null : String(body.to);
    if ((from && !DAY.test(from)) || (to && !DAY.test(to)) || (from && to && to < from)) return Response.json({ error: "from / to = YYYY-MM-DD (as_of, both included), to not before from" }, { status: 400 });
    let q = counting ? db.from("data_series").select("series_id", { count: "exact", head: true }).in("series_id", ids) : db.from("data_series").delete({ count: "exact" }).in("series_id", ids);
    if (from) q = q.gte("as_of", from);
    if (to) q = q.lte("as_of", to);
    const { error, count } = await q;
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json(counting ? { ok: true, count: count ?? 0 } : { ok: true, deleted: count ?? 0 });
  }

  if (!Array.isArray(body.rows)) return Response.json({ error: "rows are required" }, { status: 400 });
  if (body.rows.length > 5000) return Response.json({ error: "at most 5000 rows in one call" }, { status: 400 });
  const rows = [], bad: string[] = [];
  for (const [i, r0] of (body.rows as Record<string, unknown>[]).entries()) {
    const r = r0 ?? {}, id = String(r.series_id ?? "").toUpperCase(), d = String(r.as_of ?? ""), av = Date.parse(String(r.available_from_utc ?? "")), v = Number(r.value);
    if (!ID.test(id) || !DAY.test(d) || !Number.isFinite(av) || r.value === null || r.value === "" || !Number.isFinite(v)) { if (bad.length < 5) bad.push(`row ${i + 1}`); continue; }
    rows.push({ series_id: id, as_of: d, available_from_utc: new Date(av).toISOString(), value: v, unit: String(r.unit ?? "").slice(0, 40), source: String(r.source ?? "").slice(0, 80), loaded_at: new Date().toISOString() });
  }
  if (bad.length) return Response.json({ error: `bad rows (series_id A-Z 0-9 _, as_of YYYY-MM-DD, available_from_utc a time, value a number): ${bad.join(", ")}` }, { status: 400 });
  if (!rows.length) return Response.json({ ok: true, stored: 0 });
  const { error } = await db.from("data_series").upsert(rows, { onConflict: "series_id,as_of" });
  if (error) return Response.json({ error: error.message.includes("data_series") ? "the data_series table is not created yet (run the Data series block of supabase-schema.sql)" : error.message }, { status: 500 });
  return Response.json({ ok: true, stored: rows.length });
}
