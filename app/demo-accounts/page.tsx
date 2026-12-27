"use client";

import { useEffect, useMemo, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";
import { computeGolden, loadGoldenFast } from "../golden-demos/engine";
import { ACCOUNTS, CAP_USD, COST, PLAY_N, byPeriod, lotsOf, parseDemo, scriptMap, slipOf, statOf, tfMin, timeOf, type AccStat, type DemoTrade, type GuardEvent } from "./demo";
import FollowSection from "./follow-card";

// 28 Dec: the four demo accounts that copy the pages, against the pages (follow-card.tsx). Below it, closed: the 16 Dec plan.
// 16 Dec "DEMO ACCOUNTS": 7 MT5 demo accounts that execute the Golden Gate / Golden Signals trades.
// This page: the ONE kill switch for all 7 accounts (point 0 h), every guard that fired (point 0 i), the accounts' settings and
// point 5: each account by trading day and by week, the script's result for the same trades beside the demo's, account 5 beside 1-4.

type Control = { kill: boolean; note: string; updated_at: string | null };
const usd = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 0 });
const usd2 = (v: number | null) => (v == null ? "" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const utc = (iso: string) => new Date(iso).toISOString().replace("T", " ").slice(0, 19);
const utcU = (u: number | null) => (u == null ? "" : utc(new Date(u * 1000).toISOString()));
const cls = (v: number) => (v > 0 ? "positive" : v < 0 ? "negative" : "");

function StatCells({ s }: { s: AccStat }) {
  return <>
    <td>{s.n}{s.open ? <span className="entry-sub">{s.open} open</span> : null}</td><td>{s.wins}</td><td>{s.losses}</td><td>{s.winRate == null ? "—" : `${s.winRate.toFixed(1)}%`}</td>
    <td><b className={cls(s.net)}>{usd2(s.net)}</b></td><td>{s.drop ? `-${usd2(s.drop)}` : "0.00"}</td>
    <td>{s.worstOpen ? <>-{usd2(s.worstOpen)}<span className="entry-sub">{utc(s.worstOpenT)}</span></> : "—"}</td><td>{s.maxN} · {s.maxLots.toFixed(2)} lots</td>
    <td>{s.scriptN ? <><b className={cls(s.scriptNet)}>{usd2(s.scriptNet)}</b><span className="entry-sub">demo on the same {s.scriptN}: {usd2(s.demoSame)}</span></> : "—"}</td>
    <td>{s.capped}</td><td>{s.guards}</td>
  </>;
}
const STAT_HEAD = <><th>Trades</th><th>Wins</th><th>Losses</th><th>Win rate</th><th>Result (USD, real costs)</th><th>Deepest drop (closed)</th><th>Worst open loss</th><th>Most open at once</th><th>Script, same trades and lots (after $17 a lot)</th><th>Lot lowered by the cap</th><th>Guards fired</th></>;

export default function DemoAccountsPage() {
  const [ctl, setCtl] = useState<Control | null>(null);
  const [events, setEvents] = useState<GuardEvent[]>([]);
  const [trades, setTrades] = useState<DemoTrade[]>([]);
  const [script, setScript] = useState<Map<string, number | null> | undefined>(undefined);
  const [error, setError] = useState("");
  const [tradeErr, setTradeErr] = useState("");
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [account, setAccount] = useState("All");
  const [by, setBy] = useState<"day" | "week">("day");
  const [today, setToday] = useState(false);   // 16 Dec addendum: Reclaims of accounts 4-7 in the script comparison at the zone-size lot (false) or the lot it would use today

  useEffect(() => { const id = setInterval(() => setTick((n) => n + 1), 15000); return () => clearInterval(id); }, []);
  useEffect(() => {
    let stop = false;
    (async () => {
      const [c, e] = await Promise.all([
        supabase.from("demo_control").select("kill,note,updated_at").eq("id", 1).maybeSingle(),
        supabase.from("demo_guard_events").select("id,t,account,login,kind,detail,ticket").order("t", { ascending: false }).limit(5000),
      ]);
      const rows: { ea_key: string; side: string; demo_info: string | null }[] = [];
      let terr = "";
      for (let from = 0; ; from += 1000) {
        const r = await supabase.from("trade_entries").select("ea_key,side,demo_info").not("demo_info", "is", null).range(from, from + 999);
        if (r.error) { terr = /demo_info/.test(r.error.message) ? "The demo_info column is missing: run the \"Demo accounts\" block of supabase-schema.sql in Supabase." : r.error.message; break; }
        rows.push(...((r.data ?? []) as typeof rows));
        if ((r.data ?? []).length < 1000) break;
      }
      if (stop) return;
      if (c.error || e.error) setError(`Could not read the demo tables (${(c.error ?? e.error)?.message}). Run the "Demo accounts" block of supabase-schema.sql in Supabase.`);
      else setError("");
      if (c.data) setCtl({ kill: !!c.data.kill, note: c.data.note ?? "", updated_at: c.data.updated_at });
      if (e.data) setEvents(e.data as GuardEvent[]);
      setTradeErr(terr);
      if (!terr) setTrades(rows.map(parseDemo).filter((t): t is DemoTrade => !!t && t.acct > 0));
    })();
    return () => { stop = true; };
  }, [tick]);
  // the script's results (Golden Gate Updated page, 1 lot): loaded once
  useEffect(() => {
    let alive = true;
    loadGoldenFast(supabase).then((d) => {
      if (!alive || d.error) return;
      const g = computeGolden(d, { days: "all", dFrom: "", dTo: "", tf: [], session: "all", side: "all", res: "all", strat: -1, demo: false, loading: false });
      setScript(scriptMap([0, 1, 2, 3].flatMap((i) => g.scriptRows(i))));
    });
    return () => { alive = false; };
  }, []);

  async function setKill(kill: boolean) {
    if (kill && !window.confirm("KILL SWITCH: close every trade and stop all demo accounts?")) return;
    setBusy(true);
    try {
      const r = await fetch("/api/demo-control", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password, kill, note }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error ?? `error ${r.status}`); else { setError(""); setTick((n) => n + 1); }
    } finally { setBusy(false); }
  }

  const names = ["All", ...ACCOUNTS.map((a) => a.name)];
  const summary = useMemo(() => ACCOUNTS.map((a) => ({ a, st: statOf(trades.filter((t) => t.acct === a.n), events.filter((e) => e.account === a.name), script, today) })), [trades, events, script, today]);
  const sum14 = useMemo(() => statOf(trades.filter((t) => t.acct >= 1 && t.acct <= 4), events.filter((e) => ACCOUNTS.slice(0, 4).some((a) => a.name === e.account)), script, today), [trades, events, script, today]);
  const periods = useMemo(() => (account === "All" ? ACCOUNTS : ACCOUNTS.filter((a) => a.name === account))
    .flatMap((a) => byPeriod(trades.filter((t) => t.acct === a.n), events.filter((e) => e.account === a.name), by, script, today).map((r) => ({ ...r, name: a.name })))
    .sort((x, y) => y.period.localeCompare(x.period) || x.name.localeCompare(y.name)), [trades, events, script, by, account, today]);
  const p5 = useMemo(() => {   // account 5 beside the sum of 1-4, by period
    if (account !== "All" && account !== "Golden Gate combined") return [];
    const a5 = byPeriod(trades.filter((t) => t.acct === 5), [], by), a14 = byPeriod(trades.filter((t) => t.acct >= 1 && t.acct <= 4), [], by);
    const keys = [...new Set([...a5, ...a14].map((r) => r.period))].sort().reverse();
    return keys.map((k) => ({ period: k, five: a5.find((r) => r.period === k)?.st, sum: a14.find((r) => r.period === k)?.st }));
  }, [trades, by, account]);
  const shownTrades = trades.filter((t) => account === "All" || t.account === account).sort((x, y) => timeOf(y) - timeOf(x)).slice(0, 300);
  const shown = events;
  const kinds = shown.reduce<Record<string, number>>((m, e) => { m[e.kind] = (m[e.kind] ?? 0) + 1; return m; }, {});

  return <main className="dark-theme">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">MT5 · DEMO ONLY</p><h1>Demo <span>Accounts</span></h1>
      <p className="subhead">Four MT5 demo accounts, one each for Golden Grid, Golden Signals, Golden Harvest and Golden Breakout. Each one copies its page&apos;s open trades at the lots of the account card, so the real fills can be checked against the page, trade by trade and day by day. Every account has the account stop, the day-end close and a stop loss on every order. Times UTC.</p></div></section>

    {error && <p className="notice">{error}</p>}

    <section className="stats" aria-label="Kill switch">
      <article><span>Kill switch (all demo accounts)</span><strong className={ctl?.kill ? "negative" : "positive"}>{ctl ? (ctl.kill ? "ON - all stopped" : "OFF - trading allowed") : "…"}</strong>
        <span>{ctl?.updated_at ? `since ${utc(ctl.updated_at)} UTC${ctl.note ? ` · ${ctl.note}` : ""}` : "never switched"}</span></article>
      <article><span>Switch it</span>
        <span className="tv-dates"><label>Password <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" size={14} /></label>
          <label>Note <input value={note} onChange={(e) => setNote(e.target.value)} size={18} placeholder="why (optional)" /></label></span>
        <span className="time-filter-buttons"><button type="button" className="tv-export" disabled={busy || !password} onClick={() => setKill(true)}>Kill switch ON</button>
          <button type="button" disabled={busy || !password} onClick={() => setKill(false)}>Switch OFF</button></span>
        <span>ON: every EA closes all its account&apos;s trades within seconds and opens nothing until it is switched OFF.</span></article>
      <article><span>Guard events</span><strong>{shown.filter((e) => e.kind !== "WORST OPEN").length}</strong><span>{Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(" · ") || "none yet"}</span></article>
    </section>

    <FollowSection />

    <details className="table-card"><summary className="table-title">The seven accounts planned on 16 December (not in use)</summary>
    <p className="news-source">Seven MT5 demo accounts that execute the Golden Gate and Golden Signals trades, so real fills can be compared with the pages. The script and the pages do not change. Every account runs the account protection inside each EA before any trade: no order without a stop loss, stop-loss check every 2 seconds and after every restart or reconnect, a stop loss is never removed or moved further away, risk cap 1,500 USD a trade (the lot is lowered), daily loss stop and equity stop, most lots open at once, no price or connection = no new trade, and the one kill switch below. Every guard that fires is listed here and sent as an MT5 push message. Times UTC; a trading day starts at 22:00 UTC.</p>
    <section className="table-card">
      <div className="table-title"><h2>The 7 accounts</h2></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>#</th><th>Account</th><th>Balance (USD)</th><th>Takes</th><th>Lots</th><th>Risk cap a trade</th><th>Daily loss stop</th><th>Equity stop (below the highest closed balance)</th></tr></thead>
        <tbody>{ACCOUNTS.map((a) => <tr key={a.n}><td>{a.n}</td><td>{a.name}</td><td>{usd(a.balance)}</td><td>{a.takes}</td><td>{a.lots}</td><td>{usd(CAP_USD)}</td><td>{usd(a.daily)} ({(a.daily / a.balance * 100).toFixed(0)}%)</td><td>{usd(a.equity)} ({(a.equity / a.balance * 100).toFixed(0)}%)</td></tr>)}</tbody>
      </table></div>
      <p className="news-source">Lot used (accounts 1-5) = the page&apos;s Move score and EMA 50 cell at the minute the order can fill: 1, 1.5 or 2 (Break and Reclaim: 1 or 1.5), times 0.2. Every order carries one magic per account and chart and a comment tag with the chart and its tier (TOP / CORE / WIDE / TEST / BASE) or lot used (x1.5).</p>
    </section>

    <section className="table-card">
      <div className="table-title"><h2>All accounts · all time</h2></div>
      {tradeErr && <p className="notice">{tradeErr}</p>}
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>Account</th>{STAT_HEAD}</tr></thead>
        <tbody>{summary.map(({ a, st }) => <tr key={a.n}><td><b>{a.n}. {a.name}</b></td><StatCells s={st} /></tr>)}
          <tr><td><b>Accounts 1-4 together</b><span className="entry-sub">beside account 5</span></td><StatCells s={sum14} /></tr></tbody>
      </table></div>
      <p className="news-source">Result = the account&apos;s closed trades with the broker&apos;s own costs. Deepest drop = the largest fall of the closed result from its highest point. Worst open loss = the lowest equity below the highest closed balance (the EA reports each new low of the trading day). Most open at once = trades and lots open together. Script = the Golden Grid page&apos;s result for the same zones at 1 lot, less $17 a lot, times the demo&apos;s lots{script ? "" : " (loading…)"}; beside it the demo&apos;s real result on those same trades.</p>
    </section>

    <section className="history-filters" aria-label="Account filter">
      <fieldset className="time-filter"><legend>Account · selected: <b>{account}</b></legend><div className="time-filter-buttons">
        {names.map((x) => <button key={x} type="button" className={account === x ? "active" : ""} aria-pressed={account === x} onClick={() => setAccount(x)}>{account === x ? "✓ " : ""}{x}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Period · selected: <b>{by === "day" ? "By trading day" : "By week"}</b></legend><div className="time-filter-buttons">
        {(["day", "week"] as const).map((x) => <button key={x} type="button" className={by === x ? "active" : ""} aria-pressed={by === x} onClick={() => setBy(x)}>{by === x ? "✓ " : ""}{x === "day" ? "By trading day" : "By week"}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Reclaim lot (accounts 4-7, script comparison)</legend><div className="time-filter-buttons">
        <button type="button" className={!today ? "active" : ""} aria-pressed={!today} onClick={() => setToday(false)} title="the Reclaims at the zone-size lot the account placed (5.42 / stop distance, max 3)">{!today ? "✓ " : ""}Zone-size lot</button>
        <button type="button" className={today ? "active" : ""} aria-pressed={today} onClick={() => setToday(true)} title="the Reclaims at the lot the account would use today: base 0.2 x lot used (accounts 4/5), the tier lot (6), the lot it has today (7)">{today ? "✓ " : ""}Lot it would use today</button>
      </div></fieldset>
    </section>

    <section className="table-card">
      <div className="table-title"><h2>{by === "day" ? "By trading day" : "By week"} · {account}</h2></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>{by === "day" ? "Trading day" : "Week of"}</th><th>Account</th>{STAT_HEAD}</tr></thead>
        <tbody>{periods.length ? periods.map((r) => <tr key={`${r.period}|${r.name}`}><td>{r.period}</td><td>{r.name}</td><StatCells s={r.st} /></tr>)
          : <tr><td colSpan={13}>No demo trade yet.</td></tr>}</tbody>
      </table></div>
    </section>

    {p5.length > 0 && <section className="table-card">
      <div className="table-title"><h2>Account 5 beside accounts 1-4 · {by === "day" ? "by trading day" : "by week"}</h2></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>{by === "day" ? "Trading day" : "Week of"}</th><th>Account 5 trades</th><th>Account 5 result</th><th>Accounts 1-4 trades</th><th>Accounts 1-4 result</th><th>Difference</th></tr></thead>
        <tbody>{p5.map((r) => { const a = r.five?.net ?? 0, b = r.sum?.net ?? 0; return <tr key={r.period}><td>{r.period}</td><td>{r.five?.n ?? 0}</td><td className={cls(a)}>{usd2(a)}</td><td>{r.sum?.n ?? 0}</td><td className={cls(b)}>{usd2(b)}</td><td className={cls(a - b)}>{usd2(a - b)}</td></tr>; })}</tbody>
      </table></div>
    </section>}

    <section className="table-card">
      <div className="table-title"><h2>Trades · {account} (newest {shownTrades.length})</h2></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>Account</th><th>Play</th><th>Chart</th><th>Side</th><th>Tier / lot used</th><th>Lots</th><th>Signal (UTC)</th><th>Entry (UTC)</th><th>Entry price</th><th>Planned</th><th>Slippage (USD a unit)</th><th>Spread</th><th>Stop</th><th>Golden Map exit</th><th>Switch tag</th><th>Exit (UTC)</th><th>Exit price</th><th>Result (USD)</th><th>Script, same lots</th></tr></thead>
        <tbody>{shownTrades.length ? shownTrades.map((t) => { const pl = script?.get(`${PLAY_N[t.play]}|${tfMin(t.tf)}|${t.zone}`), sc = pl == null ? null : (pl - COST) * lotsOf(t, today), sl = slipOf(t);
          return <tr key={t.key}><td>{t.account}</td><td>{t.play}</td><td>{t.tf}</td><td>{t.side.toUpperCase()}</td><td>{t.tier || "—"}</td><td>{t.lots.toFixed(2)}{t.zl && <span className="entry-sub" title={t.zl.tag}>stop {t.zl.dist.toFixed(2)} USD · zone-size lot {t.zl.lot.toFixed(2)} · today {t.zl.today.toFixed(2)}</span>}</td><td>{utcU(t.sig)}</td><td>{utcU(t.entry)}</td>
            <td>{t.entryPx ?? ""}</td><td>{t.planned ?? ""}</td><td>{sl == null ? "" : sl.toFixed(2)}</td><td>{t.spread ?? ""}</td><td>{t.stop ?? ""}</td><td>{t.mapHow || "—"}</td><td>{t.swTag || "—"}</td><td>{t.open ? "OPEN" : utcU(t.exit)}</td><td>{t.exitPx ?? ""}</td>
            <td className={cls(t.net ?? 0)}>{t.open ? "open" : usd2(t.net)}</td><td className={cls(sc ?? 0)}>{usd2(sc)}</td></tr>; })
          : <tr><td colSpan={19}>No demo trade yet.</td></tr>}</tbody>
      </table></div>
    </section>

    </details>

    <section className="table-card">
      <div className="table-title"><h2>Guards that fired</h2></div>
      <div className="table-wrap"><table className="entries-table">
        <thead><tr><th>Time (UTC)</th><th>Account</th><th>MT5 login</th><th>Guard</th><th>Ticket</th><th>What happened</th></tr></thead>
        <tbody>{shown.length ? shown.map((e) => <tr key={e.id}><td>{utc(e.t)}</td><td>{e.account}</td><td>{e.login ?? ""}</td><td>{e.kind}</td><td>{e.ticket ?? ""}</td><td>{e.detail}</td></tr>)
          : <tr><td colSpan={6}>No guard has fired yet.</td></tr>}</tbody>
      </table></div>
    </section>
  </main>;
}
