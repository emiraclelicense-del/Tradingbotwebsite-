import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { actualsTick } from "../news-sync/actuals";
import { syncTv } from "../tv-sync/sync";

// TradingView M1 Feed script -> m1_candles (raw 1-minute candles, M1 Data page).
// The alert webhook posts {"src":"m1","token":"...","symbol":"XAUUSD","c":"<open unix s>,<o>,<h>,<l>,<c>,<v>;..."}
// every minute (the candle that just closed) and, when the alert starts, the older candles of the chart (one hour per minute).
// TradingView webhooks cannot send headers, so the token is in the body: it must equal the Vercel env M1_FEED_TOKEN
// (or EA_LOG_TOKEN when M1_FEED_TOKEN is not set). Rows are upserted by (symbol, t), so a candle sent twice is stored once.
// Back-fill (15 Dec 2026): "source" = "oanda-export" (TradingView OANDA chart exports) or "kaiser-file" (Kaiser's 1-minute file)
// marks older candles loaded by hand; those never overwrite a candle already stored (the live feed stays as it came).
// "dukascopy" = Dukascopy 1-minute history (backfill_duka.py), "csv-upload" = a CSV file uploaded on the M1 Data page.
// "yahoo" = Yahoo Finance 1-minute history (backfill_yahoo.py, 16 Dec: the cash VIX, same prices as TradingView's VIX).
// "vix-rebuilt" = cash VIX minutes rebuilt where no real 1-minute history is free (1 Sep - about 17 Nov): the minute moves of
// the Dukascopy VIX CFD (VIXCFD), set to the level of the real cash VIX 5-minute (from 19 Oct) or 1-hour bars (backfill_yahoo.py).
// News (Kaiser 18 Dec): each live gold candle also starts, after the answer is sent, the minute check of the News actuals
// (the releases of the last 30 minutes still empty; nothing is read when there are none). It never changes the answer.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function tokenOk(given: unknown, expected: string) {
  if (typeof given !== "string" || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const n = (v: string | undefined) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

export async function POST(request: Request) {
  const token = process.env.M1_FEED_TOKEN || process.env.EA_LOG_TOKEN, url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token || !url || !key) return Response.json({ error: "M1_FEED_TOKEN / SUPABASE_SERVICE_ROLE_KEY not set on the server" }, { status: 500 });

  let body: Record<string, unknown>;
  try { body = JSON.parse(await request.text()); } catch { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!tokenOk(body.token, token)) return Response.json({ error: "bad token" }, { status: 401 });

  const symbol = typeof body.symbol === "string" && /^[A-Z0-9._!-]{1,20}$/i.test(body.symbol) ? body.symbol.toUpperCase() : null;
  if (!symbol) return Response.json({ error: "symbol is required" }, { status: 400 });

  // M1 Data page: take back a wrong CSV upload ({"delete":"csv-upload"}): only candles of that source are removed, never the feed
  if (body.delete !== undefined) {
    if (body.delete !== "csv-upload") return Response.json({ error: "only csv-upload candles can be deleted" }, { status: 400 });
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { error, count } = await db.from("m1_candles").delete({ count: "exact" }).eq("symbol", symbol).eq("source", "csv-upload");
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ ok: true, deleted: count ?? 0 });
  }
  if (typeof body.c !== "string") return Response.json({ error: "symbol and c are required" }, { status: 400 });

  const SOURCES = ["tv", "oanda-export", "kaiser-file", "dukascopy", "csv-upload", "yahoo", "vix-rebuilt"];
  const source = body.source === undefined ? "tv" : SOURCES.includes(String(body.source)) ? String(body.source) : null;
  if (!source) return Response.json({ error: `source must be one of ${SOURCES.join(", ")}` }, { status: 400 });

  const now = Date.now();
  const rows = [];
  for (const item of body.c.split(";")) {
    const p = item.split(",");
    const t = n(p[0]), o = n(p[1]), h = n(p[2]), l = n(p[3]), c = n(p[4]);
    // a whole minute, not in the future, prices that make a candle
    if (t === null || t % 60 !== 0 || t * 1000 > now + 120000 || o === null || h === null || l === null || c === null || h < l) continue;
    rows.push({ symbol, t: new Date(t * 1000).toISOString(), o, h, l, c, v: n(p[5]), source });
  }
  if (!rows.length) return Response.json({ ok: true, stored: 0 });
  if (rows.length > 500) return Response.json({ error: "too many candles in one call" }, { status: 400 });

  const db = createClient(url, key, { auth: { persistSession: false } });
  // the live feed refreshes a candle; a back-fill only adds the minutes not stored yet
  const { error } = await db.from("m1_candles").upsert(rows, { onConflict: "symbol,t", ignoreDuplicates: source !== "tv" });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  // every minute (the TradingView gold feed): news actuals; and the TradingView script rows from the bridge only where the server
  // has the CPU for it (own server: TV_SYNC_EVERY_MINUTE=1). 20 Dec: on Vercel Hobby it used up the CPU limit and the site was paused.
  if (source === "tv" && symbol === "XAUUSD")
    after(() => Promise.allSettled([actualsTick(db), ...(process.env.TV_SYNC_EVERY_MINUTE === "1" ? [syncTv({ minute: true })] : [])]).then(() => undefined));
  return Response.json({ ok: true, stored: rows.length });
}
