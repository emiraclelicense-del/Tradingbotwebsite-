import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";

// TradingView "Golden Zones Log" script (Kaiser 17 Dec, item 1 "Missed zones") -> zone_log: every LuxAlgo internal order block the
// Golden scripts see, traded or not. Log only: the four Golden scripts, the bridge and the EAs are not involved.
// The alert webhook posts {"src":"zlog","token":"...","symbol":"XAUUSD","tf":"5","z":"<item>;<item>..."} with
// item = <zone id s>,<dir 1/-1>,<top>,<bottom>,<zone SL>,<marked s>,<first touch s>,<left the live list s>,<mitigated s>
// (blank = not yet), then (v1.01, 18 Dec) <touches n>,<touch s>|<touch s>|... = every touch of E1 while in the live list (a candle
// reaching E1 after one that did not), its count and the times (up to 20). The zone id is the OB candle's open time, the same id as the Golden rows (key ...|<id ms>).
// TradingView webhooks cannot send headers, so the token is in the body: it must equal M1_FEED_TOKEN (or EA_LOG_TOKEN).
// A zone sent again replaces its row (the script always sends the zone's newest state). The table is read only with the service
// key (connector tool "zones"); it has no public read policy.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function tokenOk(given: unknown, expected: string) {
  if (typeof given !== "string" || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const num = (v: string | undefined) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const at = (v: string | undefined, now: number) => { const s = num(v); return s !== null && s > 1e9 && s * 1000 <= now + 600000 ? new Date(s * 1000).toISOString() : null; };

export async function POST(request: Request) {
  const token = process.env.M1_FEED_TOKEN || process.env.EA_LOG_TOKEN, url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token || !url || !key) return Response.json({ error: "M1_FEED_TOKEN / SUPABASE_SERVICE_ROLE_KEY not set on the server" }, { status: 500 });

  let body: Record<string, unknown>;
  try { body = JSON.parse(await request.text()); } catch { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!tokenOk(body.token, token)) return Response.json({ error: "bad token" }, { status: 401 });

  const symbol = typeof body.symbol === "string" && /^[A-Z0-9._!-]{1,20}$/i.test(body.symbol) ? body.symbol.toUpperCase() : null;
  const tf = typeof body.tf === "string" && /^(\d{1,4}[SDWM]?|[DWM])$/.test(body.tf) ? body.tf : null;
  if (!symbol || !tf || typeof body.z !== "string") return Response.json({ error: "symbol, tf and z are required" }, { status: 400 });

  const now = Date.now(), seen = new Map<string, Record<string, unknown>>();
  for (const item of body.z.split(";")) {
    const p = item.split(",");
    const id = num(p[0]), dir = num(p[1]), top = num(p[2]), bottom = num(p[3]);
    if (id === null || id < 1e9 || (dir !== 1 && dir !== -1) || top === null || bottom === null || top < bottom) continue;
    const zid = id * 1000, k = `${symbol}|${tf}|${zid}`;
    const tn = num(p[9]), touches = (p[10] ?? "").split("|").map((x) => at(x, now)).filter((x): x is string => !!x).slice(0, 20);
    seen.set(k, { key: k, symbol, tf, zid, dir, top, bottom, sl: num(p[4]), marked_at: at(p[5], now), touched_at: at(p[6], now), out_at: at(p[7], now), mitigated_at: at(p[8], now), updated_at: new Date(now).toISOString(), src: null,
      ...(tn !== null ? { touch_n: Math.max(0, Math.round(tn)), touches: touches.join(",") } : {}) });
  }
  const rows = [...seen.values()];
  if (!rows.length) return Response.json({ ok: true, stored: 0 });
  if (rows.length > 300) return Response.json({ error: "too many zones in one call" }, { status: 400 });

  const db = createClient(url, key, { auth: { persistSession: false } });
  let { error } = await db.from("zone_log").upsert(rows, { onConflict: "key" });
  // the touch columns (18 Dec) not added to the table yet: store the zones without them, so no zone is lost
  // a zone TradingView sends is its own (src null), also when the row was rebuilt from the 1-minute candles before (18 Dec);
  // a table without the src column (the rebuild SQL not run) is written without it
  if (error && /\bsrc\b/.test(error.message)) ({ error } = await db.from("zone_log").upsert(rows.map(({ src: _s, ...r }) => r), { onConflict: "key" }));
  if (error && /touch_n|touches/.test(error.message)) ({ error } = await db.from("zone_log").upsert(rows.map(({ touch_n: _n, touches: _t, src: _s, ...r }) => r), { onConflict: "key" }));
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true, stored: rows.length });
}
