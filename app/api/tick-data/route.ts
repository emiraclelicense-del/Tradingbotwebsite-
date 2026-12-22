import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import { TICK_COLS, TICK_INTS as INTS } from "../../tick-data/cols";

// Tick Data page (Kaiser 22 Dec) -> tick_summary: one row per minute (UTC) that sums up the ticks of that minute, for every symbol
// (gold from Dukascopy as XAUUSD_DUKA first; EURUSD, silver and others later), kept apart from the candle tables.
// POST {"token","symbol","source","rows":[[m, open, high, low, close, mid_open, mid_high, mid_low, mid_close, ticks, up, down,
//   spread_avg, spread_max, vol_sum, unchanged, max_gap_s], ...]}: upserted by (symbol, m), so a minute uploaded again replaces
//   the old row (never a second row). At most 5000 rows a call.
// POST {"token","delete":{"symbol","from"?,"to"?}}: the rows of that symbol from .. up to (not including) to (UTC); no from / to =
//   the whole symbol.
// GET ?symbol=&from=&to= : the rows as a CSV file (the columns of the upload), for the Export button.
// The token is the Upload key of the M1 Data page (M1_FEED_TOKEN, else EA_LOG_TOKEN). Reading needs no key (the table is public).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYM = /^[A-Z0-9_]{1,32}$/;

function tokenOk(given: unknown, expected: string) {
  if (typeof given !== "string" || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
const iso = (v: unknown) => { if (typeof v !== "string" || !v.trim()) return null; const s = v.trim(), t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : /[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s.replace(" ", "T") : `${s.replace(" ", "T")}Z`); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const db = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
};
const noTable = (m: string) => (m.includes("tick_summary") ? "the tick_summary table is not created yet (run the Tick data block of supabase-schema.sql)" : m);

export async function POST(request: Request) {
  const token = process.env.M1_FEED_TOKEN || process.env.EA_LOG_TOKEN, c = db();
  if (!token || !c) return Response.json({ error: "M1_FEED_TOKEN / SUPABASE_SERVICE_ROLE_KEY not set on the server" }, { status: 500 });
  let body: Record<string, unknown>;
  try { body = JSON.parse(await request.text()); } catch { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!tokenOk(body.token, token)) return Response.json({ error: "bad upload key" }, { status: 401 });

  if (body.delete !== undefined) {
    const d = (body.delete ?? {}) as Record<string, unknown>, symbol = String(d.symbol ?? "").toUpperCase(), from = iso(d.from), to = iso(d.to);
    if (!SYM.test(symbol)) return Response.json({ error: "delete.symbol = A-Z 0-9 _" }, { status: 400 });
    if ((d.from && !from) || (d.to && !to)) return Response.json({ error: "delete.from / delete.to = a UTC time or YYYY-MM-DD" }, { status: 400 });
    let q = c.from("tick_summary").delete({ count: "exact" }).eq("symbol", symbol);
    if (from) q = q.gte("m", from);
    if (to) q = q.lt("m", to);
    const { error, count } = await q;
    if (error) return Response.json({ error: noTable(error.message) }, { status: 500 });
    return Response.json({ ok: true, deleted: count ?? 0 });
  }

  const symbol = String(body.symbol ?? "").toUpperCase(), source = String(body.source ?? "").slice(0, 80);
  if (!SYM.test(symbol)) return Response.json({ error: "symbol = A-Z 0-9 _ (e.g. XAUUSD_DUKA)" }, { status: 400 });
  if (!Array.isArray(body.rows)) return Response.json({ error: "rows are required" }, { status: 400 });
  if (body.rows.length > 5000) return Response.json({ error: "at most 5000 rows in one call" }, { status: 400 });
  const now = new Date().toISOString(), rows: Record<string, string | number | null>[] = [], bad: string[] = [];
  for (const [i, a] of (body.rows as unknown[][]).entries()) {
    const m = Array.isArray(a) ? iso(String(a[0] ?? "")) : null;
    if (!m || a.length !== TICK_COLS.length) { if (bad.length < 5) bad.push(`row ${i + 1}`); continue; }
    const o: Record<string, string | number | null> = { symbol, m, source, loaded_at: now };
    let okRow = true;
    TICK_COLS.slice(1).forEach((k, j) => {
      const s = String(a[j + 1] ?? "").trim();
      if (s === "") { o[k] = null; return; }
      const v = Number(s);
      if (!Number.isFinite(v) || (INTS.has(k) && !Number.isInteger(v))) okRow = false; else o[k] = v;
    });
    if (!okRow) { if (bad.length < 5) bad.push(`row ${i + 1}`); continue; }
    rows.push(o);
  }
  if (bad.length) return Response.json({ error: `bad rows (m = a UTC minute, then 16 numbers; ticks / up / down / unchanged whole numbers): ${bad.join(", ")}` }, { status: 400 });
  if (!rows.length) return Response.json({ ok: true, stored: 0 });
  const { error } = await c.from("tick_summary").upsert(rows, { onConflict: "symbol,m" });
  if (error) return Response.json({ error: noTable(error.message) }, { status: 500 });
  return Response.json({ ok: true, stored: rows.length });
}

// Export: the rows of a symbol (from .. up to, not including, to; UTC) as CSV, read 1000 at a time in minute order
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, symbol = String(q.get("symbol") ?? "").toUpperCase(), from = iso(q.get("from")), to = iso(q.get("to")), c = db();
  if (!c) return Response.json({ error: "database settings missing" }, { status: 500 });
  if (!SYM.test(symbol)) return Response.json({ error: "symbol = A-Z 0-9 _" }, { status: 400 });
  const cols = TICK_COLS.join(","), enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      ctl.enqueue(enc.encode(cols + "\n"));
      let after = from, first = true;
      for (;;) {
        let r = c.from("tick_summary").select(cols).eq("symbol", symbol);
        if (after) r = first ? r.gte("m", after) : r.gt("m", after);
        if (to) r = r.lt("m", to);
        const { data, error } = await r.order("m", { ascending: true }).limit(1000);
        if (error) { ctl.enqueue(enc.encode(`# error: ${noTable(error.message)}\n`)); break; }
        const rows = (data ?? []) as unknown as Record<string, unknown>[];
        if (!rows.length) break;
        ctl.enqueue(enc.encode(rows.map((x) => TICK_COLS.map((k) => (k === "m" ? new Date(String(x.m)).toISOString().replace("T", " ").replace(".000Z", "+00:00") : x[k] ?? "")).join(",")).join("\n") + "\n"));
        after = String(rows[rows.length - 1].m); first = false;
        if (rows.length < 1000) break;
      }
      ctl.close();
    },
  });
  const name = `${symbol}_M1_summary${from ? `_${from.slice(0, 10)}` : ""}${to ? `_to_${to.slice(0, 10)}` : ""}.csv`;
  return new Response(stream, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
}
