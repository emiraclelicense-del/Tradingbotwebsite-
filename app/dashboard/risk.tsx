"use client";
// Golden Dashboard, section J "Risk" (18 Dec design): the risk tiles, the live demo account against the page, the change-watch
// flags with the daily trend watch, data health, the drawdowns, the longest losing runs and the 10 worst days and weeks with what lost.
// The same numbers in the connector (golden_dashboard section "risk").
import { useMemo } from "react";
import { causeText, riskData, type RowChange } from "./data-risk";
import { todayData, todayTiles } from "./data";
import { MultiLines } from "./charts";
import { useFollow } from "../demo-accounts/follow-card";
import type { GoldenData, LiveBar } from "../golden-demos/engine";
import type { ZoneTouch } from "./data-cond";
import type { Filters, Prod, Product } from "./model";
import { Card, CsvButton, Tile, csvDownload, dayP, hmP, lots, sg0, tone, usd0, when } from "./ui";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dn = (d: string) => (d ? `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}` : "—");
const span = (a: number, b: number | null) => { if (b == null) return "not back yet"; const h = (b - a) / 3600000; return h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`; };

export default function Risk({ f, prods, from, to, label, utc, data, live, d0, zones, changes }: { f: Filters; prods: Partial<Record<Product, Prod>>; from: number; to: number; label: string; utc: boolean;
  data: Pick<GoldenData, "four" | "d1">; live: LiveBar[]; d0: number; zones: ZoneTouch[] | null; changes: { n: number; last: RowChange[] } | null | undefined }) {
  const p = prods[f.product];
  const K = useMemo(() => (p ? riskData(p, f, from, to, data) : null), [p, f, from, to, data]);
  const now = useMemo(() => { const D = todayData(prods, f, live, d0)[f.product]; return D ? todayTiles(D) : null; }, [prods, f, live, d0]);
  const fo = useFollow(), G = fo.list?.find((x) => x.p === f.product) ?? null;   // 28 Dec: the four demo accounts against the pages
  if (!p || !K) return <p className="gd-empty">Working out…</p>;
  const { st, eq } = K;
  const tr = K.trend.slice(-60);
  const csvDays = () => csvDownload("worst-days", ["day", "result", "trades", "what lost"], K.days.map((x) => [x.d, x.usd.toFixed(2), x.n, causeText(x.why)]));
  const csvWeeks = () => csvDownload("worst-weeks", ["week of", "result", "trades", "losing days", "what lost"], K.weeks.map((x) => [x.w, x.usd.toFixed(2), x.n, x.losingDays, causeText(x.why)]));
  const csvDd = () => csvDownload("drawdowns", ["from", "lowest", "depth", "back to the high", "time"], K.deep.map((e) => [new Date(e.from).toISOString(), new Date(e.lowT).toISOString(), e.low.toFixed(2), e.to ? new Date(e.to).toISOString() : "", span(e.from, e.to)]));
  const csvTrend = () => csvDownload("daily-trend-watch", ["day", "close", "ema20", "ema50", "distance", "turned"], K.trend.map((x) => [x.d, x.close, x.e20.toFixed(2), x.e50.toFixed(2), x.gap.toFixed(2), x.turned ? (x.up ? "up" : "down") : ""]));

  return <div className="gd-sec">
    <div className="gd-tiles gd-tiles-4">
      <Tile label="Deepest fall" value={eq && eq.peak.usd < 0 ? <span className="gd-neg">{usd0(eq.peak.usd)}</span> : eq ? "none" : "—"} note={eq ? (eq.peak.usd < 0 ? `${dayP(Date.parse(eq.peak.t))} ${when(Date.parse(eq.peak.t), utc)}` : "") : "Golden Map exit only"}
        tip={eq ? `Minute by minute with the open trades, from the highest equity (${dayP(Date.parse(eq.peak.from))} ${hmP(Date.parse(eq.peak.from))}); inside the minute ${usd0(eq.peakIn.usd)}` : undefined} />
      <Tile label="Below best balance" value={eq && eq.below.usd < 0 ? <span className="gd-neg">{usd0(eq.below.usd)}</span> : eq ? "none" : "—"} note={eq ? (eq.below.usd < 0 ? `${dayP(Date.parse(eq.below.t))} ${when(Date.parse(eq.below.t), utc)}` : "") : "Golden Map exit only"} tip="The equity (open trades marked) below the highest closed balance" />
      <Tile label="Closed drawdown" value={st.dd < 0 ? <span className="gd-neg">{usd0(st.dd)}</span> : "none"} note={st.dd < 0 ? `${dayP(st.ddFrom)} → ${dayP(st.ddTo)}` : "in the order trades closed"} />
      <Tile label="Worst day" value={st.worstDay ? <span className="gd-neg">{usd0(st.worstDay.usd)}</span> : "none"} note={st.worstDay ? dn(st.worstDay.day) : ""} />
      <Tile label="Most lots open at once" value={eq ? lots(eq.mostLots) : "—"} note={eq && eq.mostLotsT ? `${dayP(Date.parse(eq.mostLotsT))} ${when(Date.parse(eq.mostLotsT), utc)}` : "Golden Map exit only"} />
      <Tile label="Open risk now at the stops" value={now ? <span className={tone(now.stops)}>{sg0(now.stops)}</span> : "—"} note="the trades open now, if every one hit its stop" />
      <Tile label="Losing days" value={<>{st.losingDays} <small>of {st.days}</small></>} note="the goal: none" />
      <Tile label="Losing weeks" value={<>{st.losingWeeks} <small>of {st.weeks}</small></>} note="the goal: none" />
    </div>

    <Card title="Live demo against the page" sub={G ? `${G.name}: the demo account's own trades against the page's Ladder line since ${G.from}, at the same lots. Gap = demo minus page. Trade by trade on the Demo Accounts page` : "The demo account's record"}>
      {fo.error && !G ? <p className="gd-empty">{fo.error}</p> : !G ? <p className="gd-empty">Reading the demo record…</p> : <>
        <div className="gd-tiles gd-tiles-4">
          <Tile label="Demo balance" value={usd0(G.balance)} note={`start ${usd0(G.start)}, closed trades`} />
          <Tile label="Open demo trades" value={G.openN} note={`${lots(G.openLots)} lots`} />
          <Tile label="If every open trade hit its stop" value={G.openN && G.atStops != null ? <span className={tone(G.atStops)}>{sg0(G.atStops)}</span> : "—"} />
          <Tile label="Account stop" value={usd0(G.stopLine)} note={`${usd0(G.balance - G.stopLine)} under the closed balance`} />
        </div>
        {!G.days.length ? <p className="gd-empty">No demo trade yet since the start.</p> : <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Day</th><th>Demo</th><th>Page</th><th>Gap</th><th>Price, cost</th><th>Lot</th><th>Missed</th><th>Extra</th><th>One side</th></tr></thead>
          <tbody>{[...G.days.slice(0, 15), { day: "", ...G.total }].map((r) => <tr key={r.day || "all"}><td>{r.day ? dn(r.day) : <b>All</b>}</td><td className={tone(r.demo)}>{sg0(r.demo)} <small className="gd-sub">· {r.demoN}</small></td><td className={tone(r.page)}>{sg0(r.page)} <small className="gd-sub">· {r.pageN}</small></td><td className={tone(r.gap)}>{sg0(r.gap)}</td>
            <td className={tone(r.gPrice)}>{sg0(r.gPrice)}</td><td className={tone(r.gLot)}>{sg0(r.gLot)}</td><td className={tone(r.gMissed)}>{sg0(r.gMissed)} <small className="gd-sub">· {r.missed}</small></td><td className={tone(r.gExtra)}>{sg0(r.gExtra)} <small className="gd-sub">· {r.extra}</small></td><td className={tone(r.gHalf)}>{sg0(r.gHalf)}</td></tr>)}</tbody></table></div>}
      </>}
    </Card>

    <div className="gd-cols-2">
      <Card title="Change watch" sub="Flags to look at (not rules)">
        <ul className="gd-flags">{K.flags.map((x) => <li key={x.t} className={x.on ? "on" : ""}><b>{x.on ? "⚠ " : "✓ "}{x.t}</b><small className="gd-sub"> · {x.s}</small></li>)}</ul>
      </Card>
      <Card title="Data health" sub="What has come in">
        <ul className="gd-flags">
          <li><b>Last row received</b><small className="gd-sub"> · {K.health.newest ? `${dayP(K.health.newest)} ${when(K.health.newest, utc)}` : "—"} · {K.health.rows.toLocaleString("en-US")} rows</small></li>
          <li><b>Zones logged</b><small className="gd-sub"> · {zones == null ? "reading…" : `${zones.length.toLocaleString("en-US")} zones with their touch times`}</small></li>
          <li className={K.health.stale ? "on" : ""}><b>Rows without an exit</b><small className="gd-sub"> · {K.health.open} taken trade{K.health.open === 1 ? "" : "s"} open now{K.health.stale ? `, ${K.health.stale} of them more than 24 hours` : ""}</small></li>
          <li className={changes && changes.n ? "on" : ""}><b>Past rows kept (frozen)</b><small className="gd-sub"> · {changes === undefined ? "reading…" : changes === null ? "the change log table is not in Supabase yet" : changes.n ? `${changes.n} value${changes.n === 1 ? "" : "s"} a Pine resend would have changed in rows older than 3 trading days; the rows kept their values` : "no resend has tried to change a past row"}</small></li>
        </ul>
        {changes && changes.last.length > 0 && <details className="gd-chg"><summary>The last {changes.last.length} changes kept out</summary><div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>When</th><th>Row</th><th>Value</th><th>Kept</th><th>Resend</th></tr></thead>
          <tbody>{changes.last.map((c, i) => <tr key={i}><td>{dayP(Date.parse(c.at))} {hmP(Date.parse(c.at))}</td><td><small>{c.key}</small></td><td>{c.col}</td><td><small>{c.old_v || "—"}</small></td><td><small>{c.new_v || "—"}</small></td></tr>)}</tbody></table></div></details>}
      </Card>
    </div>

    <Card title="Daily trend watch" sub={K.last ? `EMA 20 and EMA 50 of the daily closes (gold); today EMA 20 is ${K.last.up ? "above" : "below"} EMA 50 by ${Math.abs(K.last.gap).toFixed(2)}${K.lastTurn ? ` · the trend last turned ${K.lastTurn.up ? "up" : "down"} on ${dn(K.lastTurn.d)}${K.lastTurn.warm ? "" : ` (early: the daily candles start ${dn(K.trend[0].d)}, EMA 50 not warmed up then)`}` : ""}` : "No daily candles"} right={<CsvButton onClick={csvTrend} />}>
      {tr.length > 1 && <MultiLines labels={tr.map((x) => dn(x.d))} label="Daily close, EMA 20 and EMA 50" fmt={(v) => v.toFixed(0)} zero={false}
        series={[{ name: "Close", col: "var(--gd-muted)", dash: true, vals: tr.map((x) => x.close) }, { name: "EMA 20", col: "#338ced", vals: tr.map((x) => x.e20) }, { name: "EMA 50", col: "#d28e05", vals: tr.map((x) => x.e50) }]} />}
      <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Day</th><th>Close</th><th>EMA 20</th><th>EMA 50</th><th>Distance</th><th>Turned</th></tr></thead>
        <tbody>{K.trend.slice(-10).reverse().map((x) => <tr key={x.d}><td>{dn(x.d)}</td><td>{x.close.toFixed(2)}</td><td>{x.e20.toFixed(2)}</td><td>{x.e50.toFixed(2)}</td><td className={tone(x.gap)}>{x.gap >= 0 ? "+" : ""}{x.gap.toFixed(2)}</td><td>{x.turned ? <b>{x.up ? "▲ up" : "▼ down"}</b> : ""}</td></tr>)}</tbody></table></div>
    </Card>

    {!K.ts.length ? <p className="gd-empty">No closed trades in {label.toLowerCase()} with these filters.</p> : <>
    <div className="gd-cols-2">
      <Card title="Drawdowns" sub={`The 10 deepest falls of the closed balance (in the order trades closed), and how long to the next high · ${K.eps.length} in all`} right={<CsvButton onClick={csvDd} />}>
        <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>From the high</th><th>Depth</th><th>Lowest</th><th>Back to the high</th><th>Losing trades</th></tr></thead>
          <tbody>{K.deep.map((e) => <tr key={e.from}><td>{dayP(e.from)} {hmP(e.from)}</td><td className="gd-neg">{usd0(e.low)}</td><td>{dayP(e.lowT)} {hmP(e.lowT)}</td><td>{e.to ? `${dayP(e.to)} · ${span(e.from, e.to)}` : <b>not back yet</b>}</td><td>{e.n}</td></tr>)}</tbody></table></div>
      </Card>
      <Card title="Longest losing runs" sub="In the order trades closed, and in trading days">
        <ul className="gd-flags">
          <li><b>{K.runs.trades.n} losing trades in a row</b><small className="gd-sub"> · {K.runs.trades.n ? `${sg0(K.runs.trades.usd)} · ${dayP(K.runs.trades.from)} ${hmP(K.runs.trades.from)} → ${dayP(K.runs.trades.to)} ${hmP(K.runs.trades.to)}` : "none"}</small></li>
          <li><b>{K.runs.days.n} losing day{K.runs.days.n === 1 ? "" : "s"} in a row</b><small className="gd-sub"> · {K.runs.days.n ? `${sg0(K.runs.days.usd)} · ${dn(K.runs.days.from)} → ${dn(K.runs.days.to)}` : "none"}</small></li>
        </ul>
      </Card>
    </div>

    <div className="gd-cols-2">
      <Card title="The 10 worst days" sub="Each with what lost most: the play, the chart, the dot and the hour (PKT)" right={<CsvButton onClick={csvDays} />}>
        {K.days.length ? <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Day</th><th>Result</th><th>Trades</th><th>What lost</th></tr></thead>
          <tbody>{K.days.map((x) => <tr key={x.d}><td>{dn(x.d)}</td><td className="gd-neg">{usd0(x.usd)}</td><td>{x.n}</td><td><small>{causeText(x.why) || "—"}</small></td></tr>)}</tbody></table></div> : <p className="gd-empty">No losing day.</p>}
      </Card>
      <Card title="The 10 worst weeks" sub="Each with what lost most" right={<CsvButton onClick={csvWeeks} />}>
        {K.weeks.length ? <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Week of</th><th>Result</th><th>Trades</th><th>Losing days</th><th>What lost</th></tr></thead>
          <tbody>{K.weeks.map((x) => <tr key={x.w}><td>{dn(x.w)}</td><td className="gd-neg">{usd0(x.usd)}</td><td>{x.n}</td><td>{x.losingDays}</td><td><small>{causeText(x.why) || "—"}</small></td></tr>)}</tbody></table></div> : <p className="gd-empty">No losing week.</p>}
      </Card>
    </div>
    </>}
  </div>;
}
