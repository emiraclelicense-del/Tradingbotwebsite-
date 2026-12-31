import { fillK } from "../../golden-demos/kfill";
import { createClient } from "@supabase/supabase-js";
import { createHash } from "crypto";
import { addDay, tradingDayEnd, tradingDayOf } from "../../trading-day";
import { LIVE_FILL } from "../../live-fill";
import { noteTvMark } from "../../tv-mark";
import { isSiteRow } from "../../golden-demos/site-rows";
import { armedNow, noteBreaks, siteRowNow, todaysSiteRows } from "../../site-rows-db";
import type { Heard } from "../../golden-demos/bounce-own";
import { keepHeard } from "../../heard-keep";
import { saveWaits } from "../../waits";
import { switchMark } from "../../switch-store";
import type { WGate } from "../../golden-demos/waiting";

// Webhook bridge -> tv_trades (TradingView History tab).
// Reads the bridge (env TV_BRIDGE_URL = "http://<server>/<topic>", kept secret: the same topic feeds the MT5 EAs)
// and stores every closed Pine trade:
//   "history" alerts : {"event":"history","symbol":"XAUUSD","tf":"5","trades":"<unix>|<code>|<side>|<best>|<runs>|<obId>|<E1,E2,E3,E4>|<SL>|<TP1/TP2/..>|<TPs hit>|<entries filled>|<max move from E1, pips>|<max against after the last fill, pips>|<trend 1 with / -1 against / 0>;..."}
//                      code 2 target, 1 BE after TP, 3 worked then SL, 0 fail
//   "result" alerts  : the full result at the candle close of a trade whose close went out live (the EA ignores them)
//   "close" alerts   : the live end of a trade, e.g. msg "TP2 ✓ TARGET (LIVE)", "SL | FAIL | AGAINST E1 12.0p | TREND WITH | RUNS E1 +8.5p"
// Flux OB script (newFlux.pine): its alerts carry "src":"flux" and (website-only mode) events flux_limits / flux_close ...
// that the MT5 EA ignores; they are stored with keys "FLUX|symbol|tf|OB id" (Flux OB History tab).
// Bounce Back Schedule script (bouncebackSchedule.pine: + session schedule / news pauses / P4): "src":"bsched", ids "_bs"
// -> keys "BSCHED|..." (own tab); its result 4 = closed at the session end 02:45 PKT (exit price in history field 21).
// Bounce Gate script (bouncebackGate.pine, the team's turn gates): "src":"bgate" + "combo" (e.g. "EX-GGv2.2"), ids "_xi" ...
// -> keys "BGXI|..." (one tab per combination); same items as Bounce Schedule + field 25 = the gate log (gate_info).
// Bounce Back OB script (bounceback.pine, its own strategy: OB Touch & Go traded only in the H1 ADX / trend pots P1-P3):
// its ids end with "_adx" (Touch & Go: "_tg") and its history items carry the pot (0-3) in field 19 where Touch & Go
// has the E1 fill time (unix s) -> stored with keys "BOUNCE|symbol|tf|OB id" (Bounce Back tab), never mixed.
// Called by the pages (on load, then every 5 minutes), once a day by the Vercel cron, and (18 Dec) every minute by the
// TradingView XAUUSD 1-minute feed (/api/m1-feed), so new rows arrive with no page open. Safe to call any time.
// Only rows that are new or changed are written (the answer's "trades" = how many).


type Row = { key: string; symbol: string; tf: string; side: string; closed_at: string; result: string; best_run: number | null; runs: string | null; entry: string | null; stop_loss: string | null; take_profit: string | null; tp_hit: number | null; filled: number | null; max_move: number | null; max_against: number | null; trend?: string | null; market?: string | null; adx?: number | null; after_sl?: number | null; after_sl_result?: string | null; opened_at?: string | null; pot?: string | null; exit_price?: number | null; reason?: string | null; er20?: number | null; range_ratio?: number | null; gate_info?: string | null; virtual_info?: string | null; from_history: boolean };

// The chart history (Pine) is the reference for time / result / runs / the ORIGINAL SL (a live close after TP1 carries the moved
// stop, entry + 10 pips - 7 Dec); a live close only adds the entry and SL,
// and fills the rest while the history for that trade has not arrived yet.
function merge(base: Row | undefined, add: Row): Row {
  if (!base) return add;
  const hist = add.from_history ? add : base.from_history ? base : add;
  const other = hist === add ? base : add;
  return { ...hist, best_run: hist.best_run ?? other.best_run, runs: hist.runs ?? other.runs,
    entry: add.entry ?? base.entry, stop_loss: hist.stop_loss ?? other.stop_loss, take_profit: add.take_profit ?? base.take_profit,
    tp_hit: hist.tp_hit ?? other.tp_hit, filled: hist.filled ?? other.filled, max_move: hist.max_move ?? other.max_move, max_against: hist.max_against ?? other.max_against, trend: hist.trend ?? other.trend ?? null, market: hist.market ?? other.market ?? null, adx: hist.adx ?? other.adx ?? null, after_sl: hist.after_sl ?? other.after_sl ?? null, after_sl_result: hist.after_sl_result ?? other.after_sl_result ?? null, opened_at: hist.opened_at ?? other.opened_at ?? null, pot: hist.pot ?? other.pot ?? null, exit_price: hist.exit_price ?? other.exit_price ?? null, reason: hist.reason ?? (other.reason === LIVE_FILL || isSiteRow(other) ? null : other.reason) ?? null, er20: hist.er20 ?? other.er20 ?? null, range_ratio: hist.range_ratio ?? other.range_ratio ?? null, gate_info: hist.gate_info ?? other.gate_info ?? null, virtual_info: pickV(hist.virtual_info, other.virtual_info), from_history: base.from_history || add.from_history };
}

const COLS = "key, symbol, tf, side, closed_at, result, best_run, runs, entry, stop_loss, take_profit, tp_hit, filled, max_move, max_against, from_history";
// 5 = Bounce Schedule: order block NOT traded, its first E1 touch was blocked (reason in the item)
const CODES: Record<string, string> = { "2": "target", "1": "be", "3": "worked", "0": "fail", "4": "closed", "5": "blocked" };
const int = (v: string | undefined) => (v && /^\d+$/.test(v) ? Number(v) : null);
const num = (v: string | undefined) => (v && Number.isFinite(Number(v)) ? Number(v) : null);
// trend at the first fill (H1 EMA 50/200, like the MT5 EA)
// market at the first fill (H1 ADX / EMA 50-200): 1 bullish, -1 bearish, 2 ranging
const marketOf = (v: string | undefined) => (v === "1" || /^bullish$/i.test(v ?? "") ? "bullish" : v === "-1" || /^bearish$/i.test(v ?? "") ? "bearish" : v === "2" || /^ranging$/i.test(v ?? "") ? "ranging" : null);
// after an SL: 1 = price came back to TP1 within the limit, 2 = went past the limit beyond E4
const afterSlOf = (v: string | undefined) => (v === "1" ? "tp1" : v === "2" ? "over" : null);
// E1 fill time (unix seconds) -> ISO
const unixIso = (v: string | undefined) => (v && /^\d{9,11}$/.test(v) ? new Date(Number(v) * 1000).toISOString() : null);
const trendOf = (v: string | undefined) => (v === "1" || /^with$/i.test(v ?? "") ? "with" : v === "-1" || /^against$/i.test(v ?? "") ? "against" : null);
// Bounce Back ADX / trend pot: 1 P1, 2 P2, 3 P3, 0 skip (history) or the text "P1" / "SKIP" (live alerts)
const potOf = (v: unknown) => { const s = String(v ?? ""); return /^[1-4]$/.test(s) ? `P${s}` : s === "0" ? "SKIP" : /^(P[1-4]|SKIP)$/i.test(s) ? s.toUpperCase() : null; };
// id of a live alert -> [OB id, Bounce Back?] ("1795..._tg" Touch & Go, "1795..._adx" Bounce Back)
const idOf = (id: unknown): [string, "tg" | "adx" | "bs"] | null => typeof id !== "string" ? null : id.endsWith("_tg") ? [id.slice(0, -3), "tg"] : id.endsWith("_adx") ? [id.slice(0, -4), "adx"] : id.endsWith("_bs") ? [id.slice(0, -3), "bs"] : null;
// Bounce Gate combination -> its id suffix / key prefix: "EX-GGv2.2" -> "xi" -> "BGXI|" (CL = c, EX = x; G0-G3 = 0-3, GGv2 g, GGv2.1 h, GGv2.2 i)
const GATE_SFX: Record<string, string> = { G0: "0", G1: "1", G2: "2", G3: "3", GGv2: "g", "GGv2.1": "h", "GGv2.2": "i" };
const gateSfx = (combo: unknown) => { const m = /^(CL|EX)-(.+)$/.exec(String(combo ?? "")); return m && GATE_SFX[m[2]] ? (m[1] === "EX" ? "x" : "c") + GATE_SFX[m[2]] : null; };
const gatePre = (sfx: string) => `BG${sfx.toUpperCase()}|`;
const fmt = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? String(v) : null);

// Bounce Gate virtual result "candle unix | result | Strike | Split | Run": a resolved one wins over "OPEN" / empty, and a real
// result wins over "NO 1-MIN DATA" (a re-sent history fills the trades TradingView had no 1-minute candles for, and never
// wipes a result that is stored already when TradingView no longer has the candles)
function pickV(a?: string | null, b?: string | null) {
  const res = (v?: string | null) => (v ? v.split("|")[1] ?? "" : "");
  const real = (v?: string | null) => !!v && res(v) !== "OPEN" && res(v) !== "" && res(v) !== "NO 1-MIN DATA";
  const done = (v?: string | null) => !!v && res(v) !== "OPEN" && res(v) !== "";
  return real(a) ? a! : real(b) ? b! : done(a) ? a! : done(b) ? b! : a || b || null;
}

// Start of the chart candle a close alert belongs to (the history table shows that time, not the alert time):
// an alert at a candle close (12:40:07 on M10, may come some seconds late) -> 12:30; a "(LIVE)" alert mid-candle (12:43) -> 12:40.
function candleOpen(tf: string, unix: number, live: boolean) {
  const secs = /^\d+$/.test(tf) ? Number(tf) * 60 : 0;
  return secs > 0 ? Math.floor(unix / secs) * secs - (live ? 0 : secs) : unix;
}

function closeResult(msg: string) {
  if (/SESSION END/i.test(msg)) return "closed";
  if (/TARGET/i.test(msg)) return "target";
  if (/(BE|SL) AFTER TP/i.test(msg)) return "be";
  if (/WORKED/i.test(msg)) return "worked";
  return "fail";
}

// 21 Dec (item 3, "past rows changed"): the Pine scripts send 31 days of history at every alert start, and a resend can come
// out different (the H1 ADX warm-up depends on where the chart's history starts; on one resend 23 / 25 Nov had no 1-minute data, so
// fills sat on the candle open). A Golden row of a trading day older than the last FREEZE_DAYS trading days is FROZEN: a value
// already stored is never overwritten (an empty one may still be filled in), and every value a resend would have changed goes to
// the change log (tv_trade_changes, once per key / column / new value) instead. TV_FREEZE_DAYS=0 on the server turns it off.
const FREEZE_DAYS = Number(process.env.TV_FREEZE_DAYS ?? 3);
const GOLDEN_KEY = /^(BGXI|GRB|GRC|GBRK)\|/;
const FROZEN_COLS = ["closed_at", "result", "best_run", "runs", "entry", "stop_loss", "take_profit", "tp_hit", "filled", "max_move", "max_against", "trend", "market", "adx",
  "after_sl", "after_sl_result", "opened_at", "pot", "exit_price", "reason", "er20", "range_ratio", "gate_info", "virtual_info"];
// the first trading day still open: today and the FREEZE_DAYS trading days before it (Monday to Friday) stay open
function freezeBefore(now = Date.now()) {
  let d = tradingDayOf(now), n = 0;
  while (n < FREEZE_DAYS) { d = addDay(d, -1); const w = new Date(`${d}T12:00:00Z`).getUTCDay(); if (w !== 0 && w !== 6) n++; }
  return d;
}
const emptyV = (v: unknown) => v == null || v === "";

// a stored row and the row built now hold the same values (times compared as instants, numbers as numbers)
function sameRow(old: Record<string, unknown> | undefined, now: Record<string, unknown>) {
  if (!old) return false;
  const norm = (v: unknown) => {
    if (v == null || v === "") return null;
    if (typeof v === "number" || typeof v === "boolean") return v;
    const s = String(v);
    if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s) && Number.isFinite(Date.parse(s))) return Date.parse(s);
    return s;
  };
  return Object.keys(now).every((c) => c in old && norm(old[c]) === norm(now[c]));
}

export async function syncTv(opt: { minute?: boolean } = {}) {
  const bridge = process.env.TV_BRIDGE_URL, url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!bridge || !url || !key) return Response.json({ error: "TV_BRIDGE_URL / SUPABASE_SERVICE_ROLE_KEY not set on the server" }, { status: 500 });
  const db = createClient(url, key, { auth: { persistSession: false } }), began = Date.now();

  // the bridge keeps its last ~2000 alerts (some hours to some days): read them all, upserts make repeats harmless
  const since = Math.floor(Date.now() / 1000) - 10 * 86400;
  let text: string;
  try {
    const res = await fetch(`${bridge.replace(/\/+$/, "")}/json?poll=1&since=${since}`, { cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (!res.ok) return Response.json({ error: `bridge answered HTTP ${res.status}` }, { status: 502 });
    text = await res.text();
  } catch {
    return Response.json({ error: "bridge not reachable" }, { status: 502 });
  }

  // The first Flux script version (26 Nov) sent its history WITHOUT "src":"flux": an item without src that is
  // exactly the same as an item of a Flux history (same chart) is that Flux trade, not a LuxAlgo one -> skipped.
  const fluxItems = new Set<string>();
  // Bounce Schedule: only the NEWEST history of each chart counts (the alert re-created with new rules re-sends 31 days);
  // older history alerts and live closes from before it are ignored, so trades the new rules skip do not come back.
  const schedHist = new Map<string, { t: number; first: number; last: number; body: string }[]>();
  for (const line of text.split("\n")) {
    try {
      const env = JSON.parse(line), a = env.event === "message" && env.message ? JSON.parse(env.message) : null;
      if (a && a.src === "flux" && a.event === "history" && typeof a.trades === "string" && typeof a.tf === "string")
        for (const item of a.trades.split(";")) fluxItems.add(`${a.tf}|${item}`);
      if (a && (a.src === "bsched" || a.src === "bgate") && a.event === "history" && typeof a.tf === "string" && typeof a.trades === "string" && typeof env.time === "number") {
        const ts = a.trades.split(";").map((it: string) => Number(it.split("|")[0])).filter((v: number) => Number.isFinite(v));
        const hk = a.src === "bgate" ? `${gateSfx(a.combo)}|${a.tf}` : a.tf;
        if (ts.length) schedHist.set(hk, [...(schedHist.get(hk) ?? []), { t: env.time, first: Math.min(...ts), last: Math.max(...ts), body: a.trades }]);
      }
    } catch { /* not JSON */ }
  }
  // start of the newest history run per chart: inside one run every batch continues after the previous one (newer trades);
  // a new run (alert created / restarted) starts again from the oldest trades. The same batch sent twice at once (two alerts) counts once.
  // TradingView runs a closed live candle twice, so one candle close can send TWO consecutive batches, and the bridge may list the
  // second one first: batches within 20 s are one group (oldest first .. newest last), so that order never looks like a new run.
  const schedFrom = new Map<string, number>();
  for (const [tf, list] of schedHist) {
    const h: { t: number; first: number; last: number; body: string }[] = [];
    for (const x of [...list].sort((p, q) => p.t - q.t)) {
      const p = h[h.length - 1];
      if (p && (x.t - p.t <= 20 || (p.body === x.body && x.t - p.t <= 60))) { p.first = Math.min(p.first, x.first); p.last = Math.max(p.last, x.last); p.body = x.body; }
      else h.push({ ...x });
    }
    let i = h.length - 1;
    while (i > 0 && h[i].first >= h[i - 1].last) i--;
    schedFrom.set(tf, h[i].t);
  }

  const rows = new Map<string, Row>();
  // "postsl" alerts: how far price went beyond E4 after the SL (key -> values), applied to the stored trade
  const postSl = new Map<string, { after_sl: number | null; after_sl_result: string | null }>();
  // Bounce Gate "virtual" alerts: the virtual result of a zone, resolved after its row went out
  const virt = new Map<string, string>();
  // original SL of each setup (its "limits" / "fill" alerts): a close alert carries the trailed BE SL instead
  const firstSl = new Map<string, string>();
  // E1 fill alert of each setup ("E1 LIMIT FILLED", live = the moment it filled): its time = opened, until the chart history brings the exact one
  const firstFill = new Map<string, number>();
  // 28 Dec (late entries): a Golden Bounce the script takes itself has its history item only when the script's own trade closes, minutes
  // after the entry. Its "E1 LIMIT FILLED" alert carries what the page needs to take it at once (side, levels, pot, released or
  // not), so the row is written at the fill as a running one; the script's own report replaces it
  const liveFills = new Map<string, { t: number; row: Row }>();
  // 28 Dec (waiting orders, on paper): the newest gate alert of each chart and the Bounce limits that are out now (app/waits.ts)
  const gates: Record<string, WGate> = {}, limitsOut = new Map<string, { t: number; on: boolean; ev: string; pot: string; rel: string }>(), lastSaid: Record<string, number> = {};
  let oldest = Infinity;   // the oldest message the bridge still holds (unix s)
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let env: { event?: string; time?: number; message?: string };
    let a: Record<string, unknown>;
    try { env = JSON.parse(line); if (env.event !== "message" || !env.message) continue; if (typeof env.time === "number") oldest = Math.min(oldest, env.time); a = JSON.parse(env.message); } catch { continue; }
    const symbol = typeof a.symbol === "string" ? a.symbol.replace(/^.*:/, "").toUpperCase() : "";
    const tf = typeof a.tf === "string" ? a.tf : "";
    if (!symbol || !tf) continue;
    // Golden RR Feed (GoldenRR_Feed.pine, "src":"rr"): only its "history" items are stored - the script result of Golden Rebound
    // (play 1, keys "GRB|...") and Golden Reclaim (play 2, "GRC|...") per zone; its zone / gate alerts are for the EA.
    // item: trigger unix|play|trade side|zone id|E1|SL|d|level|stop|traded|why|gate|own result|v0..v6|move for|move against|break|touch|2b|beyond|gate inputs
    if (a.src === "rr") {
      if (a.event === "gate" && symbol === "XAUUSD" && typeof a.buy === "string" && typeof a.sell === "string" && typeof a.t === "number" && !(gates[tf]?.t > a.t)) gates[tf] = { t: a.t, buy: a.buy, sell: a.sell, ...(typeof a.nb === "number" && typeof a.ne === "number" ? { nb: a.nb, ne: a.ne } : {}) };
      if (a.event === "history" && typeof a.items === "string")
        for (const item of a.items.split(";")) {
          const p = item.split("|"), unix = Number(p[0]);
          if (p.length < 27 || !Number.isFinite(unix) || (p[1] !== "1" && p[1] !== "2") || (p[2] !== "1" && p[2] !== "-1") || !p[3]) continue;
          const own = num(p[12]);
          const k = `${p[1] === "1" ? "GRB" : "GRC"}|${symbol}|${tf}|${p[3]}`;
          const at = new Date(unix * 1000).toISOString();
          rows.set(k, { key: k, symbol, tf, side: p[2] === "1" ? "buy" : "sell", closed_at: at, opened_at: at, result: p[9] === "1" ? (own == null ? "be" : own > 0 ? "target" : own < 0 ? "fail" : "be") : "blocked",
            best_run: null, runs: null, entry: p[7] || null, stop_loss: p[8] || null, take_profit: null, tp_hit: null, filled: null, max_move: num(p[20]), max_against: num(p[21]),
            reason: p[10] || null, gate_info: p[26] || null, virtual_info: item, from_history: true });
        }
      continue;
    }
    // Golden Break Script (GoldenBreak_Script.pine, "src":"brk"): the script result of every breaker ("GBRK|..."), history items only
    // item: time|breaker side|zone id|zone side|E1|SL|d|entry|SL E4|TP|triggered|why|result|exit unix|exit price|size|speed|adx|trend|v100 close|v100 touch|move for|move against|beyond|session|touch
    if (a.src === "brk") {
      if (a.event === "history" && typeof a.items === "string")
        for (const item of a.items.split(";")) {
          const p = item.split("|"), unix = Number(p[0]);
          if (p.length < 26 || !Number.isFinite(unix) || (p[1] !== "1" && p[1] !== "-1") || !p[2]) continue;
          const res = num(p[12]);
          const k = `GBRK|${symbol}|${tf}|${p[2]}`;
          // field 32 (Golden_Break v1.34, Rule 2): 2 = not placed, wrong side of the day's open (the result is a paper trade)
          const r2 = p[32] === "2";
          rows.set(k, { key: k, symbol, tf, side: p[1] === "1" ? "buy" : "sell", closed_at: unixIso(p[13]) ?? new Date(unix * 1000).toISOString(), opened_at: new Date(unix * 1000).toISOString(),
            result: p[10] === "1" && !r2 ? (res == null ? "be" : res > 0 ? "target" : res < 0 ? "fail" : "be") : "blocked", best_run: null, runs: null, entry: p[7] || null, stop_loss: p[8] || null, take_profit: p[9] || null,
            tp_hit: null, filled: null, max_move: num(p[21]), max_against: num(p[22]), adx: num(p[17]), reason: r2 ? "NOT PLACED: WRONG SIDE OF DAY'S OPEN" : p[11] || null, virtual_info: item, from_history: true });
        }
      continue;
    }
    // Flux OB script: own key space, event without its "flux_" prefix
    const flux = a.src === "flux" || (typeof a.event === "string" && a.event.startsWith("flux_"));
    if (flux && typeof a.event === "string") a.event = a.event.replace(/^flux_/, "");
    const pre = flux ? "FLUX|" : "";
    // Bounce Gate: its id ends with "_" + the combination suffix ("1795..._xi"), "src":"bgate" + "combo"
    const gsfx = a.src === "bgate" ? gateSfx(a.combo) : null;
    if (a.src === "bgate" && !gsfx) continue;
    const gid = typeof a.id === "string" && gsfx && a.id.endsWith(`_${gsfx}`) ? a.id.slice(0, -gsfx.length - 1) : null;
    const id: [string, string] | null = gid ? [gid, "bg"] : idOf(a.id);
    // live alerts: Bounce Back by its id ("_adx") or "src":"bounce"
    const lpre = gsfx ? gatePre(gsfx) : flux ? "FLUX|" : id?.[1] === "bs" || a.src === "bsched" ? "BSCHED|" : id?.[1] === "adx" || a.src === "bounce" ? "BOUNCE|" : "";

    const hk = gsfx ? `${gsfx}|${tf}` : tf;
    const oldSched = (a.src === "bsched" || gsfx != null) && typeof env.time === "number" && schedFrom.has(hk) && env.time < schedFrom.get(hk)!;
    if (oldSched) continue;
    // Bounce Schedule is traded on M1 .. D1 only: alerts of other charts (seconds, weekly ...) never reach its tab
    if ((lpre === "BSCHED|" || gsfx) && !((/^\d+$/.test(tf) && Number(tf) >= 1 && Number(tf) <= 1440) || tf === "D" || tf === "1D")) continue;
    // 30 Dec: the newest message of each chart's Golden Bounce alert, whatever it says (golden-demos/bounce-own.ts: is the alert silent?)
    if (lpre === "BGXI|" && symbol === "XAUUSD" && typeof env.time === "number" && !(lastSaid[tf] >= env.time)) lastSaid[tf] = env.time;
    if (a.event === "history" && typeof a.trades === "string") {
      for (const item of a.trades.split(";")) {
        if (!flux && fluxItems.has(`${tf}|${item}`)) continue;
        const [t, code, side, best, runs, obId, lims, sl, tps, hit, fil, move, against, trd, mk, ax, psl, psq, op, op2, ex, why, er, rr, gi, ...vparts] = item.split("|");
        // Bounce Back: field 19 is its pot (one digit 0-3), Touch & Go has the E1 fill time there (unix s, or empty)
        const bs = !flux && (a.src === "bsched" || gsfx != null);
        const bounce = !flux && (bs || a.src === "bounce" || /^[0-3]$/.test(op ?? ""));
        const hp = flux ? pre : gsfx ? gatePre(gsfx) : bs ? "BSCHED|" : bounce ? "BOUNCE|" : "";
        const unix = Number(t);
        if (!Number.isFinite(unix) || !CODES[code] || (side !== "1" && side !== "-1")) continue;
        const k = `${hp}${symbol}|${tf}|${obId || `t${unix}`}`;
        rows.set(k, merge(rows.get(k), { key: k, symbol, tf, side: side === "1" ? "buy" : "sell", closed_at: new Date(unix * 1000).toISOString(), result: CODES[code],
          best_run: best ? Number(best) : null, runs: runs || null, entry: lims ? lims.split(",").join(", ") : null, stop_loss: sl || null,
          take_profit: tps ? tps.split("/").join(" / ") : null, tp_hit: int(hit), filled: int(fil), max_move: num(move), max_against: num(against), trend: trendOf(trd), market: marketOf(mk), adx: num(ax), after_sl: psq === "1" || psq === "2" ? num(psl) : null, after_sl_result: afterSlOf(psq), opened_at: unixIso(bounce ? op2 : op), pot: bounce ? potOf(op) : null, exit_price: bs ? num(ex) : null, reason: bs ? why || "" : null, er20: bs ? num(er) : null, range_ratio: bs ? num(rr) : null, gate_info: gsfx && gi ? gi : null, virtual_info: gsfx && vparts.length >= 2 && vparts[0] ? vparts.join("|") : null, from_history: true }));
      }
      continue;
    }
    if (lpre === "BGXI|" && symbol === "XAUUSD" && id && typeof env.time === "number" && ["limits", "cancel", "fill", "close", "result"].includes(String(a.event))) {
      const k = `${lpre}${symbol}|${tf}|${id[0]}`, was = limitsOut.get(k);
      if (!was || was.t <= env.time) limitsOut.set(k, { t: env.time, on: a.event === "limits", ev: String(a.event), pot: potOf(a.pot) ?? "SKIP", rel: a.rel === "B" || a.rel === "C" ? a.rel : "" });
    }
    if ((a.event === "limits" || a.event === "fill") && id && fmt(a.sl)) {
      const k = `${lpre}${symbol}|${tf}|${id[0]}`;
      if (a.event === "limits" || !firstSl.has(k)) firstSl.set(k, fmt(a.sl)!);
      if (a.event === "fill" && typeof a.filled === "number" && a.filled >= 1 && typeof env.time === "number" && !(firstFill.get(k)! <= env.time)) firstFill.set(k, env.time);
      if (a.event === "fill" && lpre === "BGXI|" && typeof a.filled === "number" && a.filled >= 1 && typeof env.time === "number" && /^\d+$/.test(tf) && (a.side === "buy" || a.side === "sell") && Array.isArray(a.limits) && !liveFills.has(k)) {
        const nums = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : []), lims = nums(a.limits), pot = potOf(a.pot), rel = a.rel === "B" || a.rel === "C" ? a.rel : "";
        // the gate line of the row: the pot, and (a skipped pot not released = the moving day let it in, 2 x H1 ATR or more from the day's open)
        const g = new Array(33).fill(""); g[29] = "NONE"; g[31] = pot ?? "SKIP";
        const at = new Date(env.time * 1000).toISOString();
        if (lims.length) liveFills.set(k, { t: env.time, row: { key: k, symbol, tf, side: a.side, closed_at: at, opened_at: at, result: "be", best_run: null, runs: null, entry: lims.join(", "), stop_loss: fmt(a.sl), take_profit: nums(a.tp).join(" / ") || null,
          tp_hit: null, filled: a.filled, max_move: null, max_against: null, pot, reason: LIVE_FILL, gate_info: `${g.join(",")}~-1~0~0~${(pot ?? "SKIP") === "SKIP" && !rel ? "2.00" : ""}~~0~${rel}`,
          virtual_info: `${candleOpen(tf, env.time, true)}|OPEN|||`, from_history: false } });
      }
      continue;
    }
    if (a.event === "virtual" && id && typeof a.v === "string") { virt.set(`${lpre}${symbol}|${tf}|${id[0]}`, a.v); continue; }
    if (a.event === "postsl" && id) {
      const msg = typeof a.msg === "string" ? a.msg : "";
      const res = /TP1 REACHED/i.test(msg) ? "tp1" : /NO TP1/i.test(msg) ? "over" : null;
      if (res) postSl.set(`${lpre}${symbol}|${tf}|${id[0]}`, { after_sl: num(/AFTER SL ([\d.]+)/i.exec(msg)?.[1]), after_sl_result: res });
      continue;
    }
    if ((a.event === "close" || a.event === "result") && id && (a.side === "buy" || a.side === "sell") && typeof env.time === "number") {
      const msg = typeof a.msg === "string" ? a.msg : "";
      const k = `${lpre}${symbol}|${tf}|${id[0]}`;
      const limits = Array.isArray(a.limits) ? a.limits.filter((v): v is number => typeof v === "number") : [];
      const tps = Array.isArray(a.tp) ? a.tp.filter((v): v is number => typeof v === "number") : [];
      const runs = msg.includes("RUNS ") ? msg.slice(msg.indexOf("RUNS ") + 5).trim() : null;
      rows.set(k, merge(rows.get(k), { key: k, symbol, tf, side: a.side, closed_at: unixIso(/CLOSED (\d{9,11})/.exec(msg)?.[1]) ?? new Date(candleOpen(tf, env.time, /\(LIVE\)/i.test(msg)) * 1000).toISOString(), result: closeResult(msg),
        best_run: null, runs, entry: limits.length ? limits.join(", ") : null, stop_loss: firstSl.get(k) ?? fmt(a.sl), take_profit: tps.length ? tps.join(" / ") : null,
        tp_hit: /TARGET/i.test(msg) ? tps.length : Number(/AFTER TP(\d+)/i.exec(msg)?.[1] ?? 0), filled: typeof a.filled === "number" ? a.filled : null, max_move: null, max_against: num(/AGAINST E\d+ ([\d.]+)p/i.exec(msg)?.[1]), trend: trendOf(/TREND (WITH|AGAINST)/i.exec(msg)?.[1]), market: marketOf(/MARKET (BULLISH|BEARISH|RANGING)/i.exec(msg)?.[1]), adx: num(/ADX ([\d.]+)/i.exec(msg)?.[1]), opened_at: unixIso(/OPENED (\d+)/i.exec(msg)?.[1]), exit_price: num(/EXIT ([\d.]+)/i.exec(msg)?.[1]), pot: lpre === "BOUNCE|" || lpre === "BSCHED|" || gsfx ? potOf(a.pot) ?? potOf(/POT (P[123]|SKIP)/i.exec(msg)?.[1]) : null, from_history: false }));
    }
  }

  // merge with what is stored already (an older sync may hold the history or the entry of the same trade)
  // (newer columns "trend" / "market": until they are added in Supabase the sync keeps working without them)
  // 28 Dec (late entries): the Golden Bounces the script skips as RANGING and the Golden Breaks, written by the site in the minute their
  // level is reached (the script reports them when its candle closes / at the day's close; its row then replaces the site's)
  // 30 Dec (M30 and H1 called silent though they had told their limits hours before): what was heard stays known after the
  // bridge has dropped the message (heard-keep.ts)
  let heard: Heard = { last: lastSaid, out: {} };
  if (Number.isFinite(oldest)) {
    const h = keepHeard({ at: Math.floor(began / 1000), from: oldest, last: lastSaid, gate: Object.fromEntries(Object.entries(gates).map(([k, g]) => [k, g.t])), out: Object.fromEntries(limitsOut) });
    heard = { last: h.last, from: h.from, gate: h.gate, out: h.out }; for (const [k, x] of Object.entries(h.out)) limitsOut.set(k, x);
  }
  const lim = [...limitsOut], own = await todaysSiteRows(db, gates, Object.fromEntries(lim.filter(([, x]) => x.ev !== "cancel")), new Set(lim.filter(([, x]) => x.ev === "limits" || x.ev === "fill").map(([k]) => k.split("|")[2])), heard).catch(() => []);
  const keys = [...new Set([...rows.keys(), ...postSl.keys(), ...firstFill.keys(), ...virt.keys(), ...own.map((r) => r.key)])];
  // the rows as stored now: a row that comes out the same is not written again (the minute sync stays light)
  const stored = new Map<string, Record<string, unknown>>();
  let extra = ["trend", "market", "adx", "after_sl", "after_sl_result", "opened_at", "pot", "exit_price", "reason", "er20", "range_ratio", "gate_info", "virtual_info"];
  for (let i = 0; i < keys.length; i += 200) {
    const read = (cols: string) => db.from("tv_trades").select(cols).in("key", keys.slice(i, i + 200));
    let { data, error } = await read([COLS, ...extra].join(", "));
    while (error && extra.some((c) => error!.message.includes(c))) {
      extra = extra.filter((c) => !error!.message.includes(c));
      ({ data, error } = await read([COLS, ...extra].join(", ")));
    }
    if (error) return Response.json({ error: error.message }, { status: 500 });
    for (const old of (data ?? []) as unknown as Row[]) { stored.set(old.key, old as unknown as Record<string, unknown>); const add = rows.get(old.key); rows.set(old.key, add ? merge(old, add) : old); }
  }
  for (const r of own) { const was = rows.get(r.key); if (was ? isSiteRow(was) && r.key.startsWith("GBRK|") : siteRowNow(r)) rows.set(r.key, r); }
  // 30 Dec: a Golden Break of the last days the script has not reported after its trading day (it does so at the day's close; site-rows-db.ts waits 75 minutes of trading more)
  const lateB = new Map<string, number>(), nowB = Date.now();
  for (const [k, r] of rows) { if (!k.startsWith("GBRK|") || !isSiteRow(r)) continue; const t = Date.parse(String(r.opened_at)); if (nowB - t < 5 * 86400000 && nowB > tradingDayEnd(tradingDayOf(t))) lateB.set(r.tf, Math.min(lateB.get(r.tf) ?? Infinity, Math.floor(t / 1000))); }
  noteBreaks([...lateB].sort((p, q) => Number(p[0]) - Number(q[0])).map(([tf, since]) => ({ kind: "break" as const, tf, since })));
  // a fill without a row yet (today's): written once the 1-minute candle before its minute is stored (the lot readings need it)
  const waiting = [...liveFills].filter(([k, f]) => (!rows.has(k) || isSiteRow(rows.get(k)!)) && tradingDayOf(f.t * 1000) === tradingDayOf(Date.now()));
  if (waiting.length) {
    const { data } = await db.from("m1_candles").select("t").eq("symbol", "XAUUSD").order("t", { ascending: false }).limit(1);
    const last = Math.floor(Date.parse(String((data as { t: string }[] | null)?.[0]?.t ?? "")) / 1000);
    for (const [k, f] of waiting) if (last >= f.t - (f.t % 60) - 60) rows.set(k, f.row);
  }
  for (const [k, t] of firstFill) { const r = rows.get(k); if (r && !r.opened_at) rows.set(k, { ...r, opened_at: new Date(t * 1000).toISOString() }); }
  for (const [k, v] of virt) { const r = rows.get(k); if (r) rows.set(k, { ...r, virtual_info: pickV(v, r.virtual_info) }); }
  for (const [k, v] of postSl) { const r = rows.get(k); if (r) rows.set(k, { ...r, after_sl: r.after_sl ?? v.after_sl, after_sl_result: r.after_sl_result ?? v.after_sl_result }); }
  // the freeze (item 3): a stored Golden row of a trading day before `cut` keeps every value it has; the changes go to the log
  const changes: { key: string; col: string; old_v: string; new_v: string }[] = [];
  if (FREEZE_DAYS > 0) {
    const cut = freezeBefore(), txt = (v: unknown) => (emptyV(v) ? "" : String(v));
    const nrm = (v: unknown) => { if (emptyV(v)) return null; if (typeof v === "number" || typeof v === "boolean") return String(v); const x = String(v); return /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x) && Number.isFinite(Date.parse(x)) ? String(Date.parse(x)) : x; };
    for (const [k, old] of stored) {
      if (!GOLDEN_KEY.test(k) || isSiteRow(old)) continue;   // a row of the site waits for the script's own
      const t = Date.parse(String(old.opened_at || old.closed_at || ""));
      if (!Number.isFinite(t) || tradingDayOf(t) >= cut) continue;
      const now = rows.get(k); if (!now) continue;
      const kept: Record<string, unknown> = { ...now };
      for (const c of FROZEN_COLS) {
        if (!(c in old) || emptyV(old[c])) continue;   // an empty value may be filled in
        const nv = (now as Record<string, unknown>)[c];
        if (nrm(nv) !== nrm(old[c])) { changes.push({ key: k, col: c, old_v: txt(old[c]), new_v: txt(nv) }); kept[c] = old[c]; }
      }
      rows.set(k, kept as Row);
    }
  }
  // a short mark of the Golden rows as they stand after this sync: a page that kept the last mark reads the data again when it
  // changes (also when the minute sync of /api/m1-feed wrote the change before the page asked)
  // 31 Dec: with the switches as they stand (switchMark): one turned on or off is worked out on every open page without a new row
  const at = (v: unknown) => (v ? String(Date.parse(String(v))) : "");
  const sig = createHash("sha1").update([...rows.values()].filter((r) => /^(BGXI|GRB|GRC|GBRK)\|/.test(r.key)).sort((p, q) => (p.key < q.key ? -1 : 1))
    .map((r) => [r.key, at(r.closed_at), r.result, at(r.opened_at), r.virtual_info ?? "", r.stop_loss ?? ""].join("|")).join(";")).update(switchMark()).digest("hex").slice(0, 16);
  const list = [...rows.values()].map((r) => {
    // a trade never closes before it opened (a live close / result can carry the candle open time)
    const out: Record<string, unknown> = { ...r, ...(r.opened_at && r.opened_at > r.closed_at ? { closed_at: r.opened_at } : {}) };
    for (const c of ["trend", "market", "adx", "after_sl", "after_sl_result", "opened_at", "pot", "exit_price", "reason", "er20", "range_ratio", "gate_info", "virtual_info"]) if (!extra.includes(c)) delete out[c];
    return out;
  }).filter((r) => !sameRow(stored.get(String(r.key)), r));
  // until the database allows result "closed" (Bounce Schedule, 02:45 PKT session end) / "blocked" (first touch not traded) those rows are left out,
  // so one new result never stops every other trade from being saved
  let skipped = 0;
  for (let i = 0; i < list.length; i += 500) {
    let part = list.slice(i, i + 500);
    let { error } = await db.from("tv_trades").upsert(part, { onConflict: "key" });
    // newest results first: "blocked" (first touch not traded), then "closed"
    for (const drop of ["blocked", "closed"]) {
      if (!error || !error.message.includes("result_check")) break;
      const keep = part.filter((r) => r.result !== drop);
      skipped += part.length - keep.length;
      part = keep;
      ({ error } = await db.from("tv_trades").upsert(part, { onConflict: "key" }));
    }
    if (error) return Response.json({ error: error.message }, { status: 500 });
  }
  // the change log of the frozen rows (never fails the sync; until the table exists in Supabase the changes are only counted)
  let logged: number | string = 0;
  if (changes.length) {
    const { error } = await db.from("tv_trade_changes").upsert(changes, { onConflict: "key,col,new_v", ignoreDuplicates: true });
    logged = error ? `not logged: ${error.message.includes("tv_trade_changes") ? "run the tv_trade_changes SQL in supabase-schema.sql" : error.message}` : changes.length;
  }
  // the Part K readings of the new Golden rows from the site's 1-minute candles (never fails the sync)
  let k: Record<string, unknown>;
  // (the minute sync reads them only when it wrote rows; the pages and the cron still read them every time, for the retries)
  if (opt.minute && !list.length) k = { skipped: "no new rows" };
  else try { k = await fillK(db); } catch (e) { k = { error: e instanceof Error ? e.message : String(e) }; }
  // the newest gold 1-minute candle (unix s): the demo feed works the trades out again at once when it changes (28 Dec)
  let m1 = 0;
  if (!opt.minute) try { const { data } = await db.from("m1_candles").select("t").eq("symbol", "XAUUSD").order("t", { ascending: false }).limit(1); m1 = data?.[0]?.t ? Math.floor(Date.parse(String(data[0].t)) / 1000) : 0; } catch { m1 = 0; }
  if (!opt.minute) try { await saveWaits(db, gates, armedNow(Object.fromEntries([...limitsOut].filter(([, x]) => x.on).map(([k, x]) => [k, { pot: x.pot, rel: x.rel }])))); } catch { /* on paper only: never fails the sync */ }
  noteTvMark(sig, began);   // the rows and their readings are stored: the open pages may read them (/api/tv-mark, 28 Dec)
  return Response.json({ ok: true, trades: list.length - skipped, sig, m1, k, ...(changes.length ? { frozen_changes: changes.length, logged } : {}), ...(skipped ? { skipped_closed: skipped, fix: "run the tv_trades_result_check SQL in supabase-schema.sql" } : {}) });
}
