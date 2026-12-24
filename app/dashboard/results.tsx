"use client";
// Golden Dashboard, section B "Results" (18 Dec design): the chosen product over the chosen period, by the trading day of the
// entry (as the Golden Grid page): the balance, the tiles, four small cards, the plain-words leads, every day and week, the four
// plays, each play by exit / side / daily trend, and more views. The equity figures (open trades marked minute by minute) are for
// the Golden Map exit.
import { Fragment, useMemo } from "react";
import { COST, type GoldenData } from "../golden-demos/engine";
import { resultsData, type ResultsData } from "./data";
import { Bars, Bars2, Calendar, Lines } from "./charts";
import { BUY_COL, EXITS, FEW, PLAY_COL, SELL_COL, SHORT, closedOf, oneName, statOf, type Filters, type Prod } from "./model";
import { LiveVersions, LiveVersionView, NineCard, nineFigs, type VData } from "./versions-view";
import { daysOfTrades, vStat, type VersionK } from "./versions";
import { tradingDayOf } from "../trading-day";
import StatTable from "./stat-table";
import DayMinuteCard from "./day-minute-card";
import { Card, Tile, dayP, hmP, hmU, lots, sg0, tfName, tone, usd0 } from "./ui";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dname = (d: string) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const when = (iso: string, utc: boolean) => { const t = Date.parse(iso); return Number.isFinite(t) ? `${dayP(t)} ${hmP(t)} PKT${utc ? ` (${hmU(t)} UTC)` : ""}` : "—"; };

export default function Results({ f, p, from, to, label, utc, four, onDay, ver = "origin", vd, high = null }: { f: Filters; p: Prod | undefined; from: number; to: number; label: string; utc: boolean; four: GoldenData["four"]; onDay?: (d: string) => void; ver?: VersionK; vd?: VData | null; high?: number[] | null }) {
  const R = useMemo(() => (p ? resultsData(p, f, from, to, four) : null), [p, f, from, to, four]);
  // Golden Grid versions (20 Dec): Golden Origin's days at the lot used and at 1 lot, for "Versions side by side"
  const grid = f.product === "grid" && !!vd;
  const origin = useMemo(() => (grid && p ? { lot: daysOfTrades(closedOf(p, { ...f, oneLot: false }, from, to, false), []), one: daysOfTrades([], closedOf(p, { ...f, oneLot: true }, from, to, false)) } : null), [grid, p, f, from, to]);
  if (!p || !R) return <p className="gd-empty">Working out…</p>;
  const dFrom = from > 0 ? tradingDayOf(from + 3600000) : "0000-00-00", dTo = Number.isFinite(to) ? tradingDayOf(to - 3600000) : "9999-12-31";
  const oFall = R.eq && R.eq.peak.usd < 0 && !f.oneLot ? R.eq.peak.usd : null;
  if (grid && vd && origin && ver !== "origin") return <LiveVersionView vd={vd} ver={ver} origin={origin} originFall={oFall} from={dFrom} to={dTo} label={label} />;
  const { ts, st, eq, days, weeks, weekLow, plays } = R;
  if (!ts.length) return <p className="gd-empty">No closed trades in {label.toLowerCase()} with these filters.</p>;
  const vs = vStat(daysOfTrades(ts, []), false);
  const balPts = R.balance.map((x) => ({ k: x.day, label: dname(x.day), a: x.balance, b: x.low, bad: x.usd < 0, tip: <>day <b className={tone(x.usd)}>{sg0(x.usd)}</b>{x.low != null ? <> · balance before the day {sg0(x.before)}</> : null}</> }));
  const lead = R.leads;

  const won = ts.filter((t) => t.won).length;
  return <div className="gd-sec">
    {/* the total result of the period first, then the balance and the detail tiles below */}
    <NineCard title={<>Total result · {grid ? "Golden Origin · " : ""}{label}</>} total={st.total}
      small={<>{f.cost ? `after $${COST} a lot` : "before cost"} · {f.oneLot ? oneName(f.product) : "lot used"} · {EXITS.find((e) => e[0] === f.exit)![1]} · {st.days} trading days · {lots(st.lots)} lots{f.cost ? ` · cost ${usd0(-st.fees)} · before cost ${sg0(st.total + st.fees)}` : ""}</>}
      figs={nineFigs(vs, eq && eq.peak.usd < 0 ? usd0(eq.peak.usd) : eq ? "none" : "—", eq ? (eq.peak.usd < 0 ? when(eq.peak.t, utc) : undefined) : "Golden Map exit only")} />
    {grid && vd && origin && <LiveVersions vd={vd} origin={origin} originFall={oFall} from={dFrom} to={dTo} label={label} />}
    <Card title="Balance, day by day" sub={<>{label} · the closed balance at the end of every trading day{eq ? ", and the equity at each day's lowest minute (open trades marked)" : ""}; losing days marked red</>}>
      <Lines pts={balPts} names={["balance", eq ? "lowest" : undefined]} label="Balance by trading day" />
    </Card>
    {/* 23 Dec: any trading day minute by minute (the chosen product at its own lots, after cost, Golden Map exit) */}
    <DayMinuteCard f={f} p={p} four={four} utc={utc} high={high} period={{ from, to }} />
    <div className="gd-tiles gd-tiles-6">
      <Tile label="Average a day" value={<span className={tone(st.total / Math.max(1, st.days))}>{sg0(st.total / Math.max(1, st.days))}</span>} note={`${st.days} trading days · ${(st.n / Math.max(1, st.days)).toFixed(0)} trades a day`} />
      <Tile label="Trades" value={st.n.toLocaleString("en-US")} note={`${lots(st.lots)} lots · ${(st.lots / st.n).toFixed(2)} a trade`} />
      <Tile label="Deepest fall" value={eq && eq.peak.usd < 0 ? <span className="gd-neg">{usd0(eq.peak.usd)}</span> : "—"} note={eq ? (eq.peak.usd < 0 ? `${when(eq.peak.t, utc)}` : "none") : "Golden Map exit only"}
        tip={eq ? `From the highest equity to the lowest, open trades marked every minute at the close (inside the minute, at the candle's worst: ${usd0(eq.peakIn.usd)}). From ${when(eq.peak.from, utc)}.` : undefined} />
      <Tile label="Closed drawdown" value={st.dd < 0 ? <span className="gd-neg">{usd0(st.dd)}</span> : "none"} note={st.dd < 0 ? `${dayP(st.ddFrom)} → ${dayP(st.ddTo)}` : "in the order trades closed"} tip="The deepest fall of the closed balance, in the order the trades closed" />
      <Tile label="Below best balance" value={eq && eq.below.usd < 0 ? <span className="gd-neg">{usd0(eq.below.usd)}</span> : "—"} note={eq ? (eq.below.usd < 0 ? when(eq.below.t, utc) : "none") : "Golden Map exit only"}
        tip={eq ? `The equity (open trades marked) below the highest closed balance; inside the minute ${usd0(eq.belowIn.usd)}` : undefined} />
      <Tile label="Worst day" value={st.worstDay ? <span className="gd-neg">{usd0(st.worstDay.usd)}</span> : "none"} note={st.worstDay ? dname(st.worstDay.day) : st.lowDay ? `lowest day ${sg0(st.lowDay.usd)}` : ""} />
    </div>
    <div className="gd-tiles gd-tiles-4 gd-pics">
      <article className="gd-tile"><span className="gd-tile-l">Win rate</span><strong className="gd-tile-v"><span className="gd-ring" style={{ ["--p" as string]: `${st.winRate * 100}%` }} />{(st.winRate * 100).toFixed(1)}%</strong><small className="gd-tile-n">{st.wins.toLocaleString("en-US")} won · {st.losses.toLocaleString("en-US")} lost</small></article>
      <article className="gd-tile"><span className="gd-tile-l">Losing weeks</span><strong className="gd-tile-v">{st.losingWeeks} <small>of {st.weeks}</small></strong><small className="gd-tile-n gd-squares">{weeks.map(([w, v]) => <i key={w} className={v < 0 ? "neg" : "pos"} title={`week of ${dname(w)}: ${sg0(v)}`} />)}</small></article>
      <article className="gd-tile"><span className="gd-tile-l">Losing days</span><strong className="gd-tile-v">{st.losingDays} <small>of {st.days}</small></strong><small className="gd-tile-n gd-dots">{days.map(([d, v]) => <i key={d} className={v < 0 ? "neg" : "pos"} title={`${dname(d)}: ${sg0(v)}`} />)}</small></article>
      <article className="gd-tile"><span className="gd-tile-l">Profit factor</span><strong className="gd-tile-v">{st.pf == null ? "—" : st.pf.toFixed(2)}</strong><small className="gd-tile-n"><span className="gd-pf"><i style={{ width: `${Math.min(100, ((st.pf ?? 0) / Math.max(4, st.pf ?? 0)) * 100)}%` }} /></span>won $ ÷ lost $ · 1 = even</small></article>
    </div>

    <Card title="In plain words" sub="Written from the numbers of this period. These are leads to watch, not rules.">
      <div className="gd-plain">{lead.map((x) => <div key={x.t} className={`gd-plain-c ${x.warn ? "warn" : ""}`}><b>{x.warn ? "⚠ " : ""}{x.t}</b><p>{x.s}</p></div>)}</div>
    </Card>

    <div className="gd-cols-2">
      <Card title="Every trading day" sub="Green = profit, red = loss (by the trading day of the entry)"><Bars items={days.map(([d, v]) => ({ k: d, label: dname(d), v }))} label="Every trading day" onPick={onDay} /></Card>
      <Card title="The days as a calendar" sub="Brighter = a bigger day"><Calendar days={st.byDay} onDay={onDay} /></Card>
    </div>
    <Card title="Every week, with its worst day" sub="The bar = the week (from Sunday 17:00 New York); the tick = its lowest day">
      <Bars items={weeks.map(([w, v]) => { const lo = weekLow(w); return { k: w, label: dname(w), v, mark: lo?.[1] ?? null, markTip: lo ? `lowest day ${dname(lo[0])}` : "" }; })} label="Every week" />
      <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Week of</th><th>Trades</th><th>Total</th><th>Lowest day</th><th>Losing days</th></tr></thead>
        <tbody>{R.weekRows.map(({ w, v, n, lo, losingDays, days: dn }) => <tr key={w}><td>{dname(w)}</td><td>{n}</td><td className={tone(v)}>{sg0(v)}</td><td className={tone(lo?.[1] ?? 0)}>{lo ? `${sg0(lo[1])} · ${dname(lo[0])}` : "—"}</td><td>{losingDays} / {dn}</td></tr>)}
          <tr className="gd-total"><td>TOTAL</td><td>{st.n.toLocaleString("en-US")}</td><td className={tone(st.total)}>{sg0(st.total)}</td><td className={tone(st.lowDay?.usd ?? 0)}>{st.lowDay ? `${sg0(st.lowDay.usd)} · ${dname(st.lowDay.day)}` : "—"}</td><td>{st.losingDays} / {st.days}</td></tr></tbody></table></div>
    </Card>

    <Card title={f.product === "breakout" ? "Golden Breakout" : "The four plays"} sub="The stat block for each play and the total (tap a row for its trades)">
      <StatTable name="plays" utc={utc} grand={st.total} cost={f.cost} rows={[...R.pk.map((k) => ({ k: String(k), label: SHORT[k], col: PLAY_COL[k], ts: plays[k] })), { k: "all", label: "Total", ts, total: true }]} />
      <div className="gd-mult">{R.pk.map((k) => { const x = plays[k], s = statOf(x); let c = 0; const pts = [...x].sort((a, b) => a.x - b.x).map((t, i) => { c += t.v; return { k: String(i), label: `${dayP(t.x)} ${hmP(t.x)}`, a: c }; });
        return <div key={k} className="gd-mult-c"><p><i className="gd-sq" style={{ background: PLAY_COL[k] }} /><b>{SHORT[k]}</b> <b className={tone(s.total)}>{sg0(s.total)}</b></p>
          <p className="gd-sub">{s.n} trades · worst day {s.worstDay ? `${usd0(s.worstDay.usd)} (${dname(s.worstDay.day)})` : "none"}</p><Lines pts={pts} names={["balance"]} height={70} small label={`${SHORT[k]} balance`} /></div>; })}</div>
    </Card>

    <Card title="Each play by exit" sub={`Total of each exit at ${f.oneLot ? oneName(f.product) : "the lot used"}${f.cost ? ", after cost" : ""}; the small line = against the Golden Map`}>
      <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Play</th>{EXITS.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
        <tbody>{R.exitTable.map(({ k, vs }) => { const m = vs[0];
          return <tr key={k} className={k < 0 ? "gd-total" : ""}><td>{k >= 0 ? <><i className="gd-sq" style={{ background: PLAY_COL[k] }} />{SHORT[k]}</> : "Total"}</td>
            {vs.map((v, j) => <td key={j}><b className={tone(v)}>{sg0(v)}</b>{j > 0 ? <small className={`gd-vs ${tone(v - m)}`}>{sg0(v - m)} vs Map</small> : null}</td>)}</tr>; })}</tbody></table></div>
    </Card>
    <div className="gd-cols-2">
      <Card title="Each play by side" sub="Buy and sell (no side is ever switched off)"><SplitTable rows={R.bySide} names={["Buy", "Sell"]} cols={[BUY_COL, SELL_COL]} /></Card>
      <Card title="With and against the daily trend" sub="EMA 20 against EMA 50 of the daily closes at the entry"><SplitTable rows={R.byTrend} names={["With", "Against"]} /></Card>
    </div>

    <Card title="How much a trade usually makes" sub="Every trade by its result in dollars (bins); the long ends are joined into the first and last bin"><Bars items={R.bins.map((b, i) => ({ k: String(i), label: usd0(b.from), v: b.n, col: b.to <= 0 ? "var(--gd-bar-neg)" : "var(--gd-bar-pos)", tip: <>{usd0(b.from)} to {usd0(b.to)}</> }))} fmt={(v) => `${Math.round(v)} trades`} label="Trades by result" /></Card>
    <div className="gd-cols-2">
      <Card title="Buy and sell, week by week"><Bars2 items={R.buySell.map((x) => ({ k: x.w, label: dname(x.w), a: x.buy, b: x.sell }))} names={["Buy", "Sell"]} cols={[BUY_COL, SELL_COL]} label="Buy and sell week by week" /></Card>
      <Card title="Trades a day" sub="With the average line"><Bars items={R.perDay.map((x) => ({ k: x.d, label: dname(x.d), v: x.n, col: "var(--gd-bar-pos)" }))} fmt={(v) => `${Math.round(v)} trades`} avg={st.n / Math.max(1, st.days)} label="Trades a day" /></Card>
    </div>
    <p className="gd-sub">Trades counted on the trading day of their entry, closed trades only{f.cost ? `, after the $${COST} cost a lot` : ", before cost"}. Charts: {tfName("60")} = one hour.</p>
  </div>;
}

function SplitTable({ rows, names, cols }: { rows: ResultsData["bySide"]; names: [string, string]; cols?: [string, string] }) {
  return <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Play</th>{names.map((n, j) => <th key={n} colSpan={2}>{cols ? <i className="gd-dot" style={{ background: cols[j] }} /> : null}{n}</th>)}</tr></thead>
    <tbody>{rows.map(({ k, a, b }) => <tr key={k} className={k < 0 ? "gd-total" : ""}><td>{k >= 0 ? <><i className="gd-sq" style={{ background: PLAY_COL[k] }} />{SHORT[k]}</> : "Total"}</td>
      {[a, b].map((x, j) => <Fragment key={j}><td className={x.n < FEW ? "gd-fewc" : ""}>{x.n} · {(x.winRate * 100).toFixed(0)}%</td><td className={tone(x.total)}>{sg0(x.total)}</td></Fragment>)}</tr>)}</tbody></table></div>;
}
