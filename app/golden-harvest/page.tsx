"use client";
// Golden Harvest (the Harvest demo account): its own page with its own switches (user, 18 Dec). Harvest = every Golden Grid trade
// at its base lot, a signal once at its signal lot (Top / Core / Wide), the test trades; Golden Map exit, after the $17 cost.
// The switches here act on Harvest's Golden Grid trades only (the Golden Grid page and Golden Signals keep their own); the signal
// and test trades follow the Golden Signals lists. 17 Dec part 2: the $50,000 account at 1.25 x with its account stop.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";
import { watchTvSync } from "../golden-demos/tvwatch";
import { COST, EMPTY_GOLDEN, loadGoldenFast, type DayMode, type GoldenData } from "../golden-demos/engine";
import { BASIS_LABEL, HV_LOTS, sizeTrades, type Basis, type PTrade } from "../golden-demos/planner";
import PlanBox from "../golden-demos/plan-box";
import LotsBar, { LotsCtx, pctOf, type LotsMode } from "../golden-demos/lots-bar";
import AcctLinesCard from "../golden-demos/acct-lines-card";
import { acctLine, HV_SPEC } from "../golden-demos/acct-lines";
import QuarterCard from "../golden-demos/quarter-card";
import { Q_FORMS, Q_NO_BO, qInPeriod } from "../golden-demos/quarter";
import { planSources } from "../golden-signals/report";
import SwitchCards from "../switch-cards/cards";
import { isOn } from "../dashboard/switch-fams";
import { DayStateBar, PaperLineTables } from "../golden-demos/paper-lines-view";
import { PP_KEYS, ppFigures } from "../golden-demos/paper-lines";
import { HV_ACCT as ACCT, HV_CHANGES, HV_NEW, HV_PAPER, HV_PART as PART, HV_SW as SW, hvGolden, HV_MD, HV_MD_FORMS, hvMdPaper, hvPaperRun, hvRecord, hvStats, hvSteerCount, hvTier, hvWithout, type HvKey as SwKey, type HvSw } from "./harvest";
import { bookedTl, nowSw } from "../golden-demos/switch-log";

const TOP_DAYS: [DayMode, string][] = [["all", "All"], ["today", "Today"], ["yesterday", "Yesterday"], ["week", "This week"], ["lastweek", "Last week"], ["month", "This month"], ["lastmonth", "Last month"], ["custom", "Range"]];

// 24 Dec (compounding option): with Lots = Fixed / Ladder / Weekly each dollar figure also in % of the account (set at each render)
let pctAcct = 0;
const usd0 = (v: number) => `${v < 0 ? "-" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}${pctAcct > 0 && Number.isFinite(v) ? ` (${pctOf(v, pctAcct)})` : ""}`;
const sg0 = (v: number) => `${v > 0 ? "+" : ""}${usd0(v)}`;
const cls = (v: number) => (v > 0 ? "positive" : v < 0 ? "negative" : "");
const pct = (v: number, b: number) => (b > 0 ? `${((v / b) * 100).toFixed(1)}%` : "—");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const when = (iso: string) => (iso ? `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]} ${iso.slice(11, 16)} UTC` : "—");

export default function GoldenHarvestPage() {
  useEffect(() => { document.body.dataset.theme = "dark"; }, []);
  const [data, setData] = useState<GoldenData>(EMPTY_GOLDEN);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    // 18 Dec: the TradingView rows checked every minute, read again when they changed (tvwatch.ts)
    let alive = true, readAt: string | undefined, stop = () => {};
    const load = (fresh: boolean) => loadGoldenFast(supabase, fresh).then((d) => { if (alive && (!fresh || !d.error)) { readAt = d.readAt; setData(d); } if (alive) setLoading(false); });
    load(false).then(() => { if (alive) stop = watchTvSync(() => readAt, () => load(true)); });
    return () => { alive = false; stop(); };
  }, []);
  const [swSet, setSw] = useState<Record<SwKey, boolean>>(SW);
  // 30 Dec: Harvest's board now (with the changes made on the page); its trades are booked with the switches of their entry minute, a switch
  // set another way here counts for every trade
  const board = useMemo(() => nowSw("harvest", data.swl, SW), [data.swl]);
  const boardWas = useRef<Record<SwKey, boolean>>(SW);
  useEffect(() => { const was = boardWas.current; boardWas.current = board; if (was !== board) setSw((o) => { const n = { ...o }; for (const k of Object.keys(board) as SwKey[]) if (board[k] !== was[k]) n[k] = board[k]; return n; }); }, [board]);
  const sw = useMemo((): HvSw => ({ ...swSet, tl: bookedTl("harvest", data.swl, swSet, SW) }), [swSet, data.swl]);
  const [days, setDays] = useState<DayMode>("all");
  const [dFrom, setDFrom] = useState("2026-10-26");
  const [dTo, setDTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [basis] = useState<Basis>("peak");
  const [swOpen, setSwOpen] = useState(false);
  useEffect(() => { if (window.location.hash === "#switches") setSwOpen(true); }, []);   // a link to #switches opens the board

  const g = useMemo(() => hvGolden(data, sw, days, dFrom, dTo, loading), [data, days, dFrom, dTo, loading, sw]);
  const src = useMemo(() => (loading ? null : planSources(data)), [data, loading]);
  const tier = useMemo(() => (src ? hvTier(src) : new Map<string, number>()), [src]);
  const rec: PTrade[] = useMemo(() => (src ? hvRecord(g, src, sw) : []), [g, src, sw]);
  const per = useMemo(() => rec.filter((t) => t.s0 >= g.from / 60000 && t.s0 < g.to / 60000), [rec, g.from, g.to]);
  // 23 Dec paper lines T2 / RM / TG on Harvest's own trades (its lots), the marks and the state of the day from its engine run
  const hvPP = useMemo(() => { const at = new Map(g.recRows().map((r) => [r.tk ?? r.key, r]));
    return ppFigures(per.map((t) => { const r = at.get(t.key); return { key: t.key, t: t.s0 * 60000, play: t.play, tf: r?.tf ?? "", side: r?.side ?? "", v: t.v1 * t.lot, pp: r?.pp }; }), g.ppDays, g.from, g.to); }, [g, per]);
  // 24 Dec (team, compounding option): Lots = Fixed / Ladder / Weekly - every figure at that line of the Harvest account card
  const [lots, setLots] = useState<LotsMode>("page");
  pctAcct = lots === "page" ? 0 : ACCT;
  const hv = useMemo(() => hvStats(per, data.four, tier, lots), [per, data.four, tier, lots]);
  const st = hv?.st ?? null, acc = hv?.acc ?? null, parts = hv?.parts ?? [], weeks = hv?.weeks ?? [], won = hv?.won ?? 0, stop = hv?.stop;
  const full = useMemo(() => hvStats(rec, data.four, tier, lots), [rec, data.four, tier, lots]);
  // 22 Dec item 18: Harvest since 26 Oct with each change of items 14-16 undone, worked out one at a time on request
  const [wo, setWo] = useState<{ key: string; base: { profit: number; dd: number } | null; v: Record<string, { profit: number; dd: number; n: number } | null> }>({ key: "", base: null, v: {} });
  // kept until a switch changes (the page reads the newest rows every minute; that does not wipe the table, "Work out" again refreshes it)
  const woKey = JSON.stringify([sw, lots]);
  const runWo = () => {
    if (!src || !full) return;
    const base = { profit: full.st.profit, dd: full.st.eq.peak.usd };   // "with" from the same data as the "without" lines
    const out: Record<string, { profit: number; dd: number; n: number } | null> = {};
    setWo({ key: woKey, base, v: {} });
    (async () => { for (const c of HV_CHANGES) { await new Promise((r) => setTimeout(r, 30)); const R = hvWithout(data, src, sw, c, false, g); const h = R ? hvStats(R, data.four, tier, lots) : null;
      out[c.k] = h ? { profit: h.st.profit, dd: h.st.eq.peak.usd, n: h.st.n } : null; setWo({ key: woKey, base, v: { ...out } }); } })();
  };
  // 24 Dec new lot plan: item 4 in numbers, and item 7 on paper (since 26 Oct, worked out on request: the two-close stop is an
  // engine run)
  const steer = useMemo(() => (src && !loading ? hvSteerCount(g, src, sw) : null), [g, src, sw, loading]);
  const [pap, setPap] = useState<{ key: string; v: Record<string, ReturnType<typeof hvStats>> }>({ key: "", v: {} });
  const runPap = () => {
    if (!src) return;
    const out: Record<string, ReturnType<typeof hvStats>> = {};
    setPap({ key: woKey, v: {} });
    (async () => { for (const q of HV_PAPER) { await new Promise((r) => setTimeout(r, 30)); out[q.k] = hvStats(hvPaperRun(data, src, sw, q.k, g), data.four, tier, lots); setPap({ key: woKey, v: { ...out } }); } })();
  };
  // 28 Dec (team notes): Move-day targets on Harvest's Golden Grid trades at 28 and 12; on paper by trading day: 25 and 9 (before
  // part 1) and without the Move-day targets - one more engine run each, started after the page's own figures are shown
  type MdP = ReturnType<typeof hvMdPaper>;
  const [mdp, setMdp] = useState<{ key: string; v: Partial<Record<"p1" | "nomd", MdP>> }>({ key: "", v: {} });
  const mdKey = JSON.stringify([data.readAt, sw, g.from, g.to]);
  useEffect(() => {
    if (loading || !src) return;
    let stop = false; const out: Partial<Record<"p1" | "nomd", MdP>> = {};
    setMdp({ key: mdKey, v: {} });
    (async () => { for (const f of HV_MD_FORMS) { await new Promise((r) => setTimeout(r, 400)); if (stop) return; out[f.k] = hvMdPaper(data, src, sw, per, g.from, g.to, f.k); setMdp({ key: mdKey, v: { ...out } }); } })();
    return () => { stop = true; };
  }, [mdKey, loading, src, data, sw, per, g.from, g.to]);
  const onN = Object.values(swSet).filter(Boolean).length, isDef = (Object.keys(SW) as SwKey[]).every((k) => sw[k] === board[k]);
  // the switches turned the other way from the Harvest board (a what-if on this page)
  const chg = useMemo(() => Object.fromEntries(Object.entries(swSet as Record<string, boolean>).filter(([k, v]) => v !== isOn(board, k))), [swSet, board]);

  return <LotsCtx.Provider value={{ lots, acct: lots === "page" ? 0 : ACCT }}><main className="dark-theme gm-page gm-hv">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">GOLDEN HARVEST · THE HARVEST DEMO ACCOUNT</p><h1>Golden <span>Harvest</span></h1>
      <p className="subhead">Every Golden Grid trade at the base lot {HV_LOTS.gate} (a Reclaim x min(3, 5.42 / stop distance), x1.3 aligned), a signal once at its signal lot (Top {sw.hp1 ? HV_NEW.top : HV_LOTS.top}; Core {HV_LOTS.core} when entered 05:00-08:59 PKT, else the base {HV_LOTS.gate} x1.3 when aligned; Wide the base {HV_LOTS.gate} x1.3 when aligned), {sw.hp2 ? `the Community view's Reclaim M5-M6 line (10:00-17:59 PKT) at ${HV_NEW.rm} or its Golden Grid lot if larger` : "the Reclaim M5-M6 list at 0.2"}, {sw.hp3 ? "Reclaim New York only as a Golden Grid trade" : `Reclaim New York at ${HV_LOTS.test}`}, Break M5 at {HV_LOTS.test}{sw.hp4 ? `; a Community view signal (Top or the Reclaim M5-M6 line) steers every other trade for ${HV_NEW.steerMin} minutes after its entry minute: same side x${HV_NEW.same}, against x${HV_NEW.against} (the latest signal only)` : ""}; no trade twice; the factors multiplied, lots rounded down once to 0.01 (at least 0.01) and cut to 3% of the starting balance at the stop. Golden Map exit, after the $17 cost. The switches on this page act on Harvest&apos;s trades only; the Golden Grid page and Golden Signals keep their own.</p></div></section>

    <LotsBar value={lots} onChange={setLots} acct={ACCT} name="Golden Harvest" skipped={hv?.line ? hv.line.refused.length + hv.line.noStop.length + hv.line.stopped.length : undefined} />
    <fieldset className="time-filter gm-timebar" aria-label="Period"><legend>Period</legend><div className="time-filter-buttons gm-time-buttons">
      {TOP_DAYS.map(([v, l]) => <button key={v} type="button" className={days === v ? "active" : ""} aria-pressed={days === v} onClick={() => setDays(v)}>{l}</button>)}</div>
      {days === "custom" && <span className="tv-dates gm-dates"><label>From <input type="date" value={dFrom} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} onChange={(e) => setDTo(e.target.value)} /></label></span>}
      <p className="period-line">{loading ? "Loading…" : `${g.dayLabel} · closed trades from 26 Oct`}</p>
    </fieldset>
    <details className="gm-switches" open={swOpen} onToggle={(e) => setSwOpen((e.target as HTMLDetailsElement).open)}><summary>Harvest switches · {onN} of {Object.keys(SW).length} on{isDef ? " (Harvest default)" : ""} · click to change</summary>
      <p className="gm-plan-what gm-hv-note">These act on Harvest&apos;s Golden Grid trades only (signals and tests follow the Golden Signals lists, switches off). The lot switches change the Golden Grid trades&apos; base lot 0.05. {!isDef && <button type="button" className="gm-link" onClick={() => setSw(board)}>Back to the Harvest default</button>}</p>
      {/* 23 Dec note 6: the switches as cards with the Harvest account with each one on and off (the board's own switches) */}
      <SwitchCards p="harvest" data={data} loading={loading} on={swOpen} from={g.from} to={g.to} label={g.dayLabel} chg={chg} title="Golden Harvest switches"
        onSw={(k, v) => setSw((o) => ({ ...o, [k]: v }) as Record<SwKey, boolean>)} onReset={() => setSw(board)} />
    </details>

    <p className="gm-plan-note gm-hv-note">Move-day targets: <b>{sw.md ? "ON" : "OFF"}</b>{sw.md === board.md ? "" : " (changed here)"} · score line 0.2 at 09:00 PKT · first target ${HV_MD.mdU} · stop to the entry once ${HV_MD.mdS} in front (Strike, Run and Guard) · entries before 18:00 PKT · Bounces and Reclaims M1-M6 of Harvest&apos;s Golden Grid trades (signals, tests, breakouts and every lot as they are) · the demo account takes the same exits · 28 and 12 from the open of Mon 28 Dec 04:00 PKT · 25 and 9 and without the targets on paper below</p>

    {!loading && <section className="table-card"><div className="table-title"><h2>Move-day targets · by trading day</h2><span className="tv-title-right">{g.dayLabel} · its lot plan (3 % cut), after cost · the board{sw.md ? ` (${HV_MD.mdU} and ${HV_MD.mdS})` : " (off)"} and two forms on paper</span></div>
      {mdp.key !== mdKey || !mdp.v.p1 ? <p className="gm-plan-note">Working out the paper forms (a few seconds)…</p>
        : (() => { const P = mdp.v.p1!, N = mdp.v.nomd, nd = new Map((N?.days ?? []).map((d) => [d.day, d])), L = P.days.filter((d) => d.n > 0 || (nd.get(d.day)?.n ?? 0) > 0);
          const wd = (w: { day: string; usd: number } | null) => (w ? `${usd0(w.usd)} ${w.day.slice(5)}` : "none");
          return <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Trading day</th><th>The board</th><th>{HV_MD_FORMS[0].label}<span className="entry-sub">paper · trades changed · board minus paper</span></th><th>{HV_MD_FORMS[1].label}<span className="entry-sub">paper · trades changed · board minus paper</span></th></tr></thead>
          <tbody><tr className="gm-book-all"><td><b>TOTAL</b></td><td className={cls(P.total.with)}><b>{usd0(P.total.with)}</b><small className="gm-wd"> {P.trades.with.toLocaleString("en-US")} trades · losing days {P.losing.with} · worst {wd(P.worst.with)}</small></td>
              <td className={cls(P.total.without)}>{usd0(P.total.without)}<small className="gm-wd"> {P.total.n} · {sg0(P.total.with - P.total.without)} · losing days {P.losing.without} · worst {wd(P.worst.without)}</small></td>
              <td className={N ? cls(N.total.without) : ""}>{N ? <>{usd0(N.total.without)}<small className="gm-wd"> {N.total.n} · {sg0(N.total.with - N.total.without)} · losing days {N.losing.without} · worst {wd(N.worst.without)}</small></> : "working out…"}</td></tr>
            {L.map((d) => { const n = nd.get(d.day); return <tr key={d.day}><td>{d.day}</td><td className={cls(d.with)}>{usd0(d.with)}</td><td className={cls(d.without)}>{usd0(d.without)}<small className="gm-wd"> {d.n} · {sg0(d.with - d.without)}</small></td>
              <td className={n ? cls(n.without) : ""}>{n ? <>{usd0(n.without)}<small className="gm-wd"> {n.n} · {sg0(n.with - n.without)}</small></> : "—"}</td></tr>; })}
            {!L.length && <tr><td className="empty" colSpan={4}>No trade changed in this period.</td></tr>}</tbody></table></div>; })()}
      <p className="gm-plan-note gm-hv-note">Only the days where a form changed a trade are listed; the total line is the whole period. A move day = the 09:00 PKT score above the line.</p>
    </section>}

    {!loading && <QuarterCard name="Golden Harvest" k={JSON.stringify([data.readAt, sw])} data={data} ready={!!src} forms={[Q_FORMS[0], Q_NO_BO, ...Q_FORMS.slice(1)]} lots="its lot plan (3 % cut)"
      make={() => { const P = qInPeriod(rec); return { P, T: sizeTrades(P, 1, ACCT, "none", true).T, line: (p) => acctLine(p, HV_SPEC, "ladder", data.four), elig: (t) => (tier.get(t.key) ?? 0) === 0 }; }}
      note="Only the trades of its Golden Grid part keep a quarter; signals, tests and breakouts stay as they are. The day in plus and the Day guard read every trade of the page; the second form reads them without Golden Breakout." />}

    {!loading && <section className="table-card"><div className="table-title"><div><p className="eyebrow">PAPER LINES · 23 DEC</p><h2>T2 · RM · TG on Harvest&apos;s own trades</h2>
      <p className="entry-sub">Paper only, no trade changes: from six years of back-test zones (RM and TG have not met one live day) · each trade at its Harvest lot, Golden Map, after $17 a lot · a trade marked by more than one line is under each; &quot;all three together&quot; counts it once</p></div></div>
      <DayStateBar days={g.ppDays} />
      {PP_KEYS.map((k) => <PaperLineTables key={k} P={hvPP} k={k} on={k === "all" ? sw.t2 && sw.rm && sw.tg : sw[k]} />)}
    </section>}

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

    {/* 17 Dec part 2: the $50,000 account at 1.25 x the lot plan, with its account stop on the equity */}
    {acc && <section className="table-card gm-acct">
      <div className="table-title"><h2>$50,000 account · 1.25 x the lot plan</h2><span className="tv-title-right">from the start of the period ({g.dayLabel}) · equity = closed balance + open trades at the worst price inside each minute</span></div>
      <div className="gm-plan-boxes gm-acct-body">
        <article><h3>Lots</h3><dl>
          <div><dt>Golden Grid trades</dt><dd>0.05 x 1.25 → 0.06 (aligned x1.3: 0.08)</dd></div>
          <div><dt>Top / Core 05:00-08:59 PKT / other signals</dt><dd>{sw.hp1 ? "0.31" : "0.62"} / 0.25 / 0.06 (aligned {sw.hp4 ? "0.08" : "0.07"})</dd></div>
          <div><dt>{sw.hp2 ? "Reclaim M5-M6 line" : "Reclaim M5-M6 list"}</dt><dd>{sw.hp2 ? "0.37" : "0.25"}</dd></div>
          <div><dt>Break M5{sw.hp3 ? "" : " / Reclaim New York"}</dt><dd>0.12</dd></div>
          {sw.hp4 && <div><dt>Steer by a signal</dt><dd>x{HV_NEW.same} / x{HV_NEW.against}, then rounded down</dd></div>}
          <div><dt>Max risk a trade</dt><dd>3% of the balance</dd></div>
          <div><dt>Compounding</dt><dd>off</dd></div>
        </dl><small className="gm-sub">No trade or pending order without a stop loss.</small></article>
        <article><h3>Account stop (on equity)</h3><dl>
          <div><dt>Highest closed balance</dt><dd>{usd0(stop!.hi)}</dd></div>
          <div><dt>Hard floor</dt><dd>{usd0(stop!.floor)} · {usd0(stop!.floorAway)} away</dd></div>
          <div><dt>10% below the highest</dt><dd>{usd0(stop!.ten)} · {usd0(stop!.tenAway)} away</dd></div>
          <div><dt>Closed balance now</dt><dd>{usd0(stop!.now)}</dd></div>
          <div><dt>Lowest equity</dt><dd className={stop!.lowest <= stop!.floor ? "negative" : ""}>{usd0(stop!.lowest)} · {when(stop!.lowestT)}</dd></div>
          <div><dt>Closest to the 10% stop</dt><dd className={stop!.near10.usd <= 0 ? "negative" : ""}>{stop!.near10.usd <= 0 ? "TOUCHED" : `${usd0(stop!.near10.usd)} above`} · {when(stop!.near10.t)}</dd></div>
        </dl><small className="gm-sub">At a stop: close all positions, cancel all pending orders, stop the bot (on again only by hand) and send an alert. {stop!.touched ? "Touched in this period." : "Not touched in this period."} The demo account bot does this itself from 28 Dec, also the day-end close (16:45 New York; on an early-close day 15 minutes before the end of trading). The live account values come when the account bot sends its equity.</small></article>
        <article><h3>Result at 1.25 x</h3><dl>
          <div><dt>Profit after cost</dt><dd className={cls(acc.profit)}>{usd0(acc.profit)} ({pct(acc.profit, ACCT)})</dd></div>
          {(["peak", "below", "closed"] as Basis[]).map((b) => <div key={b}><dt>{BASIS_LABEL[b]}</dt><dd className={acc.eq[b].usd < 0 ? "negative" : ""}>{acc.eq[b].usd < 0 ? `${usd0(acc.eq[b].usd)} (${pct(acc.eq[b].usd, ACCT)})` : "none"}</dd></div>)}
          <div><dt>Below best balance, inside the minute</dt><dd className="negative">{usd0(acc.eq.belowIn.usd)}</dd></div>
          <div><dt>Worst day</dt><dd className={acc.worstDay ? "negative" : ""}>{acc.worstDay ? usd0(acc.worstDay.usd) : "none"}</dd></div>
          <div><dt>Most lots open at once</dt><dd>{acc.eq.mostLots.toFixed(2)}</dd></div>
        </dl></article>
      </div>
    </section>}

    {/* 24 Dec (account option note): the $50,000 account with three lines - Fixed (1.25 x the plan), Ladder, Weekly */}
    <AcctLinesCard spec={HV_SPEC} trades={per} four={data.four} period={g.dayLabel} loading={loading || !src} planTxt="Plan = each trade at its Harvest lot plan (1 x); Fixed = 1.25 x the plan." />

    <PlanBox g={g} data={data} loading={loading || !src} only="harvest" rec={rec} />


    {full && <section className="table-card"><div className="table-title"><h2>New lot plan (24 Dec) · signals steering and the paper lines</h2><span className="tv-title-right">since 26 Oct · its lot plan, after cost · the paper lines change nothing on the board{pap.key === woKey ? <> · <button type="button" onClick={runPap} disabled={!src}>Work out again</button></> : null}</span></div>
      <p className="gm-plan-note">{steer ? <>Item 4: <b>{steer.signals}</b> Community view signals (Top and the Reclaim M5-M6 line, 10:00-17:59 PKT) · <b>{steer.up.toLocaleString("en-US")}</b> trades at x{HV_NEW.same} (same side) · <b>{steer.down}</b> at x{HV_NEW.against} (against), in the {HV_NEW.steerMin} minutes after a signal&apos;s entry minute (the latest signal only; Top keeps its lot).</> : "Item 4 (a signal steers the lots) is off on the board."}</p>
      {pap.key !== woKey ? <p className="gm-plan-note"><button type="button" className="primary" onClick={runPap} disabled={!src}>Work out the paper lines</button> (item 7, a few seconds)</p>
        : <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Line</th><th>Trades</th><th>Lots</th><th>Profit</th><th>Losing days</th><th>Worst day</th><th>Drawdown<span className="entry-sub">at the minute close</span></th><th>Drawdown<span className="entry-sub">inside the minute</span></th></tr></thead>
          <tbody>{[{ k: "now", label: "Now (the plan on the board)", h: full }, ...HV_PAPER.map((q) => ({ k: q.k, label: `Paper · ${q.label}`, h: pap.v[q.k] }))].map(({ k, label, h }) => <tr key={k}><td><b>{label}</b></td>
            {k in pap.v || k === "now" ? (h ? <><td>{h.st.n.toLocaleString("en-US")}</td><td>{h.st.lots.toFixed(2)}</td><td className={cls(h.st.profit)}>{usd0(h.st.profit)}{k !== "now" && <small className="gm-wd"> {sg0(h.st.profit - full.st.profit)}</small>}</td><td>{h.st.losingDays} of {h.st.days}</td>
              <td className={h.st.worstDay ? "negative" : ""}>{h.st.worstDay ? `${usd0(h.st.worstDay.usd)} ${h.st.worstDay.day.slice(5)}` : "none"}</td><td className="negative">{usd0(h.st.eq.peak.usd)}</td><td className="negative">{usd0(h.st.eq.peakIn.usd)}</td></> : <td colSpan={7}>—</td>) : <td colSpan={7}>working out…</td>}</tr>)}</tbody></table></div>}
      <p className="gm-plan-note gm-hv-note">The account card above has the side limit at 7% (item 6) with 8%, 6% and no limit to compare.</p>
    </section>}

    {full && <section className="table-card"><div className="table-title"><h2>With / without each change (22 Dec items 14-16, 24 Dec lot plan items 1-4)</h2><span className="tv-title-right">since 26 Oct · its lot plan, after cost · one change undone at a time, the rest as on the board{wo.key === woKey ? <> · <button type="button" onClick={runWo} disabled={!src}>Work out again</button></> : null}</span></div>
      {wo.key !== woKey ? <p className="gm-plan-note"><button type="button" className="primary" onClick={runWo} disabled={!src}>Work out</button> (about a second a line)</p>
        : <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Change</th><th>With (now)</th><th>Without</th><th>The change makes</th><th>Drawdown with / without<span className="entry-sub">at the minute close</span></th></tr></thead>
          <tbody>{HV_CHANGES.map((c) => { const w = wo.v[c.k], B = wo.base ?? { profit: full.st.profit, dd: full.st.eq.peak.usd }; return <tr key={c.k}><td><b>{c.label}</b></td><td className={cls(B.profit)}>{usd0(B.profit)}</td>
            <td>{c.k in wo.v ? (w ? <span className={cls(w.profit)}>{usd0(w.profit)}</span> : "off on the board") : "working out…"}</td>
            <td>{w ? <b className={cls(B.profit - w.profit)}>{sg0(B.profit - w.profit)}</b> : "—"}</td>
            <td>{w ? `${usd0(B.dd)} / ${usd0(w.dd)}` : "—"}</td></tr>; })}</tbody></table></div>}
    </section>}

    {weeks.length > 0 && <section className="table-card"><div className="table-title"><h2>By week</h2><span className="tv-title-right">its lot plan, after cost · weeks from Monday (trading days to 17:00 New York)</span></div>
      <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Week of</th><th>Trades</th><th>Lots</th><th>Profit</th><th>Worst day</th></tr></thead>
        <tbody>{weeks.map((w) => <tr key={w.k}><td><b>{w.k}</b></td><td>{w.n}</td><td>{w.lots.toFixed(2)}</td><td className={cls(w.usd)}>{sg0(w.usd)}</td><td className={cls(w.worst)}>{sg0(w.worst)}{w.worstDay ? <small className="gm-wd"> {w.worstDay}</small> : null}</td></tr>)}
          {st && <tr className="gm-book-all"><td><b>TOTAL</b></td><td>{st.n}</td><td>{st.lots.toFixed(2)}</td><td className={cls(st.profit)}>{sg0(st.profit)}</td><td className={st.worstDay ? "negative" : ""}>{st.worstDay ? usd0(st.worstDay.usd) : "none"}</td></tr>}</tbody></table></div>
      <p className="gm-plan-note gm-hv-note">Cost $17 a lot, round trip ({usd0(COST)}), inside every figure. Past weeks only; the next drawdown can be deeper.</p></section>}
  </main></LotsCtx.Provider>;
}
