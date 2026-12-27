"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import SiteNav from "../site-nav";
import PlanBox from "../golden-demos/plan-box";
import AcctLinesCard from "../golden-demos/acct-lines-card";
import QuarterCard from "../golden-demos/quarter-card";
import { Q_FORMS, qInPeriod } from "../golden-demos/quarter";
import { sizeTrades } from "../golden-demos/planner";
import { SG_LOTS, SG_PAPER, SG_RULE, SG_SPEC, acctLine, lotPlan, signalsAcctTrades } from "../golden-demos/acct-lines";
import LotsBar, { LotsCtx, pctOf, type LotsMode } from "../golden-demos/lots-bar";
import { supabase } from "../supabase";
import { watchTvSync } from "../golden-demos/tvwatch";
import { EMPTY_GOLDEN, isoT, loadGoldenFast, tfLabel, type GoldenData } from "../golden-demos/engine";
import { addDay, tradingDayOf, tradingDayStart, tradingToday, tradingWeekOf } from "../trading-day";
import { planSources, signalsReport, ALL_FILTERS as SIG_SW, CHECK_FROM, CHECK_TO } from "./report";
import SwitchCards from "../switch-cards/cards";
import CommunityView from "./community-view";
import { isOn } from "../dashboard/switch-fams";
import { dayOf, figures, LISTS, M15_DEFAULT, TIER_LOTS_DEFAULT, SECTIONS, SECTION_INFO, TESTS, weekOf, type Figures, type M15Set, type ListName, type Section, type Signal, type TestName } from "./signals";

// Golden Signals (the team's note v9, 12 Dec 2026): a record and a label beside the Golden Gate demo script - no extra orders,
// nothing in the script's own trading changes. Same data and rules as the Golden Gate Updated page.

type PeriodMode = "check" | "week" | "since" | "all" | "custom";
const PERIODS: [PeriodMode, string][] = [["check", "Check period (1 Nov – 11 Dec)"], ["week", "This week"], ["since", "Since 1 Nov 22:00"], ["all", "All time"], ["custom", "Date range"]];
// 24 Dec (compounding option): with Lots = Fixed / Ladder / Weekly each dollar figure also in % of the account (set at each render)
let pctAcct = 0;
const usd = (v: number | null | undefined) => (v == null ? "—" : `${v < 0 ? "-" : "+"}${Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 0 })}${pctAcct > 0 ? ` (${pctOf(v, pctAcct)})` : ""}`);
const cls = (v: number | null | undefined) => (v == null ? "" : v > 0 ? "positive" : v < 0 ? "negative" : "");
const utc = (iso: string) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString().slice(0, 16).replace("T", " ") : iso || "—");
const pkt = (iso: string) => new Date(Date.parse(iso) + 5 * 3600000).toISOString().slice(0, 16).replace("T", " ");
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const tradingDayOfIso = (iso: string) => tradingDayOf(Date.parse(iso));
// this week = the trading week (from Sunday 17:00 New York)
const weekStart = () => tradingDayStart(tradingWeekOf(tradingToday()));

export default function GoldenSignalsPage() {
  const [data, setData] = useState<GoldenData>(EMPTY_GOLDEN);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<PeriodMode>("check");
  const [dFrom, setDFrom] = useState("2026-11-01");
  const [dTo, setDTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [lots, setLots] = useState({ top: 2, core: 1, wide: 0.5 });
  const [list, setList] = useState<ListName>("Top");
  // 15 Dec: the time sections (Total = Early + Community, the signal hours as before; the Night is data only)
  const [sec, setSec] = useState<"Total" | Section>("Total");
  const [test, setTest] = useState<TestName>("Reclaim M5-M6");   // 15 Dec: the tagged test shown below
  // 23 Dec "Signals M15 filter": on for the Wide-tier signals; the Reclaim New York and Break M5 tests on paper unless ticked
  const [m15, setM15] = useState<M15Set>(M15_DEFAULT);
  const [swcOpen, setSwcOpen] = useState(false), [swc, setSwc] = useState<Record<string, boolean>>({});   // 23 Dec note 6

  useEffect(() => { document.body.dataset.theme = "dark"; }, []);
  useEffect(() => {
    let alive = true, readAt: string | undefined, stop = () => {};
    // the one compressed server snapshot (/api/golden-data) as on Golden Gate Updated; the TradingView rows checked every minute,
    // read again (fresh) when they changed (tvwatch.ts, 18 Dec)
    async function load(fresh = false) {
      const d = await loadGoldenFast(supabase, fresh);
      if (!alive) return;
      if (d.error) setError(d.error);
      readAt = d.readAt; setData(d); setLoading(false);
    }
    load().then(() => { if (alive) stop = watchTvSync(() => readAt, () => load(true)); });
    return () => { alive = false; stop(); };
  }, []);

  const [fromMs, toMs] = mode === "check" ? [CHECK_FROM, CHECK_TO] : mode === "week" ? [weekStart(), Infinity] : mode === "since" ? [CHECK_FROM, Infinity] : mode === "all" ? [0, Infinity]
    : [dFrom ? tradingDayStart(dFrom) : 0, dTo ? tradingDayStart(addDay(dTo, 1)) : Infinity];
  // 24 Dec (account option note): the $50,000 account card at a quarter of the page lots (the period above), with or without the tests
  const [acTests, setAcTests] = useState(true);
  // 28 Dec setup (point 5): the account's rule (Top 0.66 from H1 ADX 20, Core 05:00-08:59 PKT, Wide outside), or one of its paper lines
  const [acRule, setAcRule] = useState("");
  const rule = SG_PAPER.find((x) => x.k === acRule)?.rule ?? SG_RULE;
  const acT = useMemo(() => (loading ? [] : signalsAcctTrades(planSources(data), acTests, rule).filter((x) => x.s0 >= fromMs / 60000 && x.s0 < toMs / 60000)), [data, loading, acTests, fromMs, toMs, rule]);
  // the paper lines beside the account (Fixed and Ladder of each, same period and tests choice)
  const paperT = useMemo(() => (loading ? [] : SG_PAPER.map((x) => { const T = signalsAcctTrades(planSources(data), acTests, x.rule).filter((t) => t.s0 >= fromMs / 60000 && t.s0 < toMs / 60000);
    return { ...x, f: acctLine(T, SG_SPEC, "fixed", data.four), l: acctLine(T, SG_SPEC, "ladder", data.four) }; })), [data, loading, acTests, fromMs, toMs]);
  // 24 Dec (team, compounding option): Lots = Fixed / Ladder / Weekly - every signal and test at its lot on that line of the account
  // card (its trades: the Wide list once a signal, with the tests as the card's tests choice)
  const [lotsM, setLotsM] = useState<LotsMode>("page");
  const plan = useMemo(() => (lotsM === "page" || loading ? null : lotPlan(acT, SG_SPEC, lotsM, data.four, lotsM)), [lotsM, loading, acT, data.four]);
  pctAcct = plan ? SG_SPEC.acct : 0;
  const rep = useMemo(() => (loading ? null : signalsReport(data, fromMs, Number.isFinite(toMs) ? toMs : Date.now() + 86400000, lots, m15, plan)), [data, loading, fromMs, toMs, lots, m15, plan]);
  const sigOf = (l: ListName): Signal[] => (!rep ? [] : sec === "Total" ? rep.lists[l].signals : rep.lists[l].sec[sec].signals);
  const figOf = (l: ListName): Figures | undefined => (!rep ? undefined : sec === "Total" ? rep.lists[l].fig : rep.lists[l].sec[sec].fig);
  const mapFigOf = (l: ListName): Figures | undefined => (!rep ? undefined : sec === "Total" ? rep.lists[l].mapFig : rep.lists[l].sec[sec].mapFig);
  const rows: Signal[] = sigOf(list);
  const wideTierFig = useMemo(() => { if (!rep) return undefined; if (sec === "Total") return rep.wideTier; const w = rep.lists.Wide.sec[sec].signals; return figures(w, (i) => w[i].tierNet, rep.period); }, [rep, sec]);
  const wideTierMapFig = useMemo(() => { if (!rep) return undefined; if (sec === "Total") return rep.wideTierMap; const w = rep.lists.Wide.sec[sec].signals; return figures(w, (i) => w[i].mapTierNet, rep.period); }, [rep, sec]);

  // [name, Run figures (the play's own exit), Golden Map figures of the same signals] (16 Dec)
  const summary3: [string, Figures | undefined, Figures | undefined][] = rep ? [
    ...LISTS.slice(0, 3).map((l) => [`Golden Signals ${l}`, figOf(l), mapFigOf(l)] as [string, Figures, Figures]),
    [`Golden Signals Wide, tier lot ${lots.top} / ${lots.core} / ${lots.wide}`, wideTierFig, wideTierMapFig],
    ...LISTS.slice(3).map((l) => [l, figOf(l), mapFigOf(l)] as [string, Figures, Figures]),
    ...(sec === "Total" ? [["Golden Gate itself (one lot)", rep.gg.oneLot, rep.gg.mapOneLot], ["Golden Gate itself (lot used)", rep.gg.lotUsed, rep.gg.mapLotUsed], ["Golden Harvest (account 7 lots)", rep.harvest.run, rep.harvest.map]] as [string, Figures, Figures][] : []),
  ] : [];
  const summary: [string, Figures | undefined][] = summary3.map(([n, f]) => [n, f]);
  const mapByName = new Map(summary3.map(([n, , m]) => [n, m]));
  const secLabel = sec === "Total" ? "Total (Early + Community)" : `${sec} · ${SECTION_INFO[sec]}`;
  // one line under each list name in the week-by-week table: which plays and charts it holds
  const listNote = (name: string) => name === "Golden Signals Top" ? "Bounce M10+ · Rebound M15+ · on M20+ or with a double"
    : name === "Golden Signals Core" ? "Bounce M10+ · Rebound M15+"
    : name === "Golden Signals Wide" ? "Bounce M5+ · Rebound M15+"
    : name.startsWith("Golden Signals Wide, tier lot") ? "The Wide signals at the lot of their tier (Top / Core / Wide)"
    : name.startsWith("Confirmed ") ? `${name.slice(10)} signals with a double, no ${name.slice(10)} signal open`
    : name.startsWith("Golden Gate itself") ? "All four plays (Bounce, Break, Rebound, Reclaim) · every chart"
    : name.startsWith("Golden Harvest") ? "Every Golden Gate trade at 0.05 (with the new switches of 18 Dec: Double turn pause, Bull→Bear Asia only, NY first hour release, Rebound 3-zone target); a signal once at Top 0.5 / Core 0.2 / Wide 0.1, a test at 0.1 (signals as now); Reclaim x zone-size lot" : "";
  // 18 Dec v4 item 9: under Top / Core / Wide (at the tier lot) and under Golden Harvest, a paper line with the new switches
  // (Double turn pause, Bull→Bear Asia only, NY first hour release, Rebound 3-zone target), Golden Map, after cost, the chosen period
  const pLine = (lab: string, f: Figures, base: Figures) => { const dv = f.total - base.total;
    return <span className="entry-sub gs-paper"><i>paper · </i>{lab}: profit <b className={cls(f.total)}>{usd(f.total)}</b> (<span className={cls(dv)}>{usd(dv)}</span> vs now) · worst drawdown {f.drop.amount < 0 ? usd(f.drop.amount) : "none"} · worst day {f.days.worst && f.days.worst[1] < 0 ? `${usd(f.days.worst[1])} ${shortDay(f.days.worst[0])}` : "none"} · losing days {f.days.losing} (now {base.days.losing})</span>; };
  const paperOf = (name: string) => {
    if (!rep || sec !== "Total") return null;
    const L = name === "Golden Signals Top" ? "Top" : name === "Golden Signals Core" ? "Core" : name === "Golden Signals Wide" ? "Wide" : null;
    if (L) { const o = rep.newSwitches[L]; return <>{pLine(`With the new switches, ${L} at ${o.lot} lot`, o.withNew, o.now)}{rep.paper22.map((q) => <Fragment key={q.key}>{pLine(`${q.label}, ${L} at ${o.lot} lot`, q.lists[L], o.now)}</Fragment>)}</>; }
    if (name.startsWith("Golden Harvest")) return <>{pLine("Before item 9 (no new switch on any trade)", rep.harvestBefore.map, rep.harvest.map)}{pLine("New switches on all trades, signals included", rep.harvestPaper.map, rep.harvest.map)}</>;
    return null;
  };
  const weeks = rep ? [...new Set(summary.flatMap(([, f]) => f?.weeks.list.map((w) => w.week) ?? []))].sort() : [];

  async function exportExcel() {
    if (!rep) return;
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook(), r0 = (v: number | null) => (v == null ? "" : Math.round(v * 100) / 100);
    const sum = wb.addWorksheet("Summary");
    sum.columns = [{ width: 44 }, ...Array(14).fill({ width: 14 })];
    sum.addRow([`Golden Signals · ${PERIODS.find(([v]) => v === mode)?.[1]} · ${secLabel}`, `${isoT(new Date(fromMs).toISOString())} to ${Number.isFinite(toMs) ? isoT(new Date(toMs).toISOString()) : "now"} UTC`, `${rep.period.tradingDays} trading days`]).font = { bold: true, size: 13 };
    sum.addRow([]);
    sum.addRow(["List", "Signals", "Wins", "Losses", "Win rate", "Total (Run)", "Golden Map total", "Golden Map win rate", "Deepest drop", "Drop from (UTC)", "Drop to (UTC)", "Losing days", "Days with a signal", "Worst day", "Best day", "Losing weeks", "A week / a day / most in a day"]).font = { bold: true };
    for (const [name, f, m] of summary3) if (f) sum.addRow([name, f.n, f.wins, f.losses, f.winRate == null ? "" : `${f.winRate.toFixed(1)}%`, r0(f.total), m ? r0(m.total) : "", m?.winRate == null ? "" : `${m.winRate.toFixed(1)}%`, r0(f.drop.amount), isoT(f.drop.from), isoT(f.drop.to), f.days.losing, f.days.withSignal,
      f.days.worst ? `${r0(f.days.worst[1])} (${f.days.worst[0]})` : "", f.days.best ? `${r0(f.days.best[1])} (${f.days.best[0]})` : "", `${f.weeks.losing} of ${f.weeks.n}`, `${f.perWeek.toFixed(1)} / ${f.perDay.toFixed(1)} / ${f.days.mostInOneDay}`]);
    sum.addRow([]);
    sum.addRow(["By week (signals / Run / Golden Map)", ...weeks.map((w) => `Week of ${w}`)]).font = { bold: true };
    for (const [name, f, m] of summary3) if (f) sum.addRow([name, ...weeks.map((w) => { const o = f.weeks.list.find((x) => x.week === w), q = m?.weeks.list.find((x) => x.week === w); return o ? `${o.n} / ${r0(o.total)} / ${q ? r0(q.total) : ""}` : ""; })]);
    sum.addRow([]);
    sum.addRow(["By time section (signals / win rate / Run total / Golden Map total, after cost)", ...SECTIONS.map((k) => `${k} · ${SECTION_INFO[k]}`), "Total (Early + Community)"]).font = { bold: true };
    const cell = (f: Figures, m: Figures) => `${f.n} / ${f.winRate == null ? "—" : `${f.winRate.toFixed(1)}%`} / ${r0(f.total)} / ${r0(m.total)}`;
    for (const l of LISTS) sum.addRow([l, ...SECTIONS.map((k) => cell(rep.lists[l].sec[k].fig, rep.lists[l].sec[k].mapFig)), cell(rep.lists[l].fig, rep.lists[l].mapFig)]);
    sum.addRow([]);
    sum.addRow(["Old community view (Core, 09:00-17:59 PKT)", "Signals", "Wins", "Losses", "Win rate", "Total (Run)", "Golden Map total"]).font = { bold: true };
    for (const [nm, f, m] of [["One lot", rep.communityFig.oneLot, rep.communityFig.mapOneLot], [`Tier lot (Top ${lots.top}, Core ${lots.core})`, rep.communityFig.tierLot, rep.communityFig.mapTierLot]] as [string, Figures, Figures][]) sum.addRow([nm, f.n, f.wins, f.losses, f.winRate == null ? "" : `${f.winRate.toFixed(1)}%`, r0(f.total), r0(m.total)]);
    sum.addRow([]);
    sum.addRow(["Floating drawdown (open trades): not on the website yet - the script's own figure from ticks is the exact one."]);
    // 23 Dec: the new Community view (Top and the Reclaim M5-M6 line, 10:00-17:59 PKT, Golden Map) and the old one beside it
    const V = rep.view;
    sum.addRow([]);
    sum.addRow(["Community view (Top + Reclaim M5-M6, 10:00-17:59 PKT, Golden Map)", "Signals", "Wins", "Losses", "Win rate", "Golden Map total", "Losing days", "Losing weeks"]).font = { bold: true };
    for (const [nm, f] of [["Together, one lot", V.both.one], [`Together, tier lots (Top ${V.lots.top}, Reclaim ${V.lots.reclaim})`, V.both.tier], ["Top, one lot", V.top.one], [`Top, tier lot ${V.lots.top}`, V.top.tier], ["Reclaim M5-M6, one lot", V.reclaim.one], [`Reclaim M5-M6, tier lot ${V.lots.reclaim}`, V.reclaim.tier], ["Old view (Top and Core 09:00-17:59), one lot", V.old.one], ["Old view, tier lots", V.old.tier],
      ...V.paper.flatMap((p) => [[`On paper: ${p.label}, one lot`, p.one], [`On paper: ${p.label}, tier lots`, p.tier]])] as [string, Figures][])
      sum.addRow([nm, f.n, f.wins, f.losses, f.winRate == null ? "" : `${f.winRate.toFixed(1)}%`, r0(f.total), `${f.days.losing} of ${f.days.withSignal}`, `${f.weeks.losing} of ${f.weeks.n}`]);
    const nv = wb.addWorksheet("Community view", { views: [{ state: "frozen", ySplit: 1 }] });
    nv.columns = [["Time UTC", 17], ["Time PKT", 17], ["Line", 15], ["Label", 16], ["Play", 9], ["Chart", 7], ["Side", 6], ["Zone ID", 32], ["Entry", 10], ["Golden Map at one lot after cost", 13], ["Golden Map exit", 22], ["Lot", 6], ["Golden Map at the lot", 13], ["Exit time UTC", 17]].map(([header, width]) => ({ header: String(header), width: Number(width) }));
    nv.getRow(1).font = { bold: true };
    for (const s of V.both.signals) nv.addRow([isoT(s.t0), pkt(s.t0), s.line, s.label, s.play, tfLabel(String(s.tf)), s.side.toUpperCase(), s.zone, Number(s.entry) || s.entry, r0(s.mapNet), s.mapHow, s.lot, r0(s.mapLotNet), isoT(s.exitIso)]);
    const cw = wb.addWorksheet("Old community view", { views: [{ state: "frozen", ySplit: 1 }] });
    cw.columns = [["Time UTC", 17], ["Time PKT", 17], ["Label", 16], ["Play", 9], ["Chart", 7], ["Side", 6], ["Zone ID", 32], ["Entry", 10], ["Result at one lot after cost", 13], ["Lot", 6], ["Result at the lot", 13], ["Golden Map at one lot after cost", 13], ["Golden Map exit", 22], ["Golden Map at the lot", 13], ["Exit time UTC", 17], ["Double", 7]].map(([header, width]) => ({ header: String(header), width: Number(width) }));
    cw.getRow(1).font = { bold: true };
    for (const s of rep.community) cw.addRow([isoT(s.t0), pkt(s.t0), s.label, s.play, tfLabel(String(s.tf)), s.side.toUpperCase(), s.zone, Number(s.entry) || s.entry, r0(s.net), s.lot, r0(s.lotNet), r0(s.mapNet), s.mapHow, r0(s.mapLotNet), isoT(s.exitIso), s.double ? "yes" : "no"]);
    for (const l of LISTS) {
      const ws = wb.addWorksheet(`Golden Signals ${l}`.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
      const wide = l === "Wide";
      ws.columns = [["Time UTC", 17], ["Time PKT", 17], ["Section", 10], ["Bot paused (Night, paper result)", 10], ["Play", 9], ["Chart", 7], ["Side", 6], ["Zone ID", 32], ["Entry", 10], ["Result at one lot after cost", 13], ["Golden Map at one lot after cost", 13], ["Golden Map exit", 22], ["Exit time UTC", 17], ["Double", 7], ["Tiers", 16], ["Confirmed", 12],
        ...(wide ? [["Tier at signal", 9], ["Tier lot", 7], ["Result at tier lot", 13], ["Golden Map at tier lot", 13]] : [])].map(([header, width]) => ({ header: String(header), width: Number(width) }));
      ws.getRow(1).font = { bold: true };
      for (const s of [...rep.lists[l].signals, ...rep.lists[l].sec.Night.signals]) ws.addRow([isoT(s.t0), pkt(s.t0), s.section ?? "", s.paused ? "yes" : "", s.play, tfLabel(String(s.tf)), s.side.toUpperCase(), s.zone, Number(s.entry) || s.entry, r0(s.net), r0(s.mapNet), s.mapHow, isoT(s.exitIso), s.double ? "yes" : "no",
        [s.top && "Top", s.core && "Core", s.wide && "Wide"].filter(Boolean).join(" / "), s.confirmed[l.replace("Confirmed ", "") as "Top" | "Core" | "Wide"] ? "yes" : "no",
        ...(wide ? [s.tier, s.tierLot, r0(s.tierNet), r0(s.mapTierNet)] : [])]);
    }
    // 15 Dec: the three tagged tests and all signals and tests together
    const tw = wb.addWorksheet("Tests", { views: [{ state: "frozen", ySplit: 1 }] });
    tw.columns = [{ width: 44 }, ...Array(12).fill({ width: 14 })];
    tw.addRow(["Tagged tests (apart from the signals, not in the Community view): trades the script takes with every current rule on; one signal a block (first trade, higher chart first); result after $17 a lot"]).font = { bold: true };
    tw.addRow(["Test", "Hours", "Lot", "Signals", "Wins", "Losses", "Win rate", "Total (Run)", "Golden Map total", "Deepest drop", "Losing days", "Losing weeks", "Most trades open", "Most lots open"]).font = { bold: true };
    const tl = (nm: string, h: string, lot: string, f: Figures, m: Figures, o?: { trades: number; lots: number }) => tw.addRow([nm, h, lot, f.n, f.wins, f.losses, f.winRate == null ? "" : `${f.winRate.toFixed(1)}%`, r0(f.total), r0(m.total), r0(f.drop.amount), `${f.days.losing} of ${f.days.withSignal}`, `${f.weeks.losing} of ${f.weeks.n}`, o?.trades ?? "", o?.lots ?? ""]);
    for (const t of [...rep.tests, ...rep.paper]) { tl(`${t.paper ? "Paper · " : ""}${t.name}`, t.hours, String(t.lot), t.testLot, t.mapTestLot); tl(`${t.paper ? "Paper · " : ""}${t.name}`, t.hours, "1", t.oneLot, t.mapOneLot); }
    tl("All signals and tests together", "signals: Wide list at the tier lot; Reclaim M5-M6 at the Core lot; tests 0.5", "tier / list lot", rep.together.atLot, rep.together.mapAtLot, rep.together.open).font = { bold: true };
    tl("All signals and tests together", "", "1", rep.together.oneLot, rep.together.mapOneLot);
    for (const t of [...rep.tests, ...rep.paper]) {
      const ws = wb.addWorksheet(`${t.paper ? "Paper" : "Test"} ${t.name}`.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
      ws.columns = [["Time UTC", 17], ["Time PKT", 17], ["Trading day", 11], ["Play", 9], ["Chart", 7], ["Side", 6], ["Zone ID", 32], ["Entry", 10], ["Exit time UTC", 17], ["Result at one lot after cost", 13], [`Result at ${t.lot} lot after cost`, 13], ["Golden Map at one lot after cost", 13], ["Golden Map exit", 22], [`Golden Map at ${t.lot} lot`, 13], ["Tag", 22], ["Tide", 6], ["H1 ADX", 8]].map(([header, width]) => ({ header: String(header), width: Number(width) }));
      ws.getRow(1).font = { bold: true };
      for (const x of t.signals) ws.addRow([isoT(x.t0), pkt(x.t0), tradingDayOfIso(x.t0), x.play, tfLabel(String(x.tf)), x.side.toUpperCase(), x.zone, Number(x.entry) || x.entry, isoT(x.exitIso), r0(x.net), r0(x.lotNet), r0(x.mapNet), x.mapHow, r0(x.mapLotNet), x.tag, x.tide ?? "", x.adx ?? ""]);
    }
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `golden-signals-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
  }

  return <LotsCtx.Provider value={{ lots: plan ? lotsM : "page", acct: plan ? SG_SPEC.acct : 0 }}><main className="dark-theme gs-wide">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">GOLDEN GATE · SIGNALS (KAISER&apos;S NOTE V9)</p><h1>Golden <span>Signals</span></h1>
      <p className="subhead">A record beside the Golden Gate demo script: no extra orders. Only Bounce and Rebound trades the script really took (all rules, the clear-15-minute-trend skip ignored), touched or triggered 00:00–12:59 UTC (05:00–17:59 PKT: the Early and Community sections; the Night section 00:00–02:59 PKT is shown on its own, data only), one lot after the $17 cost. A block = same play and side, 5 minutes or less apart: one signal a block. Wide: Bounce M5+, Rebound M15+. Core: Bounce M10+, Rebound M15+. Top: a Core signal on M20+ or with a double (another block on the same side had a Core trade 1–14 minutes before). Confirmed: a signal with a double while no signal with the same label is open. Result = Run (the play&apos;s own exit); the Golden Map result of the same signals is shown beside it (Bounce M5–M6: Strike after a quiet day, else Guard; Reclaim M10–M15: Strike; Reclaim M5–M6: Strike after a quiet day with H1 ADX 15–25; everything else and moving-day trades: Run).</p></div></section>

    {error && <p className="notice">{error}</p>}

    <section className="history-filters" aria-label="Period and lots">
      <LotsBar value={lotsM} onChange={setLotsM} acct={SG_SPEC.acct} name="Golden Signals" skipped={plan?.skip.size} />
      {plan && <p className="gs-note">Lots {lotsM}: every signal and test at its lot on that line ({acTests ? "with" : "without"} the three tests, as the account card below); the one-lot columns stay one lot. The line&apos;s total = &quot;All signals and tests together&quot; at its lot{acTests ? "" : " (Wide tier lot without the tests)"}.</p>}
      <fieldset className="time-filter"><legend>Period</legend><div className="time-filter-buttons">
        {PERIODS.map(([v, label]) => <button key={v} type="button" className={mode === v ? "active" : ""} aria-pressed={mode === v} onClick={() => setMode(v)}>{label}</button>)}
        {mode === "custom" && <span className="tv-dates"><label>From <input type="date" value={dFrom} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} onChange={(e) => setDTo(e.target.value)} /></label></span>}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Time section (PKT)</legend><div className="time-filter-buttons">
        {(["Total", ...SECTIONS] as const).map((k) => <button key={k} type="button" className={sec === k ? "active" : ""} aria-pressed={sec === k} onClick={() => setSec(k)} title={k === "Total" ? "Early + Community: 05:00-17:59 PKT, the page as before" : SECTION_INFO[k]}>{k === "Total" ? "Total (05:00-17:59)" : k === "Early" ? "Early 05:00-08:59" : k === "Community" ? "Community 09:00-17:59" : "Night 00:00-02:59"}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Wide tier lot (settings)</legend><div className="gs-lots">
        {(["top", "core", "wide"] as const).map((k) => <label key={k}>{k === "top" ? "Top lot" : k === "core" ? "Core lot" : "Wide lot"}<input type="number" min={0} step={0.1} value={lots[k]} onChange={(e) => setLots((o) => ({ ...o, [k]: Math.max(0, Number(e.target.value) || 0) }))} /></label>)}
        <button type="button" className="primary" onClick={exportExcel} disabled={!rep}>Export Excel</button>
      </div></fieldset>
      <fieldset className="time-filter"><legend>Signals M15 filter (23 Dec)</legend><div className="time-filter-buttons">
        <button type="button" className={m15.wide ? "active" : ""} aria-pressed={m15.wide} onClick={() => setM15((o) => ({ ...o, wide: !o.wide }))} title="Wide-tier signals (not Top, not Core): not sent when the last closed M15 candle at the entry minute closed against their side of the M15 EMA 50 (buy below, sell above; a close on it does not hold back)">Wide signals: {m15.wide ? "on" : "off"}</button>
        <label className="gs-tick"><input type="checkbox" checked={m15.rny} onChange={(e) => setM15((o) => ({ ...o, rny: e.target.checked }))} /> Reclaim New York test {m15.rny ? "(on)" : "(paper)"}</label>
        <label className="gs-tick"><input type="checkbox" checked={m15.bm5} onChange={(e) => setM15((o) => ({ ...o, bm5: e.target.checked }))} /> Break M5 test {m15.bm5 ? "(on)" : "(paper)"}</label>
      </div></fieldset>
    </section>

    {/* 18 Dec (C1): the account planner for Golden Signals on its own page (Top / Core / Wide, whole record since 26 Oct) */}
    <PlanBox data={data} loading={loading} only="signals" />
    <AcctLinesCard spec={SG_SPEC} trades={acT} four={data.four} period={PERIODS.find(([m]) => m === mode)?.[1] ?? ""} loading={loading}
      planTxt={`Plan = the Wide list once a signal at its account lot (${acRule ? SG_PAPER.find((x) => x.k === acRule)?.label + ", on paper" : `28 Dec: Top ${SG_RULE.top} when the H1 ADX is ${SG_RULE.adx} or more at the entry, under it not taken; Core ${SG_LOTS.core} only 05:00-08:59 PKT; Wide ${SG_LOTS.wide} only outside it`}; the lists below keep every signal)${acTests ? `, and the tests: Reclaim M5-M6 ${SG_LOTS.rm56}, Reclaim New York and Break M5 ${SG_LOTS.test} (a trade once)` : ", without the tests"}.`}
      extra={<>Tests: <button type="button" className={`gm-link${acTests ? " positive" : ""}`} aria-pressed={acTests} onClick={() => setAcTests(!acTests)}>{acTests ? "with the three tests" : "without the tests"}</button>
        {" · "}Rule: {[{ k: "", label: "the account (28 Dec)" }, ...SG_PAPER].map((x) => <button key={x.k} type="button" className={`gm-link${acRule === x.k ? " positive" : ""}`} aria-pressed={acRule === x.k} onClick={() => setAcRule(x.k)}>{acRule === x.k ? "✓ " : ""}{x.k ? `paper: ${x.label}` : x.label}</button>).reduce<ReactNode[]>((a, b, i) => (i ? [...a, " · ", b] : [b]), [])}
        {paperT.length > 0 && <small className="entry-sub">On paper beside the account: {paperT.map((x) => `${x.label}: Fixed ${usd(x.f.profit)} (${x.f.n}), Ladder ${usd(x.l.profit)} (${x.l.n})`).join(" · ")}</small>}</>} />
    <QuarterCard name="Golden Signals account" k={JSON.stringify([data.readAt, acTests, acRule])} data={data} ready={!loading} forms={Q_FORMS.filter((f) => f.k === "6h_clock")} lots={`the account's plan lots${acTests ? ", the three tests included" : ", without the tests"}`}
      make={() => { const P = qInPeriod(signalsAcctTrades(planSources(data), acTests, rule)); return { P, T: sizeTrades(P, 1, 0, "none").T, line: (p) => acctLine(p, SG_SPEC, "ladder", data.four) }; }}
      note="Here only 6 hours by the clock, on the account's Bounce, Reclaim and Break signals, not on Rebounds; the lists and what is sent do not change." />
    <section className="table-card"><div className="table-title"><div><p className="eyebrow">FIGURES</p><h2>The lists, the confirmed groups and Golden Gate itself</h2><p className="entry-sub">{secLabel}{sec === "Night" ? " · data only, not sent to anyone; from 02:00 PKT the bot is paused: those signals carry their paper result (own exit, one lot)" : ""}</p></div><span>{loading ? "Loading…" : `${rep?.period.tradingDays ?? 0} trading days`}</span></div>
      <div className="table-wrap"><table className="gs-table"><thead><tr><th>List</th><th>Signals</th><th>Wins</th><th>Losses</th><th>Win rate</th><th>Total<span className="entry-sub">Run</span></th><th>Golden Map total<span className="entry-sub">win rate</span></th><th>Deepest drop</th><th>Losing days</th><th>Worst day</th><th>Best day</th><th>Losing weeks</th><th>A week</th><th>A day</th><th>Most / day</th></tr></thead>
        <tbody>{summary.length === 0 ? <tr><td className="empty" colSpan={15}>{loading ? "Loading…" : "No data."}</td></tr> : summary.map(([name, f]) => f && <tr key={name} className={name.startsWith("Golden Gate") || name.startsWith("Golden Harvest") ? "gs-gg" : name.startsWith("Confirmed") ? "gs-conf" : ""}>
          <td><b>{name}</b>{!name.startsWith("Golden Gate") && !name.startsWith("Golden Harvest") && <span className="entry-sub">Bounce {f.byPlay.Bounce} · Rebound {f.byPlay.Rebound}{f.open ? ` · ${f.open} open` : ""}</span>}{paperOf(name)}</td>
          <td><b>{f.n}</b></td><td className="positive">{f.wins}</td><td className="negative">{f.losses}</td><td>{f.winRate == null ? "—" : `${f.winRate.toFixed(1)}%`}</td>
          <td className={cls(f.total)}><b>{usd(f.total)}</b></td>
          {(() => { const m = mapByName.get(name); return <td className={cls(m?.total)}><b>{usd(m?.total)}</b>{m && <span className="entry-sub">{m.winRate == null ? "—" : `${m.winRate.toFixed(1)}%`}{f.total !== m.total ? ` · ${usd(m.total - f.total)} vs Run` : ""}</span>}</td>; })()}
          <td className="negative">{usd(f.drop.amount)}{f.drop.amount < 0 && <span className="entry-sub">{utc(f.drop.from)} → {utc(f.drop.to)}</span>}</td>
          <td>{f.days.losing} of {f.days.withSignal}</td>
          <td className="negative">{f.days.worst ? <>{usd(f.days.worst[1])}<span className="entry-sub">{shortDay(f.days.worst[0])}</span></> : "—"}</td>
          <td className="positive">{f.days.best ? <>{usd(f.days.best[1])}<span className="entry-sub">{shortDay(f.days.best[0])}</span></> : "—"}</td>
          <td>{f.weeks.losing} of {f.weeks.n}</td><td>{f.perWeek.toFixed(1)}</td><td>{f.perDay.toFixed(1)}</td><td>{f.days.mostInOneDay}</td></tr>)}
        </tbody></table></div>
      <p className="news-source">A day is the trading day: from the restart (05:00 PKT Monday, 04:15 PKT Tuesday to Friday) to the daily flat 02:45 PKT, i.e. to 17:00 New York (22:00 UTC in winter, 21:00 UTC in summer), named by the date it ends on; Friday-night trades stay on Friday. A week runs from Sunday 17:00 New York (named by its Monday). Deepest drop = the largest fall of the running total of closed results from an earlier high, in the order the trades were opened. Floating drawdown (open trades) is not on the website yet: the script&apos;s own figure from ticks is the exact one. Golden Map total = the same signals with the Golden Map exit (one lot, or the lot of the line), after the $17 cost.</p>
    </section>

    {rep && <section className="table-card"><div className="table-title"><div><p className="eyebrow">TIME SECTIONS (PKT = UTC + 5)</p><h2>Every list by time section</h2></div></div>
      <div className="table-wrap"><table className="gs-table"><thead><tr><th>List</th>{SECTIONS.map((k) => <th key={k}>{k}<span className="entry-sub">{SECTION_INFO[k]}</span></th>)}<th>Total<span className="entry-sub">Early + Community</span></th></tr></thead>
        <tbody>{LISTS.map((l) => <tr key={l} className={l.startsWith("Confirmed") ? "gs-conf" : ""}><td><b>{l}</b></td>{[...SECTIONS.map((k) => rep.lists[l].sec[k].fig), rep.lists[l].fig].map((f, i) => <td key={i} className={cls(f.total)}><b>{f.n}</b> · {f.winRate == null ? "—" : `${f.winRate.toFixed(0)}%`} · {usd(f.total)}<span className="entry-sub">Golden Map {usd([...SECTIONS.map((k) => rep.lists[l].sec[k].mapFig), rep.lists[l].mapFig][i].total)}</span></td>)}</tr>)}</tbody></table></div>
      <p className="news-source">Signals · win rate · total after the $17 cost, one lot (Run); below it the Golden Map total of the same signals. The section is read from the touch time (Bounce) or the trigger time (Rebound), start included, end excluded. Night signals from 02:00 PKT fall in the bot&apos;s late-hours pause: recorded with their paper result (own exit, one lot, flat at the daily close 16:45 New York) and marked &quot;bot paused&quot;.</p>
    </section>}

    {rep && (() => { // 23 Dec "Signals M15 filter": what it held back, every day, with and without it beside each other
      const M = rep.m15, W = M.tier.withF, O = M.tier.without, dv = (f: Figures, d: string) => f.days.list.find((x) => x.day === d)?.total ?? 0;
      const heldBy = new Map<string, { n: number; v: number }>(); for (const x of M.held) { const d = dayOf(x.min), o = heldBy.get(d) ?? { n: 0, v: 0 }; o.n++; o.v += x.mapTierNet ?? 0; heldBy.set(d, o); }
      const days = [...new Set([...O.days.list.map((x) => x.day), ...heldBy.keys()])].sort().reverse();
      const tl = rep.tests.filter((t) => t.m15);
      return <section className="table-card"><div className="table-title"><div><p className="eyebrow">SIGNALS M15 FILTER (KAISER 23 DEC)</p><h2>Wide signals held back: M15 against</h2>
        <p className="entry-sub">Wide-tier signals (not Top, not Core) · not sent when the last closed M15 candle at the entry minute closed against their side of the M15 EMA 50 (buy below, sell above; on it = sent) · only left out: no other signal is let in, no limit or count changes · Golden Map after cost · Wide list at the tier lot ({lots.top} / {lots.core} / {lots.wide}) · Golden Grid and Golden Harvest unchanged · {M.set.wide ? "on" : "off (paper)"}</p></div>
        <span>{M.held.length} held back · with <b className={cls(W.total)}>{usd(W.total)}</b> · without <b className={cls(O.total)}>{usd(O.total)}</b></span></div>
        <div className="table-wrap"><table className="gs-table"><thead><tr><th>Trading day</th><th>Held back</th><th>They would have made<span className="entry-sub">tier lot {lots.wide}</span></th><th>Wide list with the filter</th><th>Wide list without</th></tr></thead>
          <tbody><tr><td><b>Total</b></td><td><b>{M.held.length}</b></td><td className={cls(O.total - W.total)}><b>{usd(O.total - W.total)}</b></td><td className={cls(W.total)}><b>{usd(W.total)}</b></td><td className={cls(O.total)}><b>{usd(O.total)}</b></td></tr>
            {days.map((d) => { const h = heldBy.get(d); return <tr key={d}><td>{shortDay(d)}</td><td>{h?.n ?? "—"}</td><td className={cls(h?.v)}>{h ? usd(h.v) : "—"}</td><td className={cls(dv(W, d))}>{usd(dv(W, d))}</td><td className={cls(dv(O, d))}>{usd(dv(O, d))}</td></tr>; })}</tbody></table></div>
        <details className="gs-m15"><summary>Every signal held back ({M.held.length})</summary>
          <div className="table-wrap"><table className="gs-table"><thead><tr><th>Time UTC</th><th>PKT</th><th>Play</th><th>Chart</th><th>Side</th><th>Entry</th><th>Reason</th><th>Golden Map (1 lot)</th><th>At the tier lot</th></tr></thead>
            <tbody>{M.held.length === 0 ? <tr><td className="empty" colSpan={9}>None in this period.</td></tr> : [...M.held].reverse().map((x) => <tr key={`${x.key}|${x.t0}`}><td><b>{utc(x.t0)}</b></td><td>{pkt(x.t0).slice(11)}</td><td>{x.play}</td><td><b>{tfLabel(String(x.tf))}</b></td>
              <td><span className={`pill ${x.side === "buy" ? "gain" : "loss"}`}>{x.side.toUpperCase()}</span></td><td>{x.entry}</td><td>M15 against</td><td className={cls(x.mapNet)}>{x.mapNet == null ? "open" : usd(x.mapNet)}<span className="entry-sub">{x.mapHow}</span></td><td className={cls(x.mapTierNet)}>{usd(x.mapTierNet)}</td></tr>)}</tbody></table></div></details>
        <div className="table-wrap"><table className="gs-table"><thead><tr><th>Test (the same rule)</th><th>State</th><th>Held back</th><th>With the filter<span className="entry-sub">test lot, Golden Map</span></th><th>Without</th><th>Change</th></tr></thead>
          <tbody>{tl.map((t) => { const q = t.m15!, ch = q.withF.total - q.without.total; return <tr key={t.name}><td><b>{t.name}</b><span className="entry-sub">{t.lot} lot</span></td><td>{q.on ? "on" : <i>paper</i>}</td><td>{q.held.length}</td>
            <td className={cls(q.withF.total)}>{usd(q.withF.total)}</td><td className={cls(q.without.total)}>{usd(q.without.total)}</td><td className={cls(ch)}>{usd(ch)}</td></tr>; })}</tbody></table></div>
      </section>; })()}

    {/* 23 Dec note 6: the switch cards of Golden Signals (a what-if only: the lists keep their fixed set) */}
    <details className="table-card gs-swc" onToggle={(e) => setSwcOpen(e.currentTarget.open)}><summary><b>Golden Signals switches</b> · what each switch would do to Top, Core and Wide at the tier lot (Top {TIER_LOTS_DEFAULT.top} / Core {TIER_LOTS_DEFAULT.core} / Wide {TIER_LOTS_DEFAULT.wide}) · click to open</summary>
      <SwitchCards p="signals" data={data} loading={loading} on={swcOpen} from={fromMs} to={Number.isFinite(toMs) ? toMs : Infinity} label={PERIODS.find(([v]) => v === mode)?.[1] ?? ""} chg={swc}
        onSw={(k, v) => setSwc((o) => { const n = { ...o }; if (v === isOn(SIG_SW, k)) delete n[k]; else n[k] = v; return n; })} onReset={() => setSwc({})} />
    </details>

    {rep && <CommunityView rep={rep} />}

    {rep && <section className="table-card"><div className="table-title"><div><p className="eyebrow">OLD COMMUNITY VIEW · WITHOUT</p><h2>The old view, beside the new one</h2><p className="entry-sub">Until 23 Dec: Core signals 09:00–17:59 PKT · label at the signal: Top · Confirmed (a live double), Top (M20 or above), Core · no daily cap · its Golden Map totals, days and weeks are in the Community view above</p></div><span>{rep.community.length} signals</span></div>
      <div className="table-wrap"><table className="gs-table"><thead><tr><th>Lot</th><th>Signals</th><th>Wins</th><th>Losses</th><th>Win rate</th><th>Total<span className="entry-sub">Run</span></th><th>Golden Map total</th><th>Deepest drop</th><th>Losing days</th><th>Losing weeks</th><th>A week</th><th>A day</th></tr></thead>
        <tbody>{([["One lot", rep.communityFig.oneLot, rep.communityFig.mapOneLot], [`Tier lot (Top ${lots.top}, Core ${lots.core})`, rep.communityFig.tierLot, rep.communityFig.mapTierLot]] as [string, Figures, Figures][]).map(([nm, f, m]) => <tr key={nm}><td><b>{nm}</b><span className="entry-sub">{(["Top · Confirmed", "Top", "Core"] as const).map((lb) => `${lb} ${rep.community.filter((x) => x.label === lb).length}`).join(" · ")}</span></td>
          <td><b>{f.n}</b></td><td className="positive">{f.wins}</td><td className="negative">{f.losses}</td><td>{f.winRate == null ? "—" : `${f.winRate.toFixed(1)}%`}</td><td className={cls(f.total)}><b>{usd(f.total)}</b></td><td className={cls(m.total)}><b>{usd(m.total)}</b></td>
          <td className="negative">{usd(f.drop.amount)}</td><td>{f.days.losing} of {f.days.withSignal}</td><td>{f.weeks.losing} of {f.weeks.n}</td><td>{f.perWeek.toFixed(1)}</td><td>{f.perDay.toFixed(1)}</td></tr>)}</tbody></table></div>
      <div className="table-wrap"><table className="gs-table"><thead><tr><th>Time PKT</th><th>Label</th><th>Play</th><th>Chart</th><th>Side</th><th>Entry</th><th>Result (1 lot)</th><th>Golden Map (1 lot)</th><th>Lot</th><th>At the lot</th><th>Exit UTC</th></tr></thead>
        <tbody>{rep.community.length === 0 ? <tr><td className="empty" colSpan={11}>No signal in this period.</td></tr> : [...rep.community].reverse().map((s) => <tr key={`${s.key}|${s.t0}`}>
          <td><b>{pkt(s.t0)}</b></td><td><span className={`pill ${s.label === "Core" ? "" : "gain"}`}>{s.label}</span></td><td>{s.play}</td><td><b>{tfLabel(String(s.tf))}</b></td><td><span className={`pill ${s.side === "buy" ? "gain" : "loss"}`}>{s.side.toUpperCase()}</span></td>
          <td>{s.entry}</td><td className={cls(s.net)}><b>{s.net == null ? "open" : usd(s.net)}</b></td><td className={cls(s.mapNet)}>{s.mapNet == null ? "open" : usd(s.mapNet)}<span className="entry-sub">{s.mapHow}</span></td><td>{s.lot}</td><td className={cls(s.lotNet)}>{usd(s.lotNet)}</td><td>{utc(s.exitIso)}</td></tr>)}</tbody></table></div>
    </section>}

    {rep && (() => { const T = [...rep.tests, ...rep.paper].find((t) => t.name === test) ?? rep.tests[0], f = T.testLot;
      const line = (nm: string, sub: string, g: Figures, m: Figures, o?: { trades: number; lots: number; tradesAt: string; lotsAt: string }) => <tr key={nm + sub}><td><b>{nm}</b><span className="entry-sub">{sub}</span></td>
        <td><b>{g.n}</b></td><td className="positive">{g.wins}</td><td className="negative">{g.losses}</td><td>{g.winRate == null ? "—" : `${g.winRate.toFixed(1)}%`}</td><td className={cls(g.total)}><b>{usd(g.total)}</b></td><td className={cls(m.total)}><b>{usd(m.total)}</b></td>
        <td className="negative">{usd(g.drop.amount)}{g.drop.amount < 0 && <span className="entry-sub">{utc(g.drop.from)} → {utc(g.drop.to)}</span>}</td><td>{g.days.losing} of {g.days.withSignal}</td><td>{g.weeks.losing} of {g.weeks.n}</td>
        <td>{o ? <>{o.trades} trades<span className="entry-sub">{utc(o.tradesAt)}</span></> : "—"}</td><td>{o ? <>{o.lots} lots<span className="entry-sub">{utc(o.lotsAt)}</span></> : "—"}</td></tr>;
      return <section className="table-card"><div className="table-title"><div><p className="eyebrow">RECLAIM M5-M6 LIST · TESTS · PAPER LISTS</p><h2>Reclaim M5-M6 (demo only), the tests and the paper lists</h2><p className="entry-sub">Not in the Community view · each list has its own hours (the 18:00 PKT cut and the time sections do not apply) · trades the script takes with every current rule on · Reclaim M5-M6 (22 Dec): 05:00-17:59 PKT, one per side per 15 minutes (M5 first in the same minute), Golden Map exit, the Core tier lot, tagged &quot;with the tide and quiet&quot; at tide 3-4 with H1 ADX under 20 · Reclaim New York and Break M5: one signal a block (the block&apos;s first trade) · paper lists R1, R1-18, RT, BT: data only, the lowest chart first in the same minute · after $17 a lot</p></div><span>{T.name}: lot {T.lot}</span></div>
        <div className="table-wrap"><table className="gs-table"><thead><tr><th>Test</th><th>Signals</th><th>Wins</th><th>Losses</th><th>Win rate</th><th>Total<span className="entry-sub">Run</span></th><th>Golden Map total</th><th>Deepest drop</th><th>Losing days</th><th>Losing weeks</th><th>Most trades open</th><th>Most lots open</th></tr></thead>
          <tbody>{rep.tests.flatMap((t) => { const nm = t.name === "Reclaim M5-M6" ? `List "${t.name}"` : `Test "${t.name}"`; return [line(nm, `${t.hours} · ${t.lot} lot`, t.testLot, t.mapTestLot), line(nm, "1 lot", t.oneLot, t.mapOneLot), ...(t.tagged ? [line(`${nm} · with the tide and quiet`, `${t.tagged.n} tagged · ${t.lot} lot (Golden Map in both columns)`, t.tagged.mapTestLot, t.tagged.mapTestLot)] : [])]; })}
            {rep.paper22.flatMap((q) => rep.tests.map((t) => line(`Paper · ${t.name === "Reclaim M5-M6" ? "List" : "Test"} "${t.name}"`, `${q.label} · ${t.lot} lot · Golden Map in both columns (now ${usd(t.mapTestLot.total)})`, q.tests[t.name], q.tests[t.name])))}
            {line("All signals and tests together", `Bounce and Rebound signals (Wide list) at their tier lot ${lots.top} / ${lots.core} / ${lots.wide} + Reclaim M5-M6 at ${lots.core} + the tests at 0.5`, rep.together.atLot, rep.together.mapAtLot, rep.together.open)}
            {line("All signals and tests together", "1 lot each", rep.together.oneLot, rep.together.mapOneLot)}
            {rep.paper.map((t) => line(`Paper · ${t.name}`, `${t.what} · ${t.hours} · 1 lot`, t.oneLot, t.mapOneLot))}
            {line("Paper · Wide only, Guard exit", `the Wide signals that are not Core, with the Guard exit · 1 lot (Golden Map in its column)`, rep.wideGuard.oneLot, rep.wideGuard.mapOneLot)}
            {line("Paper · Wide only, Guard exit", `at the tier lot (Guard exit in both columns)`, rep.wideGuard.tierLot, rep.wideGuard.tierLot)}</tbody></table></div>
        {(() => { // 22 Dec evening, item 3: items 1 and 2 on paper, day by day (the change against now, Golden Map, after cost)
          const cols: [string, Figures, Figures[]][] = [...(["Top", "Core", "Wide"] as const).map((L): [string, Figures, Figures[]] => [`${L} (${rep.newSwitches[L].lot} lot)`, rep.newSwitches[L].now, rep.paper22.map((q) => q.lists[L])]),
            ...rep.tests.map((t): [string, Figures, Figures[]] => [`${t.name} (${t.lot} lot)`, t.mapTestLot, rep.paper22.map((q) => q.tests[t.name])])];
          const dv = (f: Figures, d: string) => f.days.list.find((x) => x.day === d)?.total ?? 0;
          const days = [...new Set(cols.flatMap(([, b, ps]) => [b, ...ps].flatMap((f) => f.days.list.map((x) => x.day))))].sort().reverse()
            .filter((d) => cols.some(([, b, ps]) => ps.some((f) => Math.abs(dv(f, d) - dv(b, d)) >= 0.005)));
          const cell = (n: number) => Math.abs(n) < 0.005 ? <span className="soft">—</span> : <span className={cls(n)}>{usd(n)}</span>;
          return <div className="table-wrap"><table className="gs-table"><thead><tr><th>Paper, day by day<span className="entry-sub">change vs now · item 1 / item 2 · Golden Map after cost · only days with a change</span></th>{cols.map(([n]) => <th key={n}>{n}</th>)}</tr></thead>
            <tbody>{days.length === 0 ? <tr><td className="empty" colSpan={cols.length + 1}>No change in this period.</td></tr> : days.map((d) => <tr key={d}><td>{shortDay(d)}</td>{cols.map(([n, b, ps]) => <td key={n}>{cell(dv(ps[0], d) - dv(b, d))} / {cell(dv(ps[1], d) - dv(b, d))}</td>)}</tr>)}
              <tr><td><b>Total</b></td>{cols.map(([n, b, ps]) => <td key={n}><b>{cell(ps[0].total - b.total)} / {cell(ps[1].total - b.total)}</b></td>)}</tr></tbody></table></div>; })()}
        <div className="time-filter-buttons gs-tabs">{TESTS.map((x) => <button key={x.name} type="button" className={test === x.name ? "active" : ""} aria-pressed={test === x.name} onClick={() => setTest(x.name)}>{x.paper ? "Paper · " : ""}{x.name}</button>)}</div>
        <div className="table-wrap"><table className="gs-table"><thead><tr><th>By week ({T.lot} lot)</th>{f.weeks.list.map((w) => <th key={w.week}>Week of {shortDay(w.week)}</th>)}</tr></thead>
          <tbody><tr><td><b>{T.name}</b></td>{f.weeks.list.map((w) => <td key={w.week} className={cls(w.total)}><b>{w.n}</b> · {usd(w.total)}</td>)}</tr></tbody></table></div>
        <div className="table-wrap"><table className="gs-table"><thead><tr><th>Trading day</th><th>Signals</th><th>Result ({T.lot} lot)</th></tr></thead>
          <tbody>{f.days.list.length === 0 ? <tr><td className="empty" colSpan={3}>No signal in this period.</td></tr> : [...f.days.list].reverse().map((d) => <tr key={d.day}><td>{shortDay(d.day)}</td><td>{d.n}</td><td className={cls(d.total)}>{usd(d.total)}</td></tr>)}</tbody></table></div>
        <div className="table-wrap"><table className="gs-table"><thead><tr><th>Time UTC</th><th>PKT</th><th>Play</th><th>Chart</th><th>Side</th><th>Zone ID</th><th>Entry</th><th>Exit UTC</th><th>Result (1 lot)</th><th>At {T.lot} lot</th><th>Golden Map (1 lot)</th><th>Tide · H1 ADX</th></tr></thead>
          <tbody>{T.signals.length === 0 ? <tr><td className="empty" colSpan={11}>{loading ? "Loading…" : "No signal in this period."}</td></tr> : [...T.signals].reverse().map((x) => <tr key={`${x.key}|${x.t0}`}>
            <td><b>{utc(x.t0)}</b></td><td>{pkt(x.t0).slice(11)}</td><td>{x.play}</td><td><b>{tfLabel(String(x.tf))}</b></td><td><span className={`pill ${x.side === "buy" ? "gain" : "loss"}`}>{x.side.toUpperCase()}</span></td>
            <td className="gs-zone">{x.zone}</td><td>{x.entry}</td><td>{utc(x.exitIso)}</td><td className={cls(x.net)}><b>{x.net == null ? "open" : usd(x.net)}</b></td><td className={cls(x.lotNet)}>{usd(x.lotNet)}</td><td className={cls(x.mapNet)}>{x.mapNet == null ? "open" : usd(x.mapNet)}<span className="entry-sub">{x.mapHow}</span></td><td>{x.tide ?? "—"} · {x.adx ?? "—"}{x.tag && <span className="entry-sub positive">{x.tag}</span>}</td></tr>)}</tbody></table></div>
      </section>; })()}

    {rep && (() => {
      // 22 Dec item 18: every list by trading day and by week - signals, winners, one lot and the list's lot (Golden Map, after cost)
      type X = { min: number; one: number | null; at: number | null };
      const L: [string, X[]][] = [
        ...(["Top", "Core", "Wide"] as const).map((l): [string, X[]] => { const lot = l === "Top" ? lots.top : l === "Core" ? lots.core : lots.wide; return [`${l} (lot ${lot})`, rep.lists[l].signals.map((x) => ({ min: x.min, one: x.mapNet, at: x.mapNet == null ? null : x.mapNet * lot }))]; }),
        ...rep.tests.map((t): [string, X[]] => [`${t.name} (lot ${t.lot})`, t.signals.map((x) => ({ min: x.min, one: x.mapNet, at: x.mapLotNet }))]),
        ...rep.paper.map((t): [string, X[]] => [`Paper · ${t.name}`, t.signals.map((x) => ({ min: x.min, one: x.mapNet, at: null }))]),
        ["Paper · Wide only, Guard exit", rep.wideGuard.signals.map((x) => ({ min: x.min, one: x.gdNet, at: x.gdLotNet }))]];
      const agg = (xs: X[], key: (m: number) => string) => { const m = new Map<string, { n: number; w: number; one: number; at: number; hasAt: boolean }>();
        for (const x of xs) { const k = key(x.min), o = m.get(k) ?? { n: 0, w: 0, one: 0, at: 0, hasAt: false }; o.n++; if (x.one != null) { o.one += x.one; if (x.one > 0) o.w++; } if (x.at != null) { o.at += x.at; o.hasAt = true; } m.set(k, o); } return m; };
      const byD = L.map(([n, xs]) => [n, agg(xs, dayOf)] as const), byW = L.map(([n, xs]) => [n, agg(xs, weekOf)] as const);
      const ks = (b: typeof byD) => [...new Set(b.flatMap(([, m]) => [...m.keys()]))].sort().reverse();
      const tbl = (title: string, b: typeof byD, lab: (k: string) => string) => <div className="table-wrap"><table className="gs-table"><thead><tr><th>{title}</th>{b.map(([n]) => <th key={n}>{n}</th>)}</tr></thead>
        <tbody>{ks(b).map((k) => <tr key={k}><td>{lab(k)}</td>{b.map(([n, m]) => { const o = m.get(k); return <td key={n} className={cls(o?.one)}>{o ? <><b>{o.n}</b> · {o.w} won · {usd(o.one)}{o.hasAt && <span className="entry-sub">at the lot {usd(o.at)}</span>}</> : "—"}</td>; })}</tr>)}</tbody></table></div>;
      return <section className="table-card"><div className="table-title"><div><p className="eyebrow">BY DAY AND WEEK (KAISER 22 DEC)</p><h2>Every list by trading day and by week</h2><p className="entry-sub">signals · winners · one lot, Golden Map after the $17 cost; below: at the list&apos;s lot (the Wide-only line: the Guard exit)</p></div></div>
        {tbl("Week of", byW, (k) => shortDay(k))}{tbl("Trading day", byD, (k) => shortDay(k))}</section>;
    })()}

    {rep && (() => { const miss = rep.signals.filter((x) => x.double && x.exitGuess).length; return miss > 0 && <p className="notice">Confirmed groups are not exact yet: {miss} signals with a double have no exit time in the stored script data, so for them the daily close (16:45 New York, the latest a trade can close) counts as the exit. They become exact when the scripts re-send their history with the exit times (Golden Bounce v1.42, Golden Rebound v1.42).</p>; })()}
    {rep && <section className="table-card"><div className="table-title"><div><p className="eyebrow">BY WEEK</p><h2>Signals and result, week by week</h2></div></div>
      <div className="table-wrap"><table className="gs-table"><thead><tr><th>List</th>{weeks.map((w) => <th key={w}>Week of {shortDay(w)}</th>)}</tr></thead>
        <tbody>{summary.map(([name, f]) => f && <tr key={name}><td><b>{name}</b>{listNote(name) && <span className="entry-sub">{listNote(name)}</span>}</td>{weeks.map((w) => { const o = f.weeks.list.find((x) => x.week === w), q = mapByName.get(name)?.weeks.list.find((x) => x.week === w); return <td key={w} className={cls(o?.total)}>{o ? <><b>{o.n}</b> · {usd(o.total)}{q && <span className="entry-sub">Golden Map {usd(q.total)}</span>}</> : "—"}</td>; })}</tr>)}</tbody></table></div>
    </section>}

    <section className="table-card"><div className="table-title"><div><p className="eyebrow">SIGNALS</p><h2>{list === "Top" || list === "Core" || list === "Wide" ? `Golden Signals ${list}` : list}</h2><p className="entry-sub">{secLabel}</p></div><span>{rows.length} signals</span></div>
      <div className="time-filter-buttons gs-tabs">{LISTS.map((l) => <button key={l} type="button" className={list === l ? "active" : ""} aria-pressed={list === l} onClick={() => setList(l)}>{l}</button>)}</div>
      <div className="table-wrap"><table className="gs-table"><thead><tr><th>Time UTC</th><th>PKT</th><th>Play</th><th>Chart</th><th>Side</th><th>Zone ID</th><th>Entry</th><th>Result (1 lot)<span className="entry-sub">Run</span></th><th>Golden Map (1 lot)</th><th>Exit UTC</th><th>Double</th><th>Tiers</th><th>Confirmed</th>{list === "Wide" && <><th>Tier</th><th>Tier lot</th><th>At tier lot</th><th>Golden Map at tier lot</th></>}</tr></thead>
        <tbody>{rows.length === 0 ? <tr><td className="empty" colSpan={17}>{loading ? "Loading…" : "No signal in this period."}</td></tr> : [...rows].reverse().map((s) => <tr key={`${s.key}|${s.t0}`}>
          <td><b>{utc(s.t0)}</b></td><td>{pkt(s.t0).slice(11)}<span className="entry-sub">{s.section}{s.paused ? " · bot paused" : ""}</span></td><td>{s.play}</td><td><b>{tfLabel(String(s.tf))}</b></td><td><span className={`pill ${s.side === "buy" ? "gain" : "loss"}`}>{s.side.toUpperCase()}</span></td>
          <td className="gs-zone">{s.zone}</td><td>{s.entry}</td><td className={cls(s.net)}><b>{s.net == null ? "open" : usd(s.net)}</b></td><td className={cls(s.mapNet)}>{s.mapNet == null ? "open" : usd(s.mapNet)}<span className="entry-sub">{s.mapHow}</span></td><td>{utc(s.exitIso)}</td>
          <td>{s.double ? <b className="positive">yes</b> : "no"}</td><td>{[s.top && "Top", s.core && "Core", s.wide && "Wide"].filter(Boolean).join(" · ")}</td>
          <td>{(["Top", "Core", "Wide"] as const).filter((g) => s.confirmed[g]).map((g) => <span key={g} className="pill gain gs-conf-pill">{g}</span>)}</td>
          {list === "Wide" && <><td>{s.tier}</td><td>{s.tierLot}</td><td className={cls(s.tierNet)}>{usd(s.tierNet)}</td><td className={cls(s.mapTierNet)}>{usd(s.mapTierNet)}</td></>}</tr>)}
        </tbody></table></div>
    </section>
  </main></LotsCtx.Provider>;
}
