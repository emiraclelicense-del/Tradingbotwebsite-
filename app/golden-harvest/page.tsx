"use client";
// Golden Harvest (the Harvest demo account): its own page with its own switches (user, 18 Dec). Harvest = every Golden Grid trade
// at its base lot, a signal once at its signal lot (Top / Core / Wide), the test trades; Golden Map exit, after the $17 cost.
// The switches here act on Harvest's Golden Grid trades only (the Golden Grid page and Golden Signals keep their own); the signal
// and test trades follow the Golden Signals lists. Kaiser 17 Dec part 2: the $50,000 account at 1.25 x with its account stop.
import { Fragment, useEffect, useMemo, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";
import { COST, EMPTY_GOLDEN, computeGolden, loadGoldenFast, nyWeekOf, type DayMode, type GoldenData, type Row } from "../golden-demos/engine";
import { BASIS_LABEL, HV_LOTS, harvestTrades, planStats, sizeTrades, type Basis, type PTrade } from "../golden-demos/planner";
import PlanBox from "../golden-demos/plan-box";
import { planSources } from "../golden-signals/report";
import { tradingDayStart } from "../trading-day";

// Harvest's switches and their defaults (as Harvest traded until now: Kaiser 18 Dec v4 item 9 - the four new switches on, the
// switches 1-6 and Tide 4 release off; Kaiser 17 Dec part 2: the x1.3 lot on aligned trades)
const SW = {
  v1: true, sw: true, s1: false, nyr: true,
  dtp: true, s3: false, s6a: false, s6c: true, t4r: false, c1: false, bba: true, q1: false,
  s5a: false, s5b: false, s4: false, v1s: false, n1: false, gbl: false,
  s2: true, s6b: false, zl: true, b24: false,
  a1s: true,
};
type SwKey = keyof typeof SW;
const FAMILIES: [string, string, [SwKey, string][]][] = [
  ["Gate", "the entry filter", [["v1", "Golden Flow V1 (Reclaim)"], ["sw", "New switches B / C / D / E"], ["s1", "1 · No Reclaim H1-H4"], ["nyr", "NY first hour release"]]],
  ["a) Dot switches", "the market condition", [["dtp", "Double turn pause"], ["s3", "3 · Pause after a stalled move"], ["s6a", "6a · No Reclaim at tide 0"], ["s6c", "6c · 6a only when the day ran 2 ATR against"], ["t4r", "Tide 4 release"], ["c1", "C1 trend day (Reclaim M1-M6)"], ["bba", "Bull→Bear Asia only"], ["q1", "Q1 Quiet day holds Strike"]]],
  ["b) Event switches", "the calendar and the sessions", [["s5a", "5a · Fed day New York"], ["s5b", "5b · Day after Fed"], ["s4", "4 · No Rebound 06:00 PKT"], ["v1s", "V1 Shanghai volume"], ["n1", "N1 New York lock"], ["gbl", "Give-back lock"]]],
  ["c) Lot switches", "the Golden Grid trades' base lot 0.05", [["s2", "2 · Lot x1.3 aligned"], ["s6b", "6b · Tide 4 lot x1.13"], ["zl", "Reclaim lot by zone size"], ["b24", "Bounce with the 24-hour move"]]],
  ["Exit", "Golden Map, with its exit switch", [["a1s", "Rebound 3-zone target"]]],
];
const TOP_DAYS: [DayMode, string][] = [["all", "All"], ["today", "Today"], ["yesterday", "Yesterday"], ["week", "This week"], ["lastweek", "Last week"], ["month", "This month"], ["lastmonth", "Last month"], ["custom", "Range"]];
const ACCT = 50000, ACCT_X = 1.25, FLOOR = 45000;   // Kaiser 17 Dec part 2

const usd0 = (v: number) => `${v < 0 ? "-" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v > 0 ? "+" : ""}${usd0(v)}`;
const cls = (v: number) => (v > 0 ? "positive" : v < 0 ? "negative" : "");
const pct = (v: number, b: number) => (b > 0 ? `${((v / b) * 100).toFixed(1)}%` : "—");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const when = (iso: string) => (iso ? `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]} ${iso.slice(11, 16)} UTC` : "—");
const PART = ["Golden Grid", "Top signal", "Core signal", "Wide signal", "Test"] as const;

export default function GoldenHarvestPage() {
  useEffect(() => { document.body.dataset.theme = "dark"; }, []);
  const [data, setData] = useState<GoldenData>(EMPTY_GOLDEN);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    loadGoldenFast(supabase).then((d) => { if (alive) { setData(d); setLoading(false); } });
    return () => { alive = false; };
  }, []);
  const [sw, setSw] = useState<Record<SwKey, boolean>>(SW);
  const [days, setDays] = useState<DayMode>("all");
  const [dFrom, setDFrom] = useState("2026-10-26");
  const [dTo, setDTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [basis] = useState<Basis>("peak");
  const [swOpen, setSwOpen] = useState(false);
  useEffect(() => { if (window.location.hash === "#switches") setSwOpen(true); }, []);   // a link to #switches opens the board

  // the Golden Grid engine with Harvest's switches (its trades; lots come from Harvest's plan, not the page's lots)
  const g = useMemo(() => computeGolden(data, { days, dFrom, dTo, tf: [], session: "all", side: "all", res: "all", strat: -1, demo: false, loading, ...sw, dtN: 8, dtm: "clear" }), [data, days, dFrom, dTo, loading, sw]);
  const src = useMemo(() => (loading ? null : planSources(data)), [data, loading]);
  // Harvest's Golden Grid lot: 0.05 x the zone-size lot (Reclaim) x 1.3 (aligned) x 1.13 (tide 4) x the 24-hour factor (Bounce), by switch
  const mul = (r: Row) => (r.play === 3 ? (sw.zl && r.zl ? r.zl.lot : r.rl?.k?.lot ?? 1) : 1) * (r.f4?.x13 ? 1.3 : 1) * (r.f4?.x113 ? 1.13 : 1) * (sw.b24 && r.b24 ? r.b24.m : 1);
  const tier = useMemo(() => { const m = new Map<string, number>(); if (src) { for (const { r, tier: t } of src.wide) m.set(r.tk ?? r.key, t === "Top" ? 1 : t === "Core" ? 2 : 3); for (const { r } of src.tests) m.set(r.tk ?? r.key, 4); } return m; }, [src]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rec: PTrade[] = useMemo(() => (src ? harvestTrades(g.recRows().filter((r) => r.rl?.inR), src.wide, src.tests, mul).filter((t) => t.s0 >= Math.floor(tradingDayStart("2026-10-26") / 60000)) : []), [g, src]);
  const per = useMemo(() => rec.filter((t) => t.s0 >= g.from / 60000 && t.s0 < g.to / 60000), [rec, g.from, g.to]);
  const st = useMemo(() => (per.length ? planStats(sizeTrades(per, 1, ACCT, "none", true), data.four, ACCT) : null), [per, data.four]);
  const acc = useMemo(() => (per.length ? planStats(sizeTrades(per, ACCT_X, ACCT, "none", true), data.four, ACCT) : null), [per, data.four]);
  const parts = useMemo(() => { const S = st ? sizeTrades(per, 1, ACCT, "none", true).T : []; return PART.map((_, k) => { const x = S.filter((t) => (tier.get(t.key) ?? 0) === k); return { n: x.length, lots: x.reduce((a, t) => a + t.lotS, 0), usd: x.reduce((a, t) => a + t.v, 0), won: x.filter((t) => t.v > 0).length }; }); }, [st, per, tier]);
  const weeks = useMemo(() => { const S = st ? sizeTrades(per, 1, ACCT, "none", true).T : []; const m = new Map<string, { n: number; usd: number; lots: number; day: Map<string, number> }>();
    for (const t of S) { const k = nyWeekOf(t.day), o = m.get(k) ?? { n: 0, usd: 0, lots: 0, day: new Map() }; o.n++; o.usd += t.v; o.lots += t.lotS; o.day.set(t.day, (o.day.get(t.day) ?? 0) + t.v); m.set(k, o); }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([k, o]) => ({ k, ...o, worst: Math.min(0, ...o.day.values()) })); }, [st, per]);
  const onN = Object.values(sw).filter(Boolean).length, isDef = (Object.keys(SW) as SwKey[]).every((k) => sw[k] === SW[k]);
  const won = st ? sizeTrades(per, 1, ACCT, "none", true).T.filter((t) => t.v > 0).length : 0;

  return <main className="dark-theme gm-page gm-hv">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">GOLDEN HARVEST · THE HARVEST DEMO ACCOUNT</p><h1>Golden <span>Harvest</span></h1>
      <p className="subhead">Every Golden Grid trade at the base lot {HV_LOTS.gate} (a Reclaim x min(3, 5.42 / stop distance)), a signal once at its signal lot (Top {HV_LOTS.top} / Core {HV_LOTS.core} / Wide {HV_LOTS.wide}), the test trades at {HV_LOTS.test}; no trade twice; lots rounded down to 0.01 and cut to 3% of the balance at the stop. Golden Map exit, after the $17 cost. The switches on this page act on Harvest&apos;s Golden Grid trades only; the Golden Grid page and Golden Signals keep their own.</p></div></section>

    <fieldset className="time-filter gm-timebar" aria-label="Period"><legend>Period</legend><div className="time-filter-buttons gm-time-buttons">
      {TOP_DAYS.map(([v, l]) => <button key={v} type="button" className={days === v ? "active" : ""} aria-pressed={days === v} onClick={() => setDays(v)}>{l}</button>)}</div>
      {days === "custom" && <span className="tv-dates gm-dates"><label>From <input type="date" value={dFrom} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} onChange={(e) => setDTo(e.target.value)} /></label></span>}
      <p className="period-line">{loading ? "Loading…" : `${g.dayLabel} · closed trades from 26 Oct`}</p>
    </fieldset>
    <details className="gm-switches" open={swOpen} onToggle={(e) => setSwOpen((e.target as HTMLDetailsElement).open)}><summary>Harvest switches · {onN} of {Object.keys(SW).length} on{isDef ? " (Harvest default)" : ""} · click to change</summary>
      <p className="gm-plan-what gm-hv-note">These act on Harvest&apos;s Golden Grid trades only (signals and tests follow the Golden Signals lists, switches off). The lot switches change the Golden Grid trades&apos; base lot 0.05. {!isDef && <button type="button" className="gm-link" onClick={() => setSw(SW)}>Back to the Harvest default</button>}</p>
      {FAMILIES.map(([fam, what, list]) => <section key={fam} className="gm-sw-family"><h3 className="gm-title">{fam} <small>· {what} · {list.filter(([k]) => sw[k]).length} of {list.length} on</small></h3>
        <div className="gm-switch-grid">{list.map(([k, lg]) => <fieldset key={k} className="time-filter"><legend>{lg}{sw[k] !== SW[k] ? " · changed" : ""}</legend><div className="time-filter-buttons">
          <button type="button" className={sw[k] ? "active" : ""} aria-pressed={sw[k]} onClick={() => setSw({ ...sw, [k]: true })}>{sw[k] ? "✓ " : ""}On</button>
          <button type="button" className={!sw[k] ? "active" : ""} aria-pressed={!sw[k]} onClick={() => setSw({ ...sw, [k]: false })}>{!sw[k] ? "✓ " : ""}Off</button></div></fieldset>)}</div></section>)}
    </details>

    <section className="tv-hero" aria-label="Golden Harvest at its lot plan, after cost">
      <span className="tv-hero-label">Golden Harvest P/L · its lot plan · Golden Map · after $17 cost</span>
      <strong className={`tv-hero-value ${cls(st?.profit ?? 0)}`}>{loading ? "…" : st ? usd0(st.profit) : "—"}</strong>
      {st && <span className="tv-hero-sub gm-vol">{st.n.toLocaleString("en-US")} trades · {st.lots.toFixed(2)} lots · {st.avgLot.toFixed(3)} a trade · spread + fees {usd0(st.fees)} ($17 a lot, round trip) · before cost {usd0(st.profit + st.fees)} · {usd0(st.profit / (st.lots || 1))} a lot after cost</span>}
    </section>

    {st && <div className="gm-summary"><section className="stats gm-grid gm-4" aria-label="Results">
      <article><div className="gm-head"><span>Trades</span><strong>{st.n.toLocaleString("en-US")}</strong></div>
        <div className="gm-bar"><i style={{ width: `${(won / st.n) * 100}%` }} /></div>
        <dl><dt>Won</dt><dd className="positive">{won.toLocaleString("en-US")}</dd><dt>Lost</dt><dd className="negative">{(st.n - won).toLocaleString("en-US")}</dd><dt>Win rate</dt><dd>{pct(won, st.n)}</dd></dl></article>
      <article><div className="gm-head"><span>Risk (1 x)</span></div><dl>
        {(["peak", "below", "closed"] as Basis[]).map((b) => <Fragment key={b}><dt>{BASIS_LABEL[b]}</dt><dd className={st.eq[b].usd < 0 ? "negative" : ""}>{st.eq[b].usd < 0 ? usd0(st.eq[b].usd) : "none"}</dd></Fragment>)}
        <dt>Worst day</dt><dd className={st.worstDay ? "negative" : ""}>{st.worstDay ? usd0(st.worstDay.usd) : "none"}</dd><dt>Losing days</dt><dd>{st.losingDays} of {st.days}</dd>
        <dt>Profit ÷ drawdown</dt><dd>{st.eq[basis].usd < 0 ? (st.profit / -st.eq[basis].usd).toFixed(1) : "—"}</dd></dl>
        {st.eq.peak.usd < 0 && <small className="gm-sub">{when(st.eq.peak.from)} → {when(st.eq.peak.t)}</small>}</article>
      <article><div className="gm-head"><span>Parts</span></div><dl>
        {PART.map((p, k) => <Fragment key={p}><dt>{p} · {parts[k].n}</dt><dd className={cls(parts[k].usd)}>{parts[k].n ? usd0(parts[k].usd) : "—"}</dd></Fragment>)}</dl>
        <small className="gm-sub">a trade that is also a signal / test counts once, at its signal / test lot</small></article>
      <article><div className="gm-head"><span>Volume</span></div><dl>
        <dt>Lots traded</dt><dd>{st.lots.toFixed(2)}</dd><dt>Spread + fees</dt><dd>{usd0(st.fees)}</dd><dt>Lot a trade</dt><dd>{st.avgLot.toFixed(3)}</dd><dt>Most lots open at once</dt><dd>{st.eq.mostLots.toFixed(2)}</dd>
        {(st.cut > 0 || st.skipped > 0) && <><dt>3% cut</dt><dd>{st.cut} smaller · {st.skipped} not placed</dd></>}</dl></article>
    </section></div>}

    {/* Kaiser 17 Dec part 2: the $50,000 account at 1.25 x the lot plan, with its account stop on the equity */}
    {acc && <section className="table-card gm-acct">
      <div className="table-title"><h2>$50,000 account · 1.25 x the lot plan</h2><span className="tv-title-right">from the start of the period ({g.dayLabel}) · equity = closed balance + open trades at the worst price inside each minute</span></div>
      <div className="gm-plan-boxes gm-acct-body">
        <article><h3>Lots</h3><dl>
          <div><dt>Golden Grid trades</dt><dd>0.05 x 1.25 → 0.06 (aligned x1.3: 0.07)</dd></div>
          <div><dt>Top / Core / Wide signals</dt><dd>0.62 / 0.25 / 0.12</dd></div>
          <div><dt>Test trades</dt><dd>0.12</dd></div>
          <div><dt>Max risk a trade</dt><dd>3% of the balance</dd></div>
          <div><dt>Compounding</dt><dd>off</dd></div>
        </dl><small className="gm-sub">No trade or pending order without a stop loss.</small></article>
        <article><h3>Account stop (on equity)</h3><dl>
          <div><dt>Highest closed balance</dt><dd>{usd0(ACCT + acc.eq.cHi)}</dd></div>
          <div><dt>Hard floor</dt><dd>{usd0(FLOOR)} · {usd0(ACCT + acc.profit - FLOOR)} away</dd></div>
          <div><dt>10% below the highest</dt><dd>{usd0(0.9 * (ACCT + acc.eq.cHi))} · {usd0(ACCT + acc.profit - 0.9 * (ACCT + acc.eq.cHi))} away</dd></div>
          <div><dt>Closed balance now</dt><dd>{usd0(ACCT + acc.profit)}</dd></div>
          <div><dt>Lowest equity</dt><dd className={ACCT + acc.eq.lowest <= FLOOR ? "negative" : ""}>{usd0(ACCT + acc.eq.lowest)} · {when(acc.eq.lowestT)}</dd></div>
          <div><dt>Closest to the 10% stop</dt><dd className={acc.eq.near10.usd <= 0 ? "negative" : ""}>{acc.eq.near10.usd <= 0 ? "TOUCHED" : `${usd0(acc.eq.near10.usd)} above`} · {when(acc.eq.near10.t)}</dd></div>
        </dl><small className="gm-sub">At a stop: close all positions, cancel all pending orders, stop the bot (on again only by hand) and send an alert. {ACCT + acc.eq.lowest > FLOOR && acc.eq.near10.usd > 0 ? "Not touched in this period." : "Touched in this period."} The live account values come when the Harvest EA sends its equity.</small></article>
        <article><h3>Result at 1.25 x</h3><dl>
          <div><dt>Profit after cost</dt><dd className={cls(acc.profit)}>{usd0(acc.profit)} ({pct(acc.profit, ACCT)})</dd></div>
          {(["peak", "below", "closed"] as Basis[]).map((b) => <div key={b}><dt>{BASIS_LABEL[b]}</dt><dd className={acc.eq[b].usd < 0 ? "negative" : ""}>{acc.eq[b].usd < 0 ? `${usd0(acc.eq[b].usd)} (${pct(acc.eq[b].usd, ACCT)})` : "none"}</dd></div>)}
          <div><dt>Below best balance, inside the minute</dt><dd className="negative">{usd0(acc.eq.belowIn.usd)}</dd></div>
          <div><dt>Worst day</dt><dd className={acc.worstDay ? "negative" : ""}>{acc.worstDay ? usd0(acc.worstDay.usd) : "none"}</dd></div>
          <div><dt>Most lots open at once</dt><dd>{acc.eq.mostLots.toFixed(2)}</dd></div>
        </dl></article>
      </div>
    </section>}

    <PlanBox g={g} data={data} loading={loading || !src} only="harvest" rec={rec} />


    {weeks.length > 0 && <section className="table-card"><div className="table-title"><h2>By week</h2><span className="tv-title-right">its lot plan, after cost · weeks from Monday (trading days to 17:00 New York)</span></div>
      <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Week of</th><th>Trades</th><th>Lots</th><th>Profit</th><th>Worst day</th></tr></thead>
        <tbody>{weeks.map((w) => <tr key={w.k}><td><b>{w.k}</b></td><td>{w.n}</td><td>{w.lots.toFixed(2)}</td><td className={cls(w.usd)}>{sg0(w.usd)}</td><td className={w.worst < 0 ? "negative" : ""}>{w.worst < 0 ? usd0(w.worst) : "none"}</td></tr>)}
          {st && <tr className="gm-book-all"><td><b>TOTAL</b></td><td>{st.n}</td><td>{st.lots.toFixed(2)}</td><td className={cls(st.profit)}>{sg0(st.profit)}</td><td className={st.worstDay ? "negative" : ""}>{st.worstDay ? usd0(st.worstDay.usd) : "none"}</td></tr>}</tbody></table></div>
      <p className="gm-plan-note gm-hv-note">Cost $17 a lot, round trip ({usd0(COST)}), inside every figure. Past weeks only; the next drawdown can be deeper.</p></section>}
  </main>;
}
