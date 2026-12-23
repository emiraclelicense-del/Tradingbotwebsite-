"use client";

// 23 Dec Community view (the team's note): what the community gets. Two lines, 10:00-17:59 PKT: the Top signals and the
// Reclaim M5-M6 line, each on its own and together; the old view (Top and Core, 09:00-17:59 PKT) beside it; the paper lines
// (worked out, not applied). Totals, days and weeks on the Golden Map exit, after $17 a lot.

import { Fragment } from "react";
import { tfLabel } from "../golden-demos/engine";
import type { Figures } from "./signals";
import type { ViewSig, signalsReport } from "./report";

type Rep = ReturnType<typeof signalsReport>;
const usd = (v: number | null | undefined) => (v == null ? "—" : `${v < 0 ? "-" : "+"}${Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 0 })}`);
const cls = (v: number | null | undefined) => (v == null ? "" : v > 0 ? "positive" : v < 0 ? "negative" : "");
const utc = (iso: string) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString().slice(0, 16).replace("T", " ") : iso || "—");
const pkt = (iso: string) => new Date(Date.parse(iso) + 5 * 3600000).toISOString().slice(0, 16).replace("T", " ");
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const dayMap = (f: Figures) => new Map(f.days.list.map((x) => [x.day, x]));
const weekMap = (f: Figures) => new Map(f.weeks.list.map((x) => [x.week, x]));
const cell = (x: { n: number; total: number } | undefined) => (x ? <td className={cls(x.total)}>{usd(x.total)}<span className="entry-sub">{x.n}</span></td> : <td className="muted">—</td>);

function FigRow({ nm, sub, f }: { nm: string; sub: string; f: Figures }) {
  return <tr><td><b>{nm}</b><span className="entry-sub">{sub}</span></td><td><b>{f.n}</b></td><td className="positive">{f.wins}</td><td className="negative">{f.losses}</td><td>{f.winRate == null ? "—" : `${f.winRate.toFixed(1)}%`}</td>
    <td className={cls(f.total)}><b>{usd(f.total)}</b></td><td className="negative">{usd(f.drop.amount)}</td><td>{f.days.losing} of {f.days.withSignal}</td><td>{f.weeks.losing} of {f.weeks.n}</td>
    <td className={cls(f.days.worst?.[1])}>{f.days.worst ? <>{usd(f.days.worst[1])}<span className="entry-sub">{shortDay(f.days.worst[0])}</span></> : "—"}</td>
    <td className={cls(f.days.best?.[1])}>{f.days.best ? <>{usd(f.days.best[1])}<span className="entry-sub">{shortDay(f.days.best[0])}</span></> : "—"}</td></tr>;
}
const HEAD = <tr><th>Line</th><th>Signals</th><th>Wins</th><th>Losses</th><th>Win rate</th><th>Golden Map total</th><th>Deepest drop</th><th>Losing days</th><th>Losing weeks</th><th>Worst day</th><th>Best day</th></tr>;

export default function CommunityView({ rep }: { rep: Rep }) {
  const V = rep.view, L = V.lots, oldLots = `Top ${rep.lots.top}, Core ${rep.lots.core}`;
  const conf = V.top.signals.filter((x) => x.double).length;
  // each day / week: Top, Reclaim, together (one lot, tier lots), the old view (one lot, tier lots)
  const cols: [string, Map<string, { n: number; total: number }>][] = [["Top", dayMap(V.top.one)], ["Reclaim M5-M6", dayMap(V.reclaim.one)], ["Together", dayMap(V.both.one)], ["Together", dayMap(V.both.tier)], ["Old view", dayMap(V.old.one)], ["Old view", dayMap(V.old.tier)]];
  const wcols: [string, Map<string, { n: number; total: number }>][] = [["Top", weekMap(V.top.one)], ["Reclaim M5-M6", weekMap(V.reclaim.one)], ["Together", weekMap(V.both.one)], ["Together", weekMap(V.both.tier)], ["Old view", weekMap(V.old.one)], ["Old view", weekMap(V.old.tier)]];
  const days = [...new Set(cols.flatMap(([, m]) => [...m.keys()]))].sort().reverse(), weeks = [...new Set(wcols.flatMap(([, m]) => [...m.keys()]))].sort().reverse();
  const sub = ["1 lot", "1 lot", "1 lot", "tier lots", "1 lot", "tier lots"];
  const pDays = V.paper.map((p) => dayMap(p.one)), pAll = [...new Set([...dayMap(V.both.one).keys(), ...pDays.flatMap((m) => [...m.keys()])])].sort().reverse(), bothD = dayMap(V.both.one);
  return <>
    <section className="table-card"><div className="table-title"><div><p className="eyebrow">COMMUNITY VIEW</p><h2>What the community receives</h2>
      <p className="entry-sub">Two lines, 10:00–17:59 PKT (05:00–12:59 UTC): the Top signals (Top · Confirmed = a Top signal with a double) and the Reclaim M5-M6 line (the first taken Reclaim M5 or M6 of a move: same side, more than 5 minutes after the Reclaim M5 or M6 before it on that side, either chart, any hour; M5 and M6 in the same minute: the M6) · Core and Wide stay on the page as lists, not in the view · Golden Map exit, after $17 a lot · lots: Top {L.top}, Reclaim line {L.reclaim} (the Core lot)</p></div>
      <span>{V.both.signals.length} signals</span></div>
      <div className="table-wrap"><table className="gs-table"><thead>{HEAD}</thead><tbody>
        <FigRow nm="The two lines together" sub="one lot" f={V.both.one} />
        <FigRow nm="The two lines together" sub={`tier lots (Top ${L.top}, Reclaim ${L.reclaim})`} f={V.both.tier} />
        <FigRow nm="Top" sub={`one lot · Top · Confirmed ${conf} · Top ${V.top.signals.length - conf}`} f={V.top.one} />
        <FigRow nm="Top" sub={`tier lot ${L.top}`} f={V.top.tier} />
        <FigRow nm="Reclaim M5-M6" sub="one lot" f={V.reclaim.one} />
        <FigRow nm="Reclaim M5-M6" sub={`tier lot ${L.reclaim}`} f={V.reclaim.tier} />
        <tr className="gd-sw-card"><td colSpan={11}><b>Without: the old view</b> · Top and Core, 09:00–17:59 PKT (as until now), Golden Map</td></tr>
        <FigRow nm="Old view" sub="one lot" f={V.old.one} />
        <FigRow nm="Old view" sub={`tier lots (${oldLots})`} f={V.old.tier} />
      </tbody></table></div>

      <div className="table-wrap"><table className="gs-table"><thead><tr><th>Week (Monday)</th>{wcols.map(([nm], i) => <th key={i}>{nm}<span className="entry-sub">{sub[i]}</span></th>)}</tr></thead>
        <tbody>{weeks.length === 0 ? <tr><td className="empty" colSpan={7}>No signal in this period.</td></tr> : weeks.map((w) => <tr key={w}><td><b>{shortDay(w)}</b></td>{wcols.map(([, m], i) => <Fragment key={i}>{cell(m.get(w))}</Fragment>)}</tr>)}</tbody></table></div>

      <details><summary><b>Each day</b> · the two lines and the old view, Golden Map (signals under each total) · click to open</summary>
        <div className="table-wrap"><table className="gs-table"><thead><tr><th>Day</th>{cols.map(([nm], i) => <th key={i}>{nm}<span className="entry-sub">{sub[i]}</span></th>)}</tr></thead>
          <tbody>{days.map((d) => <tr key={d}><td><b>{shortDay(d)}</b></td>{cols.map(([, m], i) => <Fragment key={i}>{cell(m.get(d))}</Fragment>)}</tr>)}</tbody></table></div>
      </details>

      <details><summary><b>Each signal of the view</b> · {V.both.signals.length} signals, newest first · click to open</summary>
      <div className="table-wrap"><table className="gs-table"><thead><tr><th>Time PKT</th><th>Line</th><th>Play</th><th>Chart</th><th>Side</th><th>Entry</th><th>Golden Map (1 lot)</th><th>Lot</th><th>At the lot</th><th>Exit UTC</th></tr></thead>
        <tbody>{V.both.signals.length === 0 ? <tr><td className="empty" colSpan={10}>No signal in this period.</td></tr> : [...V.both.signals].reverse().map((s: ViewSig) => <tr key={`${s.line}|${s.key}|${s.t0}`}>
          <td><b>{pkt(s.t0)}</b></td><td><span className={`pill ${s.label === "Top · Confirmed" ? "gain" : ""}`}>{s.label}</span></td><td>{s.play}</td><td><b>{tfLabel(String(s.tf))}</b></td><td><span className={`pill ${s.side === "buy" ? "gain" : "loss"}`}>{s.side.toUpperCase()}</span></td>
          <td>{s.entry}</td><td className={cls(s.mapNet)}><b>{s.mapNet == null ? "open" : usd(s.mapNet)}</b><span className="entry-sub">{s.mapHow}</span></td><td>{s.lot}</td><td className={cls(s.mapLotNet)}>{usd(s.mapLotNet)}</td><td>{utc(s.exitIso)}</td></tr>)}</tbody></table></div>
      </details>
    </section>

    <section className="table-card"><div className="table-title"><div><p className="eyebrow">COMMUNITY VIEW · ON PAPER</p><h2>On paper beside it (worked out, not applied)</h2>
      <p className="entry-sub">Each line = the view with that one change · Golden Map, after $17 a lot · &quot;Against the daily label&quot; = the daily-trend part of the tide not on the trade&apos;s side · the change is against the view</p></div></div>
      <div className="table-wrap"><table className="gs-table"><thead><tr><th>On paper</th><th>Signals</th><th>Wins</th><th>One lot</th><th>Change</th><th>Tier lots</th><th>Change</th><th>Losing days</th><th>Losing weeks</th><th>Worst day</th></tr></thead>
        <tbody>{[{ key: "view", label: "The view (as it is)", one: V.both.one, tier: V.both.tier }, ...V.paper].map((p) => { const c1 = p.one.total - V.both.one.total, c2 = p.tier.total - V.both.tier.total, isV = p.key === "view";
          return <tr key={p.key}><td><b>{p.label}</b></td><td>{p.one.n}</td><td className="positive">{p.one.wins}</td><td className={cls(p.one.total)}><b>{usd(p.one.total)}</b></td><td className={isV ? "muted" : cls(c1)}>{isV ? "—" : usd(c1)}</td>
            <td className={cls(p.tier.total)}>{usd(p.tier.total)}</td><td className={isV ? "muted" : cls(c2)}>{isV ? "—" : usd(c2)}</td><td>{p.one.days.losing} of {p.one.days.withSignal}<span className="entry-sub">tier lots {p.tier.days.losing}</span></td>
            <td>{p.one.weeks.losing} of {p.one.weeks.n}</td><td className={cls(p.one.days.worst?.[1])}>{p.one.days.worst ? <>{usd(p.one.days.worst[1])}<span className="entry-sub">{shortDay(p.one.days.worst[0])}</span></> : "—"}</td></tr>; })}</tbody></table></div>
      <details><summary><b>Each day</b> · the view and each paper line at one lot · click to open</summary>
        <div className="table-wrap"><table className="gs-table"><thead><tr><th>Day</th><th>The view</th>{V.paper.map((p) => <th key={p.key}>{p.label}</th>)}</tr></thead>
          <tbody>{pAll.map((d) => <tr key={d}><td><b>{shortDay(d)}</b></td>{cell(bothD.get(d))}{pDays.map((m, i) => <Fragment key={i}>{cell(m.get(d))}</Fragment>)}</tr>)}</tbody></table></div>
      </details>
    </section>
  </>;
}
