"use client";
// 24 Dec (account option note): the account card with three lines - Fixed, Ladder, Weekly - on the Golden Grid, Golden Harvest
// and Golden Signals pages (figures: acct-lines.ts). The side limit of 7% (new Harvest lot plan, item 6) is on; 8%, 6% and no
// limit are there to compare.
import { useMemo, useState, type ReactNode } from "react";
import type { FourData } from "./four";
import type { PTrade } from "./planner";
import { acctLines, ACCT_MODES, LADDER, SIDE_LIMIT, WEEKLY_MAX, type AcctOut, type AcctSpec } from "./acct-lines";
import { roomWord } from "./room";

const usd0 = (v: number) => `${v < 0 ? "−" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const sg0 = (v: number) => `${v > 0 ? "+" : ""}${usd0(v)}`;
const cls = (v: number | null | undefined) => (v == null ? "" : v > 0 ? "positive" : v < 0 ? "negative" : "");
const pc = (v: number, b: number) => (b > 0 ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs((v / b) * 100).toFixed(2)}%` : "");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayTxt = (ymd: string) => (ymd ? `${Number(ymd.slice(8, 10))} ${MON[Number(ymd.slice(5, 7)) - 1]}` : "");
const utcT = (iso: string) => (iso ? `${dayTxt(iso.slice(0, 10))} ${iso.slice(11, 16)} UTC` : "");
const fx = (f: number) => (Math.abs(f - Math.round(f * 100) / 100) < 1e-9 ? f.toFixed(2) : f.toFixed(4));
const LIMITS: [number | null, string][] = [[SIDE_LIMIT, "7%"], [0.08, "8%"], [0.06, "6%"], [null, "no limit"]];
const minIso = (m: number) => new Date(m * 60000).toISOString();

// open0 = shown open at first (24 Dec, user: the dashboard's cards start closed; the product pages open)
export default function AcctLinesCard({ spec, trades, four, period, loading, planTxt, extra, open0 = true }: { spec: AcctSpec; trades: PTrade[]; four: FourData | null | undefined; period: string; loading: boolean; planTxt: string; extra?: ReactNode; open0?: boolean }) {
  const [open, setOpen] = useState(open0);
  const [lim, setLim] = useState<number | null>(SIDE_LIMIT);
  const L = useMemo(() => (open && !loading && trades.length ? acctLines(trades, spec, four, lim) : null), [open, loading, trades, spec, four, lim]);
  const A = spec.acct;
  // a fall in $ and in % of the balance at the high it fell from
  const fall = (x: { usd: number; t: string; hi: number }, inPct = false) => (x.usd >= 0 ? <>none</> : <><b>{usd0(x.usd)}</b><small className="gm-wd"> {pc(x.usd, inPct ? x.hi : A + x.hi)} · {utcT(x.t)}</small></>);
  const rowsOf: [string, (a: AcctOut) => ReactNode][] = [
    ["Profit", (a) => <span className={cls(a.profit)}><b>{sg0(a.profit)}</b><small className="gm-wd"> {pc(a.profit, A)}</small></span>],
    ["End balance", (a) => <b>{usd0(a.end)}</b>],
    ["Trades · lots", (a) => <>{a.n.toLocaleString("en-US")} · {a.lots.toFixed(2)}</>],
    ["Step / multiplier", (a) => a.mode === "fixed" ? <>1 x the account&apos;s lots</> : a.mode === "ladder"
      ? <>now {fx(a.fNow)}<small className="gm-wd"> · days at each step: {a.steps.map(([f, n]) => `${fx(f)} x ${n}`).join(" · ")}</small></>
      : <>now {fx(a.fNow)}<small className="gm-wd"> · by week: {a.weeks.map((w) => fx(w.f)).join(" · ")}{a.capped ? ` · ${a.capped} trades held at ${WEEKLY_MAX} x plan` : ""}</small></>],
    ["Closest to the account stop", (a) => <span className={a.eq.stopNear.usd <= 0 ? "negative" : ""}>{!Number.isFinite(a.eq.stopNear.usd) ? "—" : a.eq.stopNear.usd <= 0 ? <b>REACHED {utcT(a.eq.stopHit)}</b> : <><b>{usd0(a.eq.stopNear.usd)} above</b><small className="gm-wd"> the line {usd0(a.eq.stopNear.line)} · {utcT(a.eq.stopNear.t)}</small></>}</span>],
    ["Stop line now", (a) => <>{usd0(a.stopLine)}<small className="gm-wd"> · {usd0(a.end - a.stopLine)} away</small></>],
    ["Closed fall", (a) => <span className="negative">{fall(a.eq.closed)}</span>],
    ["Equity under the best closed balance", (a) => <span className="negative">{a.eq.priced ? fall({ usd: a.eq.belowInPct.usd, t: a.eq.belowInPct.t, hi: a.eq.belowInPct.hi }, true) : "—"}</span>],
    ["Equity from its high to its low", (a) => <span className="negative">{a.eq.priced ? fall(a.eq.peakIn) : "—"}</span>],
    ["Worst day", (a) => (a.worstDay ? <span className="negative"><b>{usd0(a.worstDay.usd)}</b><small className="gm-wd"> {dayTxt(a.worstDay.day)}</small></span> : <>none</>)],
    ["Losing days · losing weeks", (a) => <>{a.losingDays} of {a.days} · {a.losingWeeks} of {a.weeks.length}</>],
    ...(L?.some((a) => a.room) ? [["Room now · lot factor", (a: AcctOut) => (a.room ? <><b>{a.room.room.toFixed(2)}%</b> · {a.room.f.toFixed(3)}<small className="gm-wd"> {usd0(a.room.usd)} above the stop line{a.room.f < 1 ? ` · ${roomWord(a.room.f)}` : ""}</small></> : <>—</>)] as [string, (a: AcctOut) => ReactNode]] : []),
    [lim == null ? "Side limit" : `Not placed: side limit ${(lim * 100).toFixed(0)}% · no stop`, (a) => lim == null ? <>off</> : <>{a.refused.length} · {a.noStop.length}</>],
    ...(spec.cap3 ? [["Cut to 3% at the stop", (a: AcctOut) => <>{a.cut}</>] as [string, (a: AcctOut) => ReactNode]] : []),
  ];
  const wkAll = L ? [...new Set(L.flatMap((a) => a.weeks.map((w) => w.week)))].sort((a, b) => b.localeCompare(a)) : [];
  const wkOf = L ? L.map((a) => new Map(a.weeks.map((w) => [w.week, w]))) : [];
  const skipped = L ? L.flatMap((a) => [...a.refused.map((x) => ({ mode: a.mode, t: x.t, why: x.why ? `${x.why}${x.why === "Room: limit" ? `, ${usd0(x.atStops)} at the stops over ${usd0(x.line)}` : ""}` : `side ${usd0(x.atStops)} at the stops over ${usd0(x.line)}`, lot: x.lot })), ...a.noStop.map((t) => ({ mode: a.mode, t, why: "no stop", lot: 0 }))]) : [];
  return <section className="table-card gm-acct">
    <div className="table-title"><h2>{spec.name} · {usd0(A)} account · Fixed, Ladder and Weekly</h2>
      <button type="button" className="gm-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "▴ Hide" : "▾ Show"}</button>
      <span className="tv-title-right">{period} · from the start of the period · Golden Map exit · after the $17 cost a lot · equity = closed balance + open trades at the worst price inside each minute</span></div>
    {open && <>
      <p className="gm-plan-note">{planTxt} <b>Fixed</b> = the account&apos;s lots. <b>Ladder</b> = the plan lots x the day&apos;s step: at each trading-day start, closed balance / ({LADDER.div} x {usd0(A)}), rounded down to {LADDER.step}, at least {LADDER.min}, at most {LADDER.max}. <b>Weekly</b> = at each week start (Sunday 17:00 New York) Fixed x closed balance / {usd0(A)}, at most {WEEKLY_MAX} x the plan. Lots rounded down to 0.01, at least 0.01{spec.cap3 ? "; 3% of the balance at most at the stop of a trade" : ""}. Account stop on equity: the higher of {usd0(spec.floor)} and {(spec.stopPct * 100).toFixed(0)}% under the highest closed balance (a check: the figures run on).</p>
      <p className="gm-plan-note">Side limit: before each new trade, lot x (|entry − stop| x 100 + $17) over the open trades of the same side not yet at their first target, plus the new trade, at most{" "}
        {LIMITS.map(([v, l], i) => <span key={l}>{i ? " · " : ""}<button type="button" className={`gm-link${lim === v ? " positive" : ""}`} aria-pressed={lim === v} onClick={() => setLim(v)}>{l}</button></span>)}{" "}
        of the closed balance at the start of the trading day (the stop of the Open now card&apos;s Risk at stops; trades of the same minute in order). Over it, the trade is not placed; a trade with no stop is never placed.{L?.some((a) => a.room) ? <> On the <b>Ladder</b> line the Room rule (4 Jan) stands in place of this limit: see its card on the Golden Harvest page.</> : null}{extra ? <> {extra}</> : null}</p>
      {!L ? <p className="gm-plan-note">{loading ? "Loading…" : "No trades in the period."}</p> : <>
        <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th></th>{ACCT_MODES.map(([m, l]) => <th key={m}>{l}</th>)}</tr></thead>
          <tbody>{rowsOf.map(([k, f]) => <tr key={k}><td><b>{k}</b></td>{L.map((a) => <td key={a.mode}>{f(a)}</td>)}</tr>)}</tbody></table></div>
        <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Week of</th>{ACCT_MODES.map(([m, l]) => <th key={m}>{l}<small className="gm-wd"> profit · % of the week&apos;s start</small></th>)}</tr></thead>
          <tbody>{wkAll.map((k) => <tr key={k}><td><b>{dayTxt(k)}</b></td>{L.map((a, i) => { const w = wkOf[i].get(k); return <td key={a.mode} className={cls(w?.usd)}>{w ? <><b>{sg0(w.usd)}</b><small className="gm-wd"> {pc(w.usd, w.start)} · start {usd0(w.start)}{a.mode === "fixed" ? "" : ` · ${a.mode === "ladder" ? "step" : "x"} ${w.fLo === w.fHi ? fx(w.f) : `${fx(w.fLo)}-${fx(w.fHi)}`}${a.mode === "weekly" && w.f * spec.x > WEEKLY_MAX + 1e-9 ? ` (held at ${WEEKLY_MAX} x plan)` : ""}`}{w.worstDay ? ` · worst ${usd0(w.worst)} ${dayTxt(w.worstDay)}` : ""}</small></> : "—"}</td>; })}</tr>)}</tbody></table></div>
        {skipped.length > 0 && <details className="gm-plan-note"><summary>Trades not placed ({skipped.length})</summary>
          <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th>Line</th><th>Entry</th><th>Side</th><th>Entry price</th><th>Lot</th><th>Why</th><th>It would have made</th></tr></thead>
            <tbody>{skipped.map((x, i) => <tr key={i}><td>{ACCT_MODES.find(([m]) => m === x.mode)![1]}</td><td>{utcT(minIso(x.t.s0))}</td><td>{x.t.dir === 1 ? "BUY" : "SELL"}</td><td>{x.t.e}</td><td>{x.lot ? x.lot.toFixed(2) : "—"}</td><td>{x.why}</td><td className={cls(x.t.v1 * x.lot)}>{x.lot ? sg0(x.t.v1 * x.lot) : "—"}</td></tr>)}</tbody></table></div></details>}
        <p className="gm-plan-note">Past weeks only; the next fall can be deeper. Falls in % of the balance at the high they fell from.</p>
      </>}
    </>}
  </section>;
}
