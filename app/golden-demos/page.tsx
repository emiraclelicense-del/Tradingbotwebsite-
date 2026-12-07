"use client";

import { useEffect, useMemo, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";

// The four Golden Gate demo accounts (Kaiser 6-7 Dec): Golden Bounce, Golden Break, Golden Rebound, Golden Reclaim.
// 1) "From the script": Golden Bounce from the TradingView Golden Gate script history (tv_trades BGXI|..., every zone the
//    gate traded, 1 lot at E1, its virtual Golden Run / Strike / Split result) - available from late October.
// 2) "Live demo accounts": every trade the four EAs send to /api/ea-log (trade_entries), from the day they run.

type Play = "Golden Bounce" | "Golden Break" | "Golden Rebound" | "Golden Reclaim";
const PLAYS: Play[] = ["Golden Bounce", "Golden Break", "Golden Rebound", "Golden Reclaim"];
type Range = "since" | "month" | "lastmonth" | "7" | "all";
const RANGES: [Range, string][] = [["since", "Since 2 Nov"], ["month", "This month"], ["lastmonth", "Last month"], ["7", "7 days"], ["all", "All"]];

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

function rangeStart(r: Range): string | null {
  const now = new Date();
  if (r === "since") return "2026-11-02";
  if (r === "month") return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  if (r === "lastmonth") return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
  if (r === "7") return new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  return null;
}
function rangeEnd(r: Range): string | null {
  const now = new Date();
  return r === "lastmonth" ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10) : null;
}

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
  const [range, setRange] = useState<Range>("since");
  const [script, setScript] = useState<ScriptZone[]>([]);
  const [live, setLive] = useState<Live[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"script" | "brs" | "rbs" | "rcs" | Play>("script");
  const [brk, setBrk] = useState<BrRow[]>([]);
  const [rr, setRr] = useState<{ rb: RrRow[]; rc: RrRow[] }>({ rb: [], rc: [] });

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

  const start = rangeStart(range), end = rangeEnd(range);
  const inRange = (iso: string) => { const d = iso.slice(0, 10); return (!start || d >= start) && (!end || d < end); };
  const sShown = useMemo(() => script.filter((z) => inRange(z.touch)), [script, range]); // eslint-disable-line react-hooks/exhaustive-deps
  const lShown = useMemo(() => live.filter((t) => inRange(t.date || t.created)), [live, range]); // eslint-disable-line react-hooks/exhaustive-deps

  const sum = (xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);
  const sRun = sum(sShown.map((z) => z.run)), sStrike = sum(sShown.map((z) => z.strike)), sSplit = sum(sShown.map((z) => z.split));
  const sKnown = sShown.filter((z) => z.run != null), sWins = sKnown.filter((z) => (z.run ?? 0) > 0).length;
  const weeks = useMemo(() => {
    const m = new Map<string, { n: number; run: number; strike: number; split: number }>();
    for (const z of sShown) { const w = weekOf(z.touch); const o = m.get(w) ?? { n: 0, run: 0, strike: 0, split: 0 }; o.n++; o.run += z.run ?? 0; o.strike += z.strike ?? 0; o.split += z.split ?? 0; m.set(w, o); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [sShown]);
  const rrOf = (which: "rbs" | "rcs") => (which === "rbs" ? rr.rb : rr.rc).filter((x) => inRange(x.trig));
  const rrSum = (which: "rbs" | "rcs") => { const xs = rrOf(which), t = xs.filter((x) => x.traded); return { n: xs.length, traded: t.length, wins: t.filter((x) => (x.own ?? 0) > 0).length, usd: sum(t.map((x) => x.own)), allOwn: sum(xs.map((x) => (x.m5 ? x.v[5] : x.v[0]))) }; };
  const rbS = rrSum("rbs"), rcS = rrSum("rcs");
  const brShown = brk.filter((x) => inRange(x.t)), brT = brShown.filter((x) => x.trig);
  const brS = { n: brShown.length, traded: brT.length, wins: brT.filter((x) => (x.res ?? 0) > 0).length, usd: sum(brT.map((x) => x.res)) };
  const per = (p: Play) => { const t = lShown.filter((x) => x.play === p); const closed = t.filter((x) => x.result !== "open"); return { n: t.length, open: t.length - closed.length, wins: closed.filter((x) => (x.usd ?? 0) > 0).length, closed: closed.length, usd: sum(closed.map((x) => x.usd)) }; };

  async function exportExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const sumWs = wb.addWorksheet("Summary");
    sumWs.columns = [{ width: 34 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }];
    sumWs.addRow(["Golden Gate demos", RANGES.find(([v]) => v === range)?.[1] ?? ""]).font = { bold: true, size: 14 };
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
  const rowsOf = (p: Play) => lShown.filter((x) => x.play === p);

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">GOLDEN GATE</p><h1>Golden <span>Demos</span></h1>
      <p className="subhead">The four Golden Gate plays: Golden Bounce (first touch, gate trade), Golden Break (first touch, gate skip), Golden Rebound and Golden Reclaim (second touch after a broken zone). Golden Bounce from the TradingView script since 2 Nov; every demo account trade from the day its EA runs.</p></div></section>

    <section className="history-filters" aria-label="Filters">
      <fieldset className="time-filter"><legend>Time</legend><div className="time-filter-buttons">
        {RANGES.map(([v, label]) => <button key={v} type="button" className={range === v ? "active" : ""} aria-pressed={range === v} onClick={() => setRange(v)}>{label}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Show</legend><div className="time-filter-buttons">
        {(["script", "brs", "rbs", "rcs", ...PLAYS] as const).map((v) => <button key={v} type="button" className={tab === v ? "active" : ""} aria-pressed={tab === v} onClick={() => setTab(v)}>{v === "script" ? "Bounce (script)" : v === "brs" ? "Break (script)" : v === "rbs" ? "Rebound (script)" : v === "rcs" ? "Reclaim (script)" : `${v.replace("Golden ", "")} (demo)`}</button>)}
      </div></fieldset>
    </section>
    {error && <p className="notice">{error}</p>}

    <section className="stats" aria-label="Golden Bounce from the script">
      <article><span>Bounce (script): zones</span><strong>{loading ? "…" : sShown.length}</strong></article>
      <article><span>Win rate (Golden Run)</span><strong>{sKnown.length ? `${Math.round((sWins / sKnown.length) * 100)}%` : "—"}</strong></article>
      <article><span>Golden Run, 1 lot</span><strong className={cls(sRun)}>{sShown.length ? usd(sRun) : "—"}</strong></article>
      <article><span>Golden Strike, 1 lot</span><strong className={cls(sStrike)}>{sShown.length ? usd(sStrike) : "—"}</strong></article>
      <article><span>Golden Split, 1 lot</span><strong className={cls(sSplit)}>{sShown.length ? usd(sSplit) : "—"}</strong></article>
    </section>
    <section className="stats" aria-label="Break, Rebound and Reclaim from the script">
      <article><span>Break (script): {brS.n} breakers, {brS.traded} triggered{brS.traded ? `, ${Math.round((brS.wins / brS.traded) * 100)}% wins` : ""}</span><strong className={cls(brS.usd)}>{brS.traded ? usd(brS.usd) : loading ? "…" : "no data yet"}</strong></article>
      <article><span>Rebound (script): {rbS.n} triggers, {rbS.traded} traded{rbS.traded ? `, ${Math.round((rbS.wins / rbS.traded) * 100)}% wins` : ""}</span><strong className={cls(rbS.usd)}>{rbS.traded ? usd(rbS.usd) : loading ? "…" : "no data yet"}</strong></article>
      <article><span>Reclaim (script): {rcS.n} triggers, {rcS.traded} traded{rcS.traded ? `, ${Math.round((rcS.wins / rcS.traded) * 100)}% wins` : ""}</span><strong className={cls(rcS.usd)}>{rcS.traded ? usd(rcS.usd) : loading ? "…" : "no data yet"}</strong></article>
    </section>
    <section className="stats" aria-label="Live demo accounts">
      {PLAYS.map((p) => { const s = per(p); return <article key={p}><span>{p} (demo): {s.n} trades{s.open ? `, ${s.open} open` : ""}{s.closed ? `, ${Math.round((s.wins / s.closed) * 100)}% wins` : ""}</span><strong className={cls(s.usd)}>{s.closed ? usd(s.usd) : "no trades yet"}</strong></article>; })}
    </section>

    <section className="table-card">
      <div className="hero-top"><h2>{tab === "script" ? "Golden Bounce from the TradingView script (1 lot at E1, virtual exits)" : tab === "brs" ? "Golden Break from the TradingView script (runner exit; version 1 as virtual, 1 lot)" : tab === "rbs" ? "Golden Rebound from the TradingView script (1 lot from the entry level)" : tab === "rcs" ? "Golden Reclaim from the TradingView script (1 lot from the entry level)" : `${tab}: demo account trades`}</h2><button className="primary" type="button" onClick={exportExcel} disabled={loading}>Export Excel</button></div>
      {tab === "brs" ? <div className="table-wrap"><table className="entries-table"><thead><tr><th>Fill / touch UTC</th><th>Chart</th><th>Side</th><th>Entry</th><th>Triggered</th><th>Exit</th><th>Result (runner)</th><th>Version 1</th><th>Size</th><th>100p M5 close</th><th>100p touch</th><th>Move +/-</th></tr></thead>
        <tbody>{brShown.length === 0 ? <tr><td className="empty" colSpan={12}>{loading ? "Loading…" : "No script results yet - they come when the Golden Break alerts run (the last 40 days are sent when an alert starts)."}</td></tr> : [...brShown].reverse().slice(0, 300).map((x) => <tr key={x.key}>
          <td>{utc(x.t)}</td><td>{tfLabel(x.tf)}</td><td>{x.side.toUpperCase()}</td><td>{x.entry}</td><td>{x.trig ? "yes" : "no"}</td><td>{x.why}</td><td className={cls(x.res ?? 0)}>{x.res == null ? "—" : usd(x.res)}</td><td>{x.v1 == null ? "—" : usd(x.v1)}</td><td>{x.size}</td><td>{x.v100c == null ? "—" : usd(x.v100c)}</td><td>{x.v100t == null ? "—" : usd(x.v100t)}</td><td>{x.mfe ?? "—"} / {x.mae ?? "—"}</td></tr>)}</tbody></table></div>
      : tab === "rbs" || tab === "rcs" ? <div className="table-wrap"><table className="entries-table"><thead><tr><th>Trigger UTC</th><th>Chart</th><th>Side</th><th>d</th><th>Level</th><th>Traded</th><th>Result</th><th>1 zone</th><th>3 zones</th><th>4 zones</th><th>100p M5 close</th><th>Move +/-</th></tr></thead>
        <tbody>{rrOf(tab).length === 0 ? <tr><td className="empty" colSpan={12}>{loading ? "Loading…" : "No script results yet - they come when the Golden RR Feed alerts run (the last 40 days are sent when an alert starts)."}</td></tr> : [...rrOf(tab)].reverse().slice(0, 300).map((x) => <tr key={x.key}>
          <td>{utc(x.trig)}</td><td>{tfLabel(x.tf)}</td><td>{x.side.toUpperCase()}</td><td>{x.d ?? "—"}</td><td>{x.lvl}</td><td>{x.traded ? "yes" : <span title={x.why}>no: {x.why}</span>}</td>
          <td className={cls(x.own ?? 0)}>{x.own == null ? "—" : usd(x.own)}</td><td>{x.v[2] == null ? "—" : usd(x.v[2])}</td><td>{x.v[3] == null ? "—" : usd(x.v[3])}</td><td>{x.v[4] == null ? "—" : usd(x.v[4])}</td><td>{x.v[5] == null ? "—" : usd(x.v[5])}</td><td>{x.mfe ?? "—"} / {x.mae ?? "—"}</td></tr>)}</tbody></table></div>
      : tab === "script" ? <>
        <div className="table-wrap"><table className="entries-table"><thead><tr><th>Week of</th><th>Zones</th><th>Golden Run</th><th>Golden Strike</th><th>Golden Split</th></tr></thead>
          <tbody>{weeks.length === 0 ? <tr><td className="empty" colSpan={5}>{loading ? "Loading…" : "No zones in this period."}</td></tr> : weeks.map(([w, o]) => <tr key={w}><td>{w}</td><td>{o.n}</td><td className={cls(o.run)}><b>{usd(o.run)}</b></td><td className={cls(o.strike)}>{usd(o.strike)}</td><td className={cls(o.split)}>{usd(o.split)}</td></tr>)}</tbody></table></div>
        <div className="table-wrap"><table className="entries-table"><thead><tr><th>Touch UTC</th><th>Chart</th><th>Side</th><th>E1</th><th>Script result</th><th>Virtual</th><th>Run</th><th>Strike</th><th>Split</th></tr></thead>
          <tbody>{[...sShown].reverse().slice(0, 300).map((z) => <tr key={z.key + z.touch}><td>{utc(z.touch)}</td><td>{tfLabel(z.tf)}</td><td>{z.side.toUpperCase()}</td><td>{z.entry}</td><td>{z.result}</td><td>{z.vres || "—"}</td><td className={cls(z.run ?? 0)}>{z.run == null ? "—" : usd(z.run)}</td><td>{z.strike == null ? "—" : usd(z.strike)}</td><td>{z.split == null ? "—" : usd(z.split)}</td></tr>)}</tbody></table></div>
        {sShown.length > 300 && <p className="subhead">Newest 300 of {sShown.length} zones shown - all of them are in the Excel file.</p>}
      </> : <div className="table-wrap"><table className="entries-table"><thead><tr><th>Date</th><th>Account</th><th>Chart</th><th>Side</th><th>Entry</th><th>Result</th><th>P/L</th><th>Exit</th></tr></thead>
        <tbody>{rowsOf(tab).length === 0 ? <tr><td className="empty" colSpan={8}>{loading ? "Loading…" : "No trades yet - the demo account sends its trades from the day its EA runs."}</td></tr> : rowsOf(tab).map((t) => <tr key={t.id}>
          <td>{t.date}</td><td>{t.bot}</td><td>{t.tf}</td><td>{t.side.toUpperCase()}</td><td>{t.entry}</td><td>{t.result}</td><td className={cls(t.usd ?? 0)}>{t.usd == null ? "—" : usd(t.usd)}</td>
          <td>{tab === "Golden Bounce" ? t.golden[5] : t.golden.length === BREAK_OLD.length ? t.golden[9] : t.golden[11]}</td></tr>)}</tbody></table></div>}
    </section>
  </main>;
}
