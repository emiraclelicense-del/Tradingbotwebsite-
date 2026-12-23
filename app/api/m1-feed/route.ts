import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import { appendFile, readdir, readFile, rename, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { after } from "next/server";
import { actualsTick } from "../news-sync/actuals";
import { syncTv } from "../tv-sync/sync";
import { STORED_TFS, type Tf } from "../../m1-data/candles";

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
// 21 Dec: "tf" = the timeframe of an uploaded file (M1 default; M5, M15, M30, H1, H4 or D1 go to htf_candles, never m1_candles).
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

// Spool (22 Dec): the live candles the database could not store wait in <dir>/m1-spool.jsonl (one JSON line per call), dir =
// M1_SPOOL_DIR, else the folder above GOLDEN_VERSIONS_DIR (the server's data folder, the same for both site copies). Without
// either (Vercel) there is no spool and a failed call answers 500 as before. After each stored live call the spool is moved to
// a work file (so only one call takes it) and stored again; lines that still fail go back to the spool.
type Row = Record<string, unknown>;
const spoolDir = () => process.env.M1_SPOOL_DIR || (process.env.GOLDEN_VERSIONS_DIR ? dirname(process.env.GOLDEN_VERSIONS_DIR) : "");
async function spoolAdd(symbol: string, rows: Row[]) {
  const dir = spoolDir();
  if (!dir) return false;
  try { await appendFile(join(dir, "m1-spool.jsonl"), JSON.stringify({ symbol, rows }) + "\n"); return true; } catch { return false; }
}
async function spoolFlush(db: SupabaseClient) {
  const dir = spoolDir();
  if (!dir) return;
  const work: string[] = [];
  const mine = join(dir, `m1-spool.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.work`);
  try { await rename(join(dir, "m1-spool.jsonl"), mine); work.push(mine); } catch { /* no spool */ }
  // work files left by a call that stopped half way (older than 5 minutes)
  try {
    for (const f of await readdir(dir)) {
      if (!/^m1-spool\.\d+\.\w+\.work$/.test(f) || join(dir, f) === mine) continue;
      if (Date.now() - Number(f.split(".")[1]) > 300000) { const g = join(dir, f + ".old"); try { await rename(join(dir, f), g); work.push(g); } catch { /* taken */ } }
    }
  } catch { return; }
  for (const f of work) {
    let text = "";
    try { text = await readFile(f, "utf8"); } catch { continue; }
    const left: string[] = [];
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      try {
        const { rows } = JSON.parse(line) as { rows: Row[] };
        const { error } = await db.from("m1_candles").upsert(rows, { onConflict: "symbol,t", ignoreDuplicates: true });
        if (error) left.push(line);
      } catch { /* a broken line is dropped */ }
    }
    try { if (left.length) await appendFile(join(dir, "m1-spool.jsonl"), left.join("\n") + "\n"); await unlink(f); } catch { /* kept for the next call */ }
  }
}

export async function POST(request: Request) {
  const token = process.env.M1_FEED_TOKEN || process.env.EA_LOG_TOKEN, url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token || !url || !key) return Response.json({ error: "M1_FEED_TOKEN / SUPABASE_SERVICE_ROLE_KEY not set on the server" }, { status: 500 });

  let body: Record<string, unknown>;
  try { body = JSON.parse(await request.text()); } catch { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!tokenOk(body.token, token)) return Response.json({ error: "bad token" }, { status: 401 });

  const symbol = typeof body.symbol === "string" && /^[A-Z0-9._!-]{1,20}$/i.test(body.symbol) ? body.symbol.toUpperCase() : null;
  if (!symbol) return Response.json({ error: "symbol is required" }, { status: 400 });

  const tfIn = body.tf === undefined ? "M1" : String(body.tf).toUpperCase();
  if (tfIn !== "M1" && !(STORED_TFS as readonly string[]).includes(tfIn)) return Response.json({ error: `tf must be M1 or one of ${STORED_TFS.join(", ")}` }, { status: 400 });
  const htf = tfIn !== "M1" ? (tfIn as Tf) : null;

  // M1 Data page: take back a wrong CSV upload ({"delete":"csv-upload"}): only candles of that source are removed, never the feed
  // or delete a time range of every source ({"delete":{"from":ISO,"to":ISO,"source"?:name}}; from inclusive, to exclusive): the way to
  // replace wrong candles, since an upload keeps the minutes already stored
  // Kaiser 23 Dec: from / to may be left out (no from = from the first candle, no to = to the last one); {"count":{...}} with the
  // same fields only counts the candles (the page shows the number and asks before it deletes)
  const sel = (body.delete && typeof body.delete === "object" ? body.delete : body.count && typeof body.count === "object" ? body.count : null) as Record<string, unknown> | null;
  if (sel) {
    const d = sel, has = (v: unknown) => typeof v === "string" && v.trim() !== "";
    const from = has(d.from) ? Date.parse(String(d.from)) : -Infinity, to = has(d.to) ? Date.parse(String(d.to)) : Infinity;
    if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return Response.json({ error: "from / to = ISO times (to after from), or left out" }, { status: 400 });
    const src = d.source === undefined || d.source === "all" ? null : typeof d.source === "string" && /^[a-z0-9-]{1,30}$/.test(d.source) ? d.source : undefined;
    if (src === undefined) return Response.json({ error: "bad source" }, { status: 400 });
    const db = createClient(url, key, { auth: { persistSession: false } });
    const counting = !(body.delete && typeof body.delete === "object");
    const t = htf ? db.from("htf_candles") : db.from("m1_candles");
    let qd = counting ? t.select("t", { count: "exact", head: true }).eq("symbol", symbol) : t.delete({ count: "exact" }).eq("symbol", symbol);
    if (htf) qd = qd.eq("tf", htf);
    if (Number.isFinite(from)) qd = qd.gte("t", new Date(from).toISOString());
    if (Number.isFinite(to)) qd = qd.lt("t", new Date(to).toISOString());
    if (src) qd = qd.eq("source", src);
    const { error, count } = await qd;
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json(counting ? { ok: true, count: count ?? 0 } : { ok: true, deleted: count ?? 0 });
  }
  if (body.delete !== undefined) {
    if (body.delete !== "csv-upload") return Response.json({ error: "only csv-upload candles, or a time range, can be deleted" }, { status: 400 });
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { error, count } = htf
      ? await db.from("htf_candles").delete({ count: "exact" }).eq("symbol", symbol).eq("tf", htf).eq("source", "csv-upload")
      : await db.from("m1_candles").delete({ count: "exact" }).eq("symbol", symbol).eq("source", "csv-upload");
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ ok: true, deleted: count ?? 0 });
  }
  if (typeof body.c !== "string") return Response.json({ error: "symbol and c are required" }, { status: 400 });

  const SOURCES = ["tv", "oanda-export", "kaiser-file", "dukascopy", "csv-upload", "yahoo", "vix-rebuilt"];
  const source = body.source === undefined ? "tv" : SOURCES.includes(String(body.source)) ? String(body.source) : null;
  if (!source) return Response.json({ error: `source must be one of ${SOURCES.join(", ")}` }, { status: 400 });
  if (htf && source === "tv") return Response.json({ error: "the live feed is 1-minute only" }, { status: 400 });

  const now = Date.now();
  const rows = [];
  for (const item of body.c.split(";")) {
    const p = item.split(",");
    const t = n(p[0]), o = n(p[1]), h = n(p[2]), l = n(p[3]), c = n(p[4]);
    // a whole minute, not in the future, prices that make a candle
    if (t === null || t % 60 !== 0 || t * 1000 > now + 120000 || o === null || h === null || l === null || c === null || h < l) continue;
    rows.push({ symbol, ...(htf ? { tf: htf } : {}), t: new Date(t * 1000).toISOString(), o, h, l, c, v: n(p[5]), source });
  }
  if (!rows.length) return Response.json({ ok: true, stored: 0 });
  if (rows.length > 500) return Response.json({ error: "too many candles in one call" }, { status: 400 });

  const db = createClient(url, key, { auth: { persistSession: false } });
  // the live feed refreshes a candle; a back-fill script only adds the minutes not stored yet; Kaiser 23 Dec: a CSV file uploaded on
  // the M1 Data page replaces the candle of the same symbol, timeframe and open time (never a second one)
  const keep = source !== "tv" && source !== "csv-upload";
  const { error } = htf
    ? await db.from("htf_candles").upsert(rows, { onConflict: "symbol,tf,t", ignoreDuplicates: keep })
    : await db.from("m1_candles").upsert(rows, { onConflict: "symbol,t", ignoreDuplicates: keep });
  if (error) {
    // 22 Dec (Kaiser: 305 minutes lost 21-22 Dec while the database hung): a live candle the database refuses is kept in a file
    // on the server and stored by a later call, so a database outage no longer loses minutes
    if (!htf && source === "tv" && await spoolAdd(symbol, rows)) return Response.json({ ok: true, stored: 0, spooled: rows.length });
    return Response.json({ error: error.message }, { status: 500 });
  }
  if (!htf && source === "tv") after(() => spoolFlush(db));
  // every minute (the TradingView gold feed): news actuals; and the TradingView script rows from the bridge only where the server
  // has the CPU for it (own server: TV_SYNC_EVERY_MINUTE=1). 20 Dec: on Vercel Hobby it used up the CPU limit and the site was paused.
  if (source === "tv" && symbol === "XAUUSD")
    after(() => Promise.allSettled([actualsTick(db), ...(process.env.TV_SYNC_EVERY_MINUTE === "1" ? [syncTv({ minute: true })] : [])]).then(() => undefined));
  return Response.json({ ok: true, stored: rows.length });
}

// Kaiser 23 Dec: Export CSV of a selection (symbol, timeframe M1 or a stored one, from .. up to, not including, to; UTC; both may be
// left out), read 1000 at a time in time order: time_utc, open, high, low, close, volume, source (the columns the upload reads)
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return Response.json({ error: "database settings missing" }, { status: 500 });
  const symbol = String(q.get("symbol") ?? "").toUpperCase(), tf = String(q.get("tf") ?? "M1").toUpperCase(), src = q.get("source") ?? "all";
  if (!/^[A-Z0-9._!-]{1,20}$/.test(symbol)) return Response.json({ error: "symbol is required" }, { status: 400 });
  if (tf !== "M1" && !(STORED_TFS as readonly string[]).includes(tf)) return Response.json({ error: "bad tf" }, { status: 400 });
  if (src !== "all" && !/^[a-z0-9-]{1,30}$/.test(src)) return Response.json({ error: "bad source" }, { status: 400 });
  const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v.length === 10 ? `${v}T00:00:00Z` : v)).toISOString() : null);
  const from = day(q.get("from")), to = day(q.get("to"));
  const db = createClient(url, key, { auth: { persistSession: false } }), enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      ctl.enqueue(enc.encode("time_utc,open,high,low,close,volume,source\n"));
      let after = from, first = true;
      for (;;) {
        let r = (tf === "M1" ? db.from("m1_candles").select("t,o,h,l,c,v,source") : db.from("htf_candles").select("t,o,h,l,c,v,source").eq("tf", tf)).eq("symbol", symbol);
        if (src !== "all") r = r.eq("source", src);
        if (after) r = first ? r.gte("t", after) : r.gt("t", after);
        if (to) r = r.lt("t", to);
        const { data, error } = await r.order("t", { ascending: true }).limit(1000);
        if (error) { ctl.enqueue(enc.encode(`# error: ${error.message}\n`)); break; }
        const rows = (data ?? []) as { t: string; o: number; h: number; l: number; c: number; v: number | null; source: string | null }[];
        if (!rows.length) break;
        ctl.enqueue(enc.encode(rows.map((x) => `${new Date(x.t).toISOString().slice(0, 16).replace("T", " ")},${x.o},${x.h},${x.l},${x.c},${x.v ?? ""},${x.source ?? ""}`).join("\n") + "\n"));
        after = rows[rows.length - 1].t; first = false;
        if (rows.length < 1000) break;
      }
      ctl.close();
    },
  });
  const name = `${symbol}_${tf}${from ? `_${from.slice(0, 10)}` : ""}${to ? `_to_${new Date(Date.parse(to) - 86400000).toISOString().slice(0, 10)}` : ""}.csv`;
  return new Response(stream, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
}
