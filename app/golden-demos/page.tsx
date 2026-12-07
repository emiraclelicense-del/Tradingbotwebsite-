"use client";

import { useEffect, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";

// The four Golden Gate demo accounts (Kaiser 6-7 Dec): Golden Bounce, Golden Break, Golden Rebound, Golden Reclaim.
// 1) "From the script": Golden Bounce from the TradingView Golden Gate script history (tv_trades BGXI|..., every zone the
//    gate traded, 1 lot at E1, its virtual Golden Run / Strike / Split result) - available from late October.
// 2) "Live demo accounts": every trade the four EAs send to /api/ea-log (trade_entries), from the day they run.

type Play = "Golden Bounce" | "Golden Break" | "Golden Rebound" | "Golden Reclaim";
const PLAYS: Play[] = ["Golden Bounce", "Golden Break", "Golden Rebound", "Golden Reclaim"];

// time filter (Pakistan days, like the Golden Gate History page)
type DayMode = "today" | "yesterday" | "7" | "14" | "month" | "lastmonth" | "since" | "all" | "custom";
const DAY_OPTIONS: { value: DayMode; label: string }[] = [{ value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "month", label: "This month" }, { value: "lastmonth", label: "Last month" }, { value: "since", label: "Since 2 Nov" }, { value: "all", label: "All time" }, { value: "custom", label: "Date range" }];
const PKT = 5 * 3600000;
const pktMidnight = (ms: number) => Math.floor((ms + PKT) / 86400000) * 86400000 - PKT;
const pktMonthStart = (back: number) => { const d = new Date(Date.now() + PKT); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1) - PKT; };
const pktDayStart = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) - PKT;
const pktToday = () => new Date(Date.now() + PKT).toISOString().slice(0, 10);
const PAGE = 50;
const ALL_TFS = ["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30", "60"];
const TF_GROUPS: [string, string[]][] = [["M1–M6", ["1", "2", "3", "4", "5", "6"]], ["M10–M30", ["10", "12", "15", "20", "30"]]];
// forex sessions by the trade time, with US / UK summer time (same as the history pages)
type Session = "asian" | "london" | "newyork";
const SESSION_LABELS: Record<Session, string> = { asian: "Asian", london: "London", newyork: "New York" };
const nthSunday = (y: number, m: number, from: number) => { const d = new Date(Date.UTC(y, m, from)); d.setUTCDate(from + ((7 - d.getUTCDay()) % 7)); return d; };
const lastSunday = (y: number, m: number) => { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; };
const usSummer = (d: Date) => { const y = d.getUTCFullYear(); const a = nthSunday(y, 2, 8), b = nthSunday(y, 10, 1); a.setUTCHours(7); b.setUTCHours(6); return d >= a && d < b; };
const ukSummer = (d: Date) => { const y = d.getUTCFullYear(); const a = lastSunday(y, 2), b = lastSunday(y, 9); a.setUTCHours(1); b.setUTCHours(1); return d >= a && d < b; };
const sessionHours = (d: Date) => { const ny = usSummer(d) ? 12 : 13; return { ny, nyEnd: ny + 9, london: ukSummer(d) ? 7 : 8 }; };
const sessionOf = (iso: string): Session => { const d = new Date(iso), h = d.getUTCHours() + d.getUTCMinutes() / 60, s = sessionHours(d); return h >= s.ny && h < s.nyEnd ? "newyork" : h >= s.london && h < s.ny ? "london" : "asian"; };
const pktH = (gmt: number) => { const h = ((gmt + 5) % 24 + 24) % 24; return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`; };
const sessionRange = (v: Session) => { const s = sessionHours(new Date()); return v === "newyork" ? `${pktH(s.ny)}–${pktH(s.nyEnd)}` : v === "london" ? `${pktH(s.london)}–${pktH(s.ny)}` : `${pktH(s.nyEnd)}–${pktH(s.london)}`; };
const pktText = (iso: string) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" }) + " PKT" : "—");

// one row of the table, whatever the strategy / source
type Res = "win" | "be" | "loss" | "open" | "notraded";
const RES_LABEL: Record<Res, string> = { win: "WIN", be: "BREAKEVEN", loss: "LOSS", open: "OPEN", notraded: "NOT TRADED" };
const RES_TONE: Record<Res, string> = { win: "gain", be: "open", loss: "loss", open: "be", notraded: "be" };
const resOf = (v: number | null): Res => (v == null ? "open" : v > 0.5 ? "win" : v < -0.5 ? "loss" : "be");
type Row = { key: string; play: number; tf: string; side: string; t: string; res: Res; usd: number | null; entry: string; stop: string; exit: string; other: [string, number | string | null][]; move: string; tps: string[] };


type ScriptZone = { key: string; tf: string; side: string; touch: string; result: string; entry: string; sl: string; tp: string; vres: string; strike: number | null; split: number | null; run: number | null; candle: string };
// Golden RR Feed script result of one trigger (tv_trades GRB|... / GRC|..., virtual_info = the whole item)
type RrRow = { key: string; tf: string; side: string; trig: string; traded: boolean; why: string; gate: string; lvl: string; stp: string; d: number | null; own: number | null; v: (number | null)[]; mfe: number | null; mae: number | null; m5: boolean; beyond: string; brk: string; touch: string; ginp: string };
const RR_V = ["own runner (zone stop)", "other runner", "all out 1 zone", "all out 3 zones", "all out 4 zones", "100-pip stop on M5 close", "100-pip stop on touch"];
// Golden Break Script result of one breaker (tv_trades GBRK|...)
type BrRow = { key: string; tf: string; side: string; t: string; trig: boolean; why: string; entry: string; stp: string; tp: string; res: number | null; exit: string; size: string; speed: string; adx: string; v100c: number | null; v100t: number | null; mfe: number | null; mae: number | null; beyond: string; sess: string; touch: string; d: number | null; v1: number | null };
type Live = { id: string; date: string; created: string; bot: string; play: Play | null; tf: string; side: string; entry: string; result: string; usd: number | null; pips: number | null; golden: string[] };

const tfLabel = (tf: string) => (/^\d+$/.test(tf) ? (Number(tf) % 60 === 0 ? `H${Number(tf) / 60}` : `M${tf}`) : tf);
const usd = (v: number) => `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (x?: string) => (x != null && x !== "" && Number.isFinite(Number(x)) ? Number(x) : null);
const utc = (s?: string | null) => (s ? new Date(s).toISOString().slice(0, 16).replace("T", " ") : "");
const unixUtc = (x?: string) => (x && /^\d{9,11}$/.test(x) ? new Date(Number(x) * 1000).toISOString().slice(0, 16).replace("T", " ") : "");
const playOf = (bot: string): Play | null => PLAYS.find((p) => bot.includes(p)) ?? null;
// Monday of the week (UTC) of an ISO time
const weekOf = (iso: string) => { const d = new Date(iso); const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7))); return m.toISOString().slice(0, 10); };

// the golden field columns of each play (what the EA sends, "|" separated)
const GOLDEN_COLS: Record<Play, string[]> = {
  "Golden Bounce": ["exit profile", "TP1 time UTC", "TP1 price", "exit time UTC", "exit price", "exit reason", "P/L first half", "P/L second half", "Run: 2nd half at TP2", "virtual Strike", "virtual Split", "zone depth d", "session", "move for", "move against", "repeat", "virtual Run zone stop", "virtual 100p M5 close", "virtual 100p touch", "stop traded", "M5 close beyond (pips)", "virtual reasons"],
  "Golden Break": ["play", "zone depth d", "session", "entry level", "fill", "slippage", "spread", "exit time UTC", "exit price", "result", "move for", "move against", "repeat", "virtual 100p M5 close", "virtual 100p touch", "virtual reasons", "M5 close beyond (pips)"],
  "Golden Rebound": ["play", "trigger time UTC", "session", "gate", "entry level", "fill", "slippage", "spread", "stop traded", "exit time UTC", "exit price", "exit reason", "lot", "cost", "result", "repeat", "v own runner (zone stop)", "v other runner", "v all out 1 zone", "v all out 3 zones", "v all out 4 zones", "v 100p M5 close", "v 100p touch", "move for", "move against", "v M5 close beyond (pips)", "M5 close beyond (pips)", "virtual reasons", "gate inputs"],
  "Golden Reclaim": [],
};
GOLDEN_COLS["Golden Reclaim"] = GOLDEN_COLS["Golden Rebound"];
// the Golden Break EA v1.30 is the same engine as Rebound / Reclaim (the old Breaker-based build sent the shorter list above)
const BREAK_OLD = GOLDEN_COLS["Golden Break"];
GOLDEN_COLS["Golden Break"] = GOLDEN_COLS["Golden Rebound"];
const TIME_COLS = new Set(["TP1 time UTC", "exit time UTC", "trigger time UTC"]);

export default function GoldenDemosPage() {
  const [script, setScript] = useState<ScriptZone[]>([]);
  const [live, setLive] = useState<Live[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [brk, setBrk] = useState<BrRow[]>([]);
  const [rr, setRr] = useState<{ rb: RrRow[]; rc: RrRow[] }>({ rb: [], rc: [] });
  const [strat, setStrat] = useState<number>(-1);              // -1 = all four, else index in PLAYS
  const [demo, setDemo] = useState(false);                     // false = the TradingView script, true = the demo account EA
  const [tf, setTf] = useState<string[]>([]);
  const toggleTf = (v: string) => setTf((cur) => (v === "all" ? [] : cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));
  const [days, setDays] = useState<DayMode>("all");
  const [dFrom, setDFrom] = useState(() => new Date(Date.now() + PKT - 7 * 86400000).toISOString().slice(0, 10));
  const [dTo, setDTo] = useState(pktToday);
  const [session, setSession] = useState<"all" | Session>("all");
  const [side, setSide] = useState<"all" | "buy" | "sell">("all");
  const [res, setRes] = useState<"all" | Res>("all");
  const [page, setPage] = useState(0);

  useEffect(() => { document.body.dataset.theme = "dark"; }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      const rows: Record<string, unknown>[] = [];
      for (let from = 0; ; from += 1000) {
        const res = await supabase.from("tv_trades").select("key, tf, side, closed_at, opened_at, result, entry, stop_loss, take_profit, virtual_info")
          .like("key", "BGXI|%").gte("closed_at", "2026-10-01").order("closed_at", { ascending: true }).range(from, from + 999);
        if (res.error) { setError("Could not load the TradingView history."); break; }
        rows.push(...(res.data ?? []));
        if ((res.data ?? []).length < 1000) break;
      }
      const sz: ScriptZone[] = rows.filter((r) => String(r.result) !== "blocked").map((r) => {
        const v = String(r.virtual_info ?? "").split("|");
        return { key: String(r.key), tf: String(r.tf), side: String(r.side), touch: String(r.opened_at ?? r.closed_at), result: String(r.result), entry: String(r.entry ?? "").split(",")[0] ?? "", sl: String(r.stop_loss ?? ""), tp: String(r.take_profit ?? ""),
          vres: v[1] ?? "", strike: num(v[2]), split: num(v[3]), run: num(v[4]), candle: unixUtc(v[0]) };
      });
      const { data: eaRows, error: eaErr } = await supabase.from("trade_entries").select("*")
        .or("bot_name.ilike.%Golden Bounce%,bot_name.ilike.%Golden Break%,bot_name.ilike.%Golden Rebound%,bot_name.ilike.%Golden Reclaim%")
        .order("created_at", { ascending: false }).limit(5000);
      if (eaErr) setError("Could not load the demo account trades.");
      const lv: Live[] = (eaRows ?? []).map((r: Record<string, unknown>) => ({ id: String(r.id), date: String(r.trade_date ?? ""), created: String(r.created_at ?? ""), bot: String(r.bot_name ?? ""), play: playOf(String(r.bot_name ?? "")),
        tf: String(r.timeframe ?? ""), side: String(r.side ?? ""), entry: String(r.entry ?? ""), result: String(r.result ?? ""), usd: r.profit_usd == null ? null : Number(r.profit_usd), pips: r.pips == null ? null : Number(r.pips),
        golden: r.golden_info ? String(r.golden_info).split("|") : [] }));
      // Golden Rebound / Reclaim script results
      const rrRows: Record<string, unknown>[] = [];
      for (let from = 0; ; from += 1000) {
        const res = await supabase.from("tv_trades").select("key, tf, side, closed_at, virtual_info").or("key.like.GRB|%,key.like.GRC|%").order("closed_at", { ascending: true }).range(from, from + 999);
        if (res.error) break;
        rrRows.push(...(res.data ?? []));
        if ((res.data ?? []).length < 1000) break;
      }
      const toRr = (r: Record<string, unknown>): RrRow => {
        const p = String(r.virtual_info ?? "").split("|");
        return { key: String(r.key), tf: String(r.tf), side: String(r.side), trig: String(r.closed_at), traded: p[9] === "1", why: p[10] ?? "", gate: p[11] ?? "", lvl: p[7] ?? "", stp: p[8] ?? "", d: num(p[6]), own: num(p[12]),
          v: [13, 14, 15, 16, 17, 18, 19].map((i) => num(p[i])), mfe: num(p[20]), mae: num(p[21]), brk: unixUtc(p[22]), touch: unixUtc(p[23]), m5: p[24] === "1", beyond: p[25] ?? "", ginp: p[26] ?? "" };
      };
      const brRows: Record<string, unknown>[] = [];
      for (let from = 0; ; from += 1000) {
        const res = await supabase.from("tv_trades").select("key, tf, side, opened_at, closed_at, virtual_info").like("key", "GBRK|%").order("opened_at", { ascending: true }).range(from, from + 999);
        if (res.error) break;
        brRows.push(...(res.data ?? []));
        if ((res.data ?? []).length < 1000) break;
      }
      const toBr = (r: Record<string, unknown>): BrRow => {
        const p = String(r.virtual_info ?? "").split("|");
        return { key: String(r.key), tf: String(r.tf), side: String(r.side), t: String(r.opened_at ?? r.closed_at), trig: p[10] === "1", why: p[11] ?? "", entry: p[7] ?? "", stp: p[8] ?? "", tp: p[9] ?? "", res: num(p[12]), exit: unixUtc(p[13]), size: p[15] ?? "", speed: p[16] ?? "", adx: p[17] ?? "",
          v100c: num(p[19]), v100t: num(p[20]), mfe: num(p[21]), mae: num(p[22]), beyond: p[23] ?? "", sess: p[24] ?? "", touch: unixUtc(p[25]), d: num(p[6]), v1: num(p[26]) };
      };
      if (!alive) return;
      setBrk(brRows.map(toBr));
      setRr({ rb: rrRows.filter((r) => String(r.key).startsWith("GRB|")).map(toRr), rc: rrRows.filter((r) => String(r.key).startsWith("GRC|")).map(toRr) });
      setScript(sz); setLive(lv); setLoading(false);
    }
    // read what is stored, then let the website collect the newest TradingView alerts and read again
    load().then(() => fetch("/api/tv-sync", { method: "POST" })).catch(() => undefined).then(() => (alive ? load() : undefined));
    return () => { alive = false; };
  }, []);

  // filters shared by everything on the page (time, chart, session, side)
  const today = pktMidnight(Date.now());
  const [from, to] = days === "today" ? [today, Infinity] : days === "yesterday" ? [today - 86400000, today]
    : days === "all" ? [0, Infinity] : days === "since" ? [pktDayStart("2026-11-02"), Infinity] : days === "month" ? [pktMonthStart(0), Infinity] : days === "lastmonth" ? [pktMonthStart(1), pktMonthStart(0)]
    : days === "custom" ? [dFrom ? pktDayStart(dFrom) : 0, dTo ? pktDayStart(dTo) + 86400000 : Infinity] : [Date.now() - Number(days) * 86400000, Infinity];
  const dayLabel = days === "custom" ? `${dFrom || "…"} to ${dTo || "…"}` : DAY_OPTIONS.find((d) => d.value === days)?.label ?? days;
  const pass = (iso: string, rowTf: string, rowSide: string) => {
    const ms = Date.parse(iso);
    return Number.isFinite(ms) && ms >= from && ms < to && (tf.length === 0 || tf.includes(rowTf)) && (session === "all" || sessionOf(iso) === session) && (side === "all" || rowSide.toLowerCase() === side);
  };
  const demoTf = (s: string) => { const m = /^([MH])(\d+)$/i.exec(s.trim()); return m ? String(m[1].toUpperCase() === "H" ? Number(m[2]) * 60 : Number(m[2])) : s; };
  const sShown = script.filter((z) => pass(z.touch, z.tf, z.side));
  const lShown = live.filter((t) => pass(t.created || t.date, demoTf(t.tf), t.side));
  const brShown = brk.filter((x) => pass(x.t, x.tf, x.side));
  const rrOf = (which: "rbs" | "rcs") => (which === "rbs" ? rr.rb : rr.rc).filter((x) => pass(x.trig, x.tf, x.side));

  const sum = (xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);
  const sRun = sum(sShown.map((z) => z.run)), sStrike = sum(sShown.map((z) => z.strike)), sSplit = sum(sShown.map((z) => z.split));
  const weeks = (() => {
    const m = new Map<string, { n: number; run: number; strike: number; split: number }>();
    for (const z of sShown) { const w = weekOf(z.touch); const o = m.get(w) ?? { n: 0, run: 0, strike: 0, split: 0 }; o.n++; o.run += z.run ?? 0; o.strike += z.strike ?? 0; o.split += z.split ?? 0; m.set(w, o); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  })();
  const rrSum = (which: "rbs" | "rcs") => { const xs = rrOf(which), t = xs.filter((x) => x.traded); return { n: xs.length, traded: t.length, wins: t.filter((x) => (x.own ?? 0) > 0).length, usd: sum(t.map((x) => x.own)) }; };
  const rbS = rrSum("rbs"), rcS = rrSum("rcs");
  const brT = brShown.filter((x) => x.trig);
  const brS = { n: brShown.length, traded: brT.length, wins: brT.filter((x) => (x.res ?? 0) > 0).length, usd: sum(brT.map((x) => x.res)) };
  const per = (p: Play) => { const t = lShown.filter((x) => x.play === p); const closed = t.filter((x) => x.result !== "open"); return { n: t.length, open: t.length - closed.length, wins: closed.filter((x) => (x.usd ?? 0) > 0).length, closed: closed.length, usd: sum(closed.map((x) => x.usd)) }; };

  // the rows of one strategy, from the script or from its demo account
  const mv = (a: number | null, b: number | null) => (a == null && b == null ? "" : `+${a ?? "—"} / -${Math.abs(b ?? 0) || "—"}`);
  // take-profit prices: Bounce TP1 / TP2 of the script, Break its TP, Rebound / Reclaim first target (0.5 / 1 zone) + 1 / 3 / 4 zones
  const fx = (v: number) => v.toFixed(2);
  const rrTps = (x: RrRow, i: number) => { const l = num(x.lvl), d = x.d, dir = x.side.toLowerCase() === "buy" ? 1 : -1; if (l == null || d == null) return [];
    return [`TP1 (half) ${fx(l + dir * (i === 2 ? 0.5 : 1) * d)}`, `1 zone ${fx(l + dir * d)}`, `3 zones ${fx(l + dir * 3 * d)}`, `4 zones ${fx(l + dir * 4 * d)}`]; };
  const scriptRows = (i: number): Row[] => i === 0
    ? sShown.map((z) => ({ key: z.key + z.touch, play: 0, tf: z.tf, side: z.side, t: z.touch, res: resOf(z.run), usd: z.run, entry: z.entry, stop: z.sl, exit: z.vres || z.result, other: [["Golden Strike", z.strike], ["Golden Split", z.split]], move: "", tps: z.tp ? z.tp.split(/\s*\/\s*/).map((p, k) => `TP${k + 1} ${p}`) : [] }))
    : i === 1
      ? brShown.map((x) => ({ key: x.key, play: 1, tf: x.tf, side: x.side, t: x.t, res: x.trig ? resOf(x.res) : "notraded", usd: x.trig ? x.res : null, entry: x.entry, stop: x.stp, exit: x.why, other: [["Version 1 (TP / E4 / 4 h)", x.v1], ["100p stop M5 close", x.v100c], ["100p stop touch", x.v100t]], move: mv(x.mfe, x.mae), tps: x.tp ? [`TP1 (half) ${x.tp}`, "rest: runner"] : [] }))
      : rrOf(i === 2 ? "rbs" : "rcs").map((x) => ({ key: x.key, play: i, tf: x.tf, side: x.side, t: x.trig, res: x.traded ? resOf(x.own) : "notraded", usd: x.traded ? x.own : null, entry: x.lvl, stop: x.stp, exit: x.why || (x.m5 ? "M5 close 100p stop" : ""), other: [["All out 1 zone", x.v[2]], ["All out 3 zones", x.v[3]], ["All out 4 zones", x.v[4]], ["100p stop M5 close", x.v[5]]], move: mv(x.mfe, x.mae), tps: rrTps(x, i) }));
  const demoRows = (i: number): Row[] => lShown.filter((t) => t.play === PLAYS[i]).map((t) => ({ key: t.id, play: i, tf: demoTf(t.tf), side: t.side, t: t.created || t.date, res: t.result === "open" ? "open" : resOf(t.usd), usd: t.usd, entry: t.entry, stop: "",
    exit: (i === 0 ? t.golden[5] : t.golden.length === BREAK_OLD.length ? t.golden[9] : t.golden[11]) ?? t.result, other: [["Account", t.bot], ["Pips", t.pips]], move: "", tps: [] }));
  const rowsOf = (i: number) => (demo ? demoRows(i) : scriptRows(i));
  const statOf = (rows: Row[]) => {
    const traded = rows.filter((r) => r.res !== "notraded"), closed = traded.filter((r) => r.res !== "open");
    const wins = closed.filter((r) => r.res === "win").length;
    return { n: rows.length, traded: traded.length, closed: closed.length, wins, be: closed.filter((r) => r.res === "be").length, losses: closed.filter((r) => r.res === "loss").length,
      skipped: rows.length - traded.length, open: traded.length - closed.length, usd: sum(closed.map((r) => r.usd)) };
  };
  const all = (strat < 0 ? [0, 1, 2, 3] : [strat]).flatMap(rowsOf).sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
  const shown = res === "all" ? all : all.filter((r) => r.res === res);
  const st = statOf(all);
  const other = strat < 0 ? [0, 1, 2, 3].flatMap(demo ? scriptRows : demoRows) : (demo ? scriptRows : demoRows)(strat);
  const otherSt = statOf(other);
  // every chart: trades, win rate and P/L of each strategy (script or demo, the filters above)
  const tfTable = (() => {
    const ps = strat < 0 ? [0, 1, 2, 3] : [strat];
    const per = ps.map((i) => rowsOf(i).filter((r) => res === "all" || r.res === res));
    const tfs = ALL_TFS.filter((t) => per.some((rows) => rows.some((r) => r.tf === t)));
    return { ps, rows: tfs.map((t) => ({ tf: t, cells: per.map((rows) => statOf(rows.filter((r) => r.tf === t))) })), total: per.map((rows) => statOf(rows)) };
  })();
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const pageRows = shown.slice(Math.min(page, pages - 1) * PAGE, Math.min(page, pages - 1) * PAGE + PAGE);
  useEffect(() => { setPage(0); }, [strat, demo, tf, days, dFrom, dTo, session, side, res]);

  async function exportExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const sumWs = wb.addWorksheet("Summary");
    sumWs.columns = [{ width: 34 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }];
    sumWs.addRow(["Golden Gate demos", dayLabel, tf.length ? tf.map(tfLabel).join(" ") : "all charts", session === "all" ? "all sessions" : SESSION_LABELS[session], side === "all" ? "both sides" : side]).font = { bold: true, size: 14 };
    sumWs.addRow([]);
    sumWs.addRow(["Golden Bounce from the script (1 lot at E1)", "Zones", "Golden Run", "Golden Strike", "Golden Split"]).font = { bold: true };
    sumWs.addRow(["Total", sShown.length, Math.round(sRun * 100) / 100, Math.round(sStrike * 100) / 100, Math.round(sSplit * 100) / 100]);
    for (const [w, o] of weeks) sumWs.addRow([`Week of ${w}`, o.n, Math.round(o.run * 100) / 100, Math.round(o.strike * 100) / 100, Math.round(o.split * 100) / 100]);
    sumWs.addRow([]);
    sumWs.addRow(["Rebound / Reclaim from the script (1 lot)", "Triggers", "Traded", "Wins", "P/L traded (USD)"]).font = { bold: true };
    sumWs.addRow(["Golden Break (breakers armed / triggered)", brS.n, brS.traded, brS.wins, Math.round(brS.usd * 100) / 100]);
    sumWs.addRow(["Golden Rebound", rbS.n, rbS.traded, rbS.wins, Math.round(rbS.usd * 100) / 100]);
    sumWs.addRow(["Golden Reclaim", rcS.n, rcS.traded, rcS.wins, Math.round(rcS.usd * 100) / 100]);
    sumWs.addRow([]);
    sumWs.addRow(["Live demo accounts", "Trades", "Closed", "Wins", "P/L (USD)"]).font = { bold: true };
    for (const p of PLAYS) { const s = per(p); sumWs.addRow([p, s.n, s.closed, s.wins, Math.round(s.usd * 100) / 100]); }
    const zs = wb.addWorksheet("Bounce from the script", { views: [{ state: "frozen", ySplit: 1 }] });
    zs.columns = [["Zone ID", 30], ["Chart", 7], ["Side", 6], ["Candle time UTC", 17], ["Touch / fill time UTC", 17], ["Script result", 12], ["E1", 10], ["SL", 10], ["Take profit", 26], ["Virtual result", 14], ["Golden Run (USD)", 13], ["Golden Strike (USD)", 13], ["Golden Split (USD)", 13]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
    for (const z of sShown) zs.addRow([z.key.replace(/^BGXI\|/, "").replace(/\|/g, "-"), tfLabel(z.tf), z.side.toUpperCase(), z.candle, utc(z.touch), z.result, num(z.entry) ?? z.entry, num(z.sl) ?? z.sl, z.tp, z.vres, z.run ?? "", z.strike ?? "", z.split ?? ""]);
    const bw = wb.addWorksheet("Break from the script", { views: [{ state: "frozen", ySplit: 1 }] });
    bw.columns = [["Zone ID", 30], ["Chart", 7], ["Breaker side", 8], ["First touch UTC", 17], ["Fill / touch UTC", 17], ["d ($)", 8], ["Stop entry", 10], ["SL (E4)", 10], ["TP", 10], ["Triggered", 8], ["Exit / why", 26], ["Result runner exit, 1 lot (USD)", 12], ["Exit UTC", 17], ["Size", 6], ["Speed15", 8], ["H1 ADX", 7], ["Session", 9],
      ["Virtual 100-pip stop on M5 close (USD)", 14], ["Virtual 100-pip stop on touch (USD)", 14], ["Move for ($)", 9], ["Move against ($)", 9], ["M5 close beyond the stop (pips)", 11], ["Virtual version 1: all out at TP / SL E4 / 4 h (USD)", 14]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
    for (const x of brShown) bw.addRow([x.key.replace(/^GBRK\|/, "").replace(/\|/g, "-"), tfLabel(x.tf), x.side.toUpperCase(), x.touch, utc(x.t), x.d ?? "", num(x.entry) ?? x.entry, num(x.stp) ?? x.stp, num(x.tp) ?? x.tp, x.trig ? "yes" : "no", x.why, x.res ?? "", x.exit, x.size, num(x.speed) ?? x.speed, num(x.adx) ?? x.adx, x.sess, x.v100c ?? "", x.v100t ?? "", x.mfe ?? "", x.mae ?? "", x.beyond, x.v1 ?? ""]);
    for (const [nm, which] of [["Rebound from the script", "rbs"], ["Reclaim from the script", "rcs"]] as const) {
      const ws = wb.addWorksheet(nm, { views: [{ state: "frozen", ySplit: 1 }] });
      ws.columns = [["Zone ID", 30], ["Chart", 7], ["Trade side", 7], ["First touch UTC", 17], ["Break UTC", 17], ["Trigger UTC", 17], ["d ($)", 8], ["Entry level", 10], ["Stop", 10], ["Traded", 7], ["Why not", 30], ["Gate", 7], ["Result own exit (USD)", 13],
        ...RR_V.map((v) => [`Virtual ${v} (USD)`, 13]), ["Move for ($)", 9], ["Move against ($)", 9], ["Stop traded", 12], ["M5 close beyond the stop (pips)", 11], ["Gate inputs (base, gap14, gap50, struct M30, struct H1, fast M15, fast H1, fast, M30 EMA, zone break, rule, trend used, pot, session, H1 ADX)", 60]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
      for (const x of rrOf(which)) ws.addRow([x.key.replace(/^GR[BC]\|/, "").replace(/\|/g, "-"), tfLabel(x.tf), x.side.toUpperCase(), x.touch, x.brk, utc(x.trig), x.d ?? "", num(x.lvl) ?? x.lvl, num(x.stp) ?? x.stp, x.traded ? "yes" : "no", x.why, x.gate, x.own ?? "", ...x.v.map((v) => v ?? ""), x.mfe ?? "", x.mae ?? "", x.m5 ? "M5 close 100p" : "zone", x.beyond, x.ginp]);
    }
    for (const p of PLAYS) {
      const ws = wb.addWorksheet(p, { views: [{ state: "frozen", ySplit: 1 }] });
      const gc = GOLDEN_COLS[p];
      ws.columns = [["Date", 11], ["Account", 26], ["Chart", 7], ["Side", 6], ["Entry", 20], ["Result", 8], ["Pips", 8], ["P/L (USD)", 12], ...gc.map((c) => [c, c === "gate inputs" || c === "virtual reasons" ? 50 : 14])].map(([h, w]) => ({ header: String(h), width: Number(w) }));
      for (const t of lShown.filter((x) => x.play === p)) ws.addRow([t.date, t.bot, t.tf, t.side.toUpperCase(), t.entry, t.result, t.pips ?? "", t.usd ?? "", ...gc.map((c, k) => (TIME_COLS.has(c) ? unixUtc(t.golden[k]) : num(t.golden[k]) ?? t.golden[k] ?? ""))]);
    }
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `golden-demos-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
  }

  const cls = (v: number) => (v > 0 ? "positive" : v < 0 ? "negative" : "");
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const SRC = demo ? "Demo account" : "Script";

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">GOLDEN GATE · 4 STRATEGIES</p><h1>Golden <span>Demos</span></h1>
      <p className="subhead">The four Golden Gate strategies: Golden Bounce (first touch, gate trade), Golden Break (first touch, gate skip), Golden Rebound and Golden Reclaim (second touch after a broken zone). Script = the TradingView script of the strategy (every zone, 1 lot, runner exit: half at the first target, the rest stop at the fill, out on the M5 EMA50 close or the daily close). Demo account = the real trades of the strategy&apos;s EA on its MT5 demo account.</p></div></section>

    <section className="stats golden4" aria-label="The four strategies">
      {PLAYS.map((p, i) => {
        const s = statOf(scriptRows(i)), d = statOf(demoRows(i));
        return <article key={p} className={strat === i ? "active" : ""} onClick={() => setStrat(strat === i ? -1 : i)}>
          <span>{p}</span>
          <strong className={cls(s.usd)}>{s.closed ? usd(s.usd) : loading ? "…" : "no data yet"}</strong>
          <span>Script: {s.closed} trades{s.closed ? `, ${pct(s.wins, s.closed)} wins` : ""}{s.skipped ? `, ${s.skipped} not traded` : ""}</span>
          {i === 0 && sShown.length > 0 && <span>Strike {usd(sStrike)} · Split {usd(sSplit)}</span>}
          <span>Demo: {d.closed ? `${usd(d.usd)} (${d.closed} trades${d.open ? `, ${d.open} open` : ""})` : d.open ? `${d.open} open` : "no trades yet"}</span>
        </article>;
      })}
    </section>

    <section className="history-filters" aria-label="Filters">
      <fieldset className="time-filter"><legend>Strategy</legend><div className="time-filter-buttons">
        <button type="button" className={strat < 0 ? "active" : ""} aria-pressed={strat < 0} onClick={() => setStrat(-1)}>All 4</button>
        {PLAYS.map((p, i) => <button key={p} type="button" className={strat === i ? "active" : ""} aria-pressed={strat === i} onClick={() => setStrat(i)}>{p.replace("Golden ", "")}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Results from</legend><div className="time-filter-buttons">
        <button type="button" className={!demo ? "active" : ""} aria-pressed={!demo} onClick={() => setDemo(false)}>Script (TradingView)</button>
        <button type="button" className={demo ? "active" : ""} aria-pressed={demo} onClick={() => setDemo(true)}>Demo account (EA)</button>
      </div></fieldset>
      <fieldset className="time-filter"><legend>Timeframe (pick several)</legend><div className="time-filter-buttons">
        {["all", ...ALL_TFS].map((v) => { const on = v === "all" ? tf.length === 0 : tf.includes(v); return <button key={v} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => toggleTf(v)}>{v === "all" ? "All" : tfLabel(v)}</button>; })}
        {TF_GROUPS.map(([label, gr]) => { const on = tf.length === gr.length && gr.every((x) => tf.includes(x)); return <button key={label} type="button" className={`tv-tf-group${on ? " active" : ""}`} aria-pressed={on} onClick={() => setTf(on ? [] : gr)}>{label}</button>; })}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Time</legend><div className="time-filter-buttons">
        {DAY_OPTIONS.map(({ value, label }) => <button key={value} type="button" className={days === value ? "active" : ""} aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}
        {days === "custom" && <span className="tv-dates"><label>From <input type="date" value={dFrom} max={dTo || undefined} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => setDTo(e.target.value)} /></label></span>}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Session</legend><div className="time-filter-buttons">
        {(["all", "asian", "london", "newyork"] as const).map((v) => <button key={v} type="button" className={session === v ? "active" : ""} aria-pressed={session === v} onClick={() => setSession(v)} title={v === "all" ? undefined : `${SESSION_LABELS[v]}: ${sessionRange(v)} Pakistan time`}>{v === "all" ? "All" : <>{SESSION_LABELS[v]}<span className="tv-range">{sessionRange(v)}</span></>}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Side</legend><div className="time-filter-buttons">
        {([["all", "All"], ["buy", "Buy"], ["sell", "Sell"]] as const).map(([v, label]) => <button key={v} type="button" className={side === v ? "active" : ""} aria-pressed={side === v} onClick={() => setSide(v)}>{label}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Result</legend><div className="time-filter-buttons">
        {([["all", "All"], ["win", "Win"], ["be", "Breakeven"], ["loss", "Loss"], ["notraded", "Not traded"], ["open", "Open"]] as const).map(([v, label]) => <button key={v} type="button" className={res === v ? "active" : ""} aria-pressed={res === v} onClick={() => setRes(v)}>{label}</button>)}
      </div></fieldset>
    </section>

    <section className="stats tv-stats" aria-label="Results">
      <article><span>Trades ({SRC.toLowerCase()})</span><strong>{st.closed}</strong></article>
      <article><span>Win</span><strong className="positive">{st.wins}</strong></article>
      <article><span>Breakeven</span><strong>{st.be}</strong></article>
      <article><span>Loss</span><strong className="negative">{st.losses}</strong></article>
      <article><span>Not traded</span><strong>{st.skipped}</strong></article>
      <article><span>Win rate</span><strong>{pct(st.wins, st.closed)}</strong></article>
      <article><span>Total P/L ({SRC.toLowerCase()}, 1 lot)</span><strong className={cls(st.usd)}>{st.closed ? usd(st.usd) : "—"}</strong></article>
      <article><span>{demo ? "Script" : "Demo account"} P/L ({otherSt.closed} trades)</span><strong className={cls(otherSt.usd)}>{otherSt.closed ? usd(otherSt.usd) : "—"}</strong></article>
      <article><span>Open</span><strong>{st.open}</strong></article>
    </section>

    {error && <p className="notice">{error}</p>}
    <section className="table-card">
      <div className="table-title"><h2>{strat < 0 ? "All 4 strategies" : PLAYS[strat]} · {SRC}</h2><span className="tv-title-right">{loading ? "Loading…" : `${shown.length} row${shown.length === 1 ? "" : "s"}`}<button type="button" className="tv-export" disabled={loading} onClick={() => { exportExcel().catch(() => setError("Could not make the Excel file.")); }}>Export Excel</button></span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Time (Pakistan) / Chart / Session</th><th>Strategy</th><th>Side / Result</th><th>Entry / Stop</th><th>Take profit</th><th>Exit / why</th><th>P/L (1 lot)</th><th>Other results</th><th>Move +/- ($)</th></tr></thead>
        <tbody>{shown.length === 0 ? <tr><td className="empty" colSpan={9}>{loading ? "Loading…" : demo ? "No demo account trades yet - the EA sends its trades from the day it runs." : "No script results for these filters yet - they come when the strategy's TradingView alerts run."}</td></tr> : pageRows.map((r) => <tr key={r.key}>
          <td><b>{pktText(r.t)}</b><span className="entry-sub">XAUUSD · {tfLabel(r.tf)}</span><span className="entry-sub tv-session">{SESSION_LABELS[sessionOf(r.t)]} session</span></td>
          <td>{PLAYS[r.play]}</td>
          <td><span className={`pill ${r.side.toLowerCase() === "buy" ? "gain" : "loss"}`}>{r.side.toUpperCase()}</span><span className="cell-stack"><span className={`pill ${RES_TONE[r.res]}`}>{RES_LABEL[r.res]}</span></span></td>
          <td>{r.entry || "—"}{r.stop && <span className="entry-sub negative">Stop {r.stop}</span>}</td>
          <td className={r.tps.length ? "positive" : ""}>{r.tps.length ? r.tps.map((p) => <span key={p} className="entry-sub">{p}</span>) : "—"}</td>
          <td style={{ whiteSpace: "normal", minWidth: 160 }}>{r.exit || "—"}</td>
          <td className={cls(r.usd ?? 0)}><b>{r.usd == null ? "—" : usd(r.usd)}</b></td>
          <td>{r.other.map(([k, v]) => <span key={k} className="entry-sub">{k}: {typeof v === "number" ? <span className={cls(v)}>{usd(v)}</span> : v == null || v === "" ? "—" : v}</span>)}</td>
          <td>{r.move || "—"}</td></tr>)}</tbody></table></div>
      {shown.length > PAGE && <div className="pagination">
        <button type="button" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>← Previous</button>
        <span>Page {Math.min(page, pages - 1) + 1} of {pages} · rows {Math.min(page, pages - 1) * PAGE + 1}–{Math.min(shown.length, (Math.min(page, pages - 1) + 1) * PAGE)} of {shown.length}</span>
        <button type="button" disabled={page >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>Next →</button>
      </div>}
    </section>

    <section className="table-card">
      <div className="table-title"><h2>Every chart · {SRC}</h2><span className="tv-title-right">trades · win rate · P/L (1 lot)</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Chart</th>{tfTable.ps.map((i) => <th key={i}>{PLAYS[i]}</th>)}</tr></thead>
        <tbody>{tfTable.rows.length === 0 ? <tr><td className="empty" colSpan={1 + tfTable.ps.length}>{loading ? "Loading…" : "No results for these filters yet."}</td></tr> : <>
          {tfTable.rows.map((r) => <tr key={r.tf}><td><b>{tfLabel(r.tf)}</b></td>{r.cells.map((c, k) => <td key={k}>{c.closed ? <><b className={cls(c.usd)}>{usd(c.usd)}</b><span className="entry-sub">{c.closed} trades · {pct(c.wins, c.closed)} wins{c.skipped ? ` · ${c.skipped} not traded` : ""}</span></> : c.skipped ? <span className="entry-sub">{c.skipped} not traded</span> : "—"}</td>)}</tr>)}
          <tr><td><b>Total</b></td>{tfTable.total.map((c, k) => <td key={k}><b className={cls(c.usd)}>{c.closed ? usd(c.usd) : "—"}</b><span className="entry-sub">{c.closed} trades · {pct(c.wins, c.closed)} wins</span></td>)}</tr></>}</tbody></table></div>
    </section>

    {!demo && (strat === 0 || strat < 0) && weeks.length > 0 && <section className="table-card">
      <div className="table-title"><h2>Golden Bounce from the script, by week</h2></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Week of</th><th>Zones</th><th>Golden Run</th><th>Golden Strike</th><th>Golden Split</th></tr></thead>
        <tbody>{weeks.map(([w, o]) => <tr key={w}><td>{w}</td><td>{o.n}</td><td className={cls(o.run)}><b>{usd(o.run)}</b></td><td className={cls(o.strike)}>{usd(o.strike)}</td><td className={cls(o.split)}>{usd(o.split)}</td></tr>)}</tbody></table></div>
    </section>}
  </main>;
}
