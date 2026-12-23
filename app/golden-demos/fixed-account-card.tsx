"use client";
// 23 Dec (base lot note, item 5): the $100,000 account line, fixed lots (base lot 0.1), no compounding, on the Golden Grid page:
// the whole period and each trading week, in dollars and in % of $100,000 (figures: fixed-account.ts). 24 Dec: under it the
// Fixed / Ladder / Weekly card (acct-lines-card.tsx) in place of the old compounding view.
import { useMemo, useState } from "react";
import type { FourData } from "./four";
import type { Row } from "./engine";
import type { gridEquity } from "./planner";
import { fixedAccount, pctOf, type FixLine } from "./fixed-account";
import { riskLine, type RiskMax } from "./risk-line";

const usd0 = (v: number) => `${v < 0 ? "−" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v > 0 ? "+" : ""}${usd0(v)}`;
const cls = (v: number | null) => (v == null ? "" : v > 0 ? "positive" : v < 0 ? "negative" : "");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayTxt = (ymd: string) => (ymd ? `${Number(ymd.slice(8, 10))} ${MON[Number(ymd.slice(5, 7)) - 1]}` : "");
const pc = (v: number | null) => { const p = pctOf(v); return p == null ? "" : `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p).toFixed(2)}%`; };
// a dollar figure with its % of $100,000 under it
const Fig = ({ v, none = "none", sign = false }: { v: number | null; none?: string; sign?: boolean }) =>
  v == null ? <>—</> : v === 0 && !sign ? <>{none}</> : <><b>{sign ? sg0(v) : usd0(v)}</b><small className="gm-wd"> {pc(v)}</small></>;

type DD = (rows: Row[]) => { n: number; profit: number; dd: { usd: number; peak: string; bottom: string }; worstDay: { day: string; usd: number } | null; losingDays: number; days: number };

export default function FixedAccountCard({ rows, lotOf, four, ddStat, whole, period, loading }: { rows: Row[]; lotOf: (r: Row) => number; four: FourData | null | undefined; ddStat: DD; whole: ReturnType<typeof gridEquity> | null; period: string; loading: boolean }) {
  const [open, setOpen] = useState(true);
  const a = useMemo(() => (open && !loading && rows.length ? fixedAccount(rows, lotOf, four, ddStat, whole ?? undefined) : null), [open, loading, rows, lotOf, four, ddStat, whole]);
  const rk = useMemo(() => (open && !loading && rows.length ? riskLine(rows, lotOf) : null), [open, loading, rows, lotOf]);
  const rkW = useMemo(() => new Map((rk?.weeks ?? []).map((w) => [w.week, w])), [rk]);
  const W = a?.whole;
  const utcT = (iso: string) => (iso ? `${dayTxt(iso.slice(0, 10))} ${iso.slice(11, 16)} UTC` : "");
  const Rk = ({ x }: { x: RiskMax | undefined }) => (!x || !x.t ? <>none</> : <><Fig v={x.usd} /><small className="gm-wd"> {utcT(x.t)} · {x.n} open</small></>);
  const row = (k: string, x: FixLine, tot: boolean) => <tr key={k} className={tot ? "gm-total" : ""}>
    <td>{tot ? <b>{k}</b> : `Week of ${dayTxt(k)}`}</td><td>{x.trades.toLocaleString("en-US")}</td>
    <td className={cls(x.profit)}><Fig v={x.profit} sign /></td><td className={cls(x.closedFall)}><Fig v={x.closedFall} /></td>
    <td className={cls(x.under)}><Fig v={x.under} /></td><td className={cls(x.highLow)}><Fig v={x.highLow} /></td>
    <td className={x.worstDay ? cls(x.worstDay.usd) : ""}>{x.worstDay ? <><Fig v={x.worstDay.usd} /><small className="gm-wd"> {dayTxt(x.worstDay.day)}</small></> : "none"}</td>
    <td>{x.losingDays} of {x.days}</td><td className="negative"><Rk x={tot ? rk?.whole : rkW.get(k)} /></td></tr>;
  return <section className="table-card gm-acct">
    <div className="table-title"><h2>Golden Grid · $100,000 account · fixed lots</h2>
      <button type="button" className="gm-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "▴ Hide" : "▾ Show"}</button>
      <span className="tv-title-right">base lot 0.1 · no compounding · {period} · Golden Map exit · after the $17 cost a lot · % of $100,000 · equity = closed balance + open trades at the worst price inside each minute</span></div>
    {open && (!a || !W ? <p className="gm-plan-note">{loading ? "Loading…" : "No trades in the period."}</p> : <>
      <div className="gm-plan-boxes gm-acct-body">
        <article><h3>Whole period</h3><dl>
          <div><dt>Profit</dt><dd className={cls(W.profit)}><Fig v={W.profit} sign /></dd></div>
          <div><dt>Deepest closed fall</dt><dd className={cls(W.closedFall)}><Fig v={W.closedFall} /></dd></div>
          <div><dt>Deepest equity under the best closed balance</dt><dd className={cls(W.under)}><Fig v={W.under} /></dd></div>
          <div><dt>Equity from its high to its low</dt><dd className={cls(W.highLow)}><Fig v={W.highLow} /></dd></div>
        </dl></article>
        <article><h3>Days and weeks</h3><dl>
          <div><dt>Worst day</dt><dd className={W.worstDay ? cls(W.worstDay.usd) : ""}>{W.worstDay ? <><Fig v={W.worstDay.usd} /> · {dayTxt(W.worstDay.day)}</> : "none"}</dd></div>
          <div><dt>Losing days</dt><dd>{W.losingDays} of {W.days}</dd></div>
          <div><dt>Losing weeks</dt><dd>{W.losingWeeks} of {W.weeks}</dd></div>
          <div><dt>Trades</dt><dd>{W.trades.toLocaleString("en-US")}</dd></div>
        </dl></article>
        <article><h3>Risk at any time</h3><dl>
          <div><dt>Highest, if every open trade hit its stop</dt><dd className="negative">{rk?.whole.t ? <Fig v={rk.whole.usd} /> : "none"}</dd></div>
          <div><dt>Its minute</dt><dd>{rk?.whole.t ? utcT(rk.whole.t) : "—"}</dd></div>
          <div><dt>Open trades then · lots open</dt><dd>{rk?.whole.t ? `${rk.whole.n} · ${String(rk.whole.lots)}` : "—"}</dd></div>
          <div><dt>Trades counted</dt><dd>{rk ? `${rk.trades.toLocaleString("en-US")}${rk.noStop ? ` (${rk.noStop} without a stop not counted)` : ""}` : "—"}</dd></div>
        </dl></article>
      </div>
      <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Period</th><th>Trades</th><th>Profit</th><th>Closed fall</th><th>Under the best closed balance</th><th>Equity high to low</th><th>Worst day</th><th>Losing days</th><th>Highest risk at stops</th></tr></thead>
        <tbody>{row("Whole period", W, true)}{a.weeks.map((w) => row(w.week, w, false))}</tbody></table></div>
      <p className="gm-plan-note">Each week from 0 at its start, on its own trades. Past weeks only; the next fall can be deeper. Risk at stops = minute by minute, the money lost if every open trade hit its stop at that minute (the emergency stop where a trade has one, as the Risk at stops figure of the Open now card); a part out at the first target stays banked; the trades still open count to now.</p>
      {rk && rk.days.length > 0 && <details className="gm-plan-note"><summary>Highest risk at stops of each day ({rk.days.length} days)</summary>
        <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Day</th><th>Highest risk at stops</th><th>Minute</th><th>Open trades</th><th>Lots</th></tr></thead>
          <tbody>{rk.days.map((d) => <tr key={d.day}><td>{dayTxt(d.day)}</td><td className={cls(d.usd)}><Fig v={d.usd} /></td><td>{d.t ? utcT(d.t) : "—"}</td><td>{d.n}</td><td>{d.lots}</td></tr>)}</tbody></table></div></details>}
    </>)}
  </section>;
}
