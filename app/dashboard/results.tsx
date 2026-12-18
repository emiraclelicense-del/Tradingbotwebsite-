"use client";
// Golden Dashboard, section B "Results" (Kaiser 18 Dec design): the chosen product over the chosen period, by the trading day of the
// entry (as the Golden Grid page): the balance, the tiles, four small cards, the plain-words leads, every day and week, the four
// plays, each play by exit / side / daily trend, and more views. The equity figures (open trades marked minute by minute) are for
// the Golden Map exit.
import { useMemo } from "react";
import { COST, type GoldenData } from "../golden-demos/engine";
import { equityOf, ptOf, sizeTrades, type PTrade } from "../golden-demos/planner";
import { tradingWeekOf } from "../trading-day";
import { Bars, Bars2, Calendar, Lines } from "./charts";
import { BUY_COL, DOTS, EXITS, FEW, PARTS, PLAY_COL, SELL_COL, SHORT, closedOf, partOf, statOf, type CT, type Filters, type Prod } from "./model";
import StatTable from "./stat-table";
import { Card, Tile, dayP, hmP, hmU, lots, sg0, tfName, tone, usd0 } from "./ui";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dname = (d: string) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const when = (iso: string, utc: boolean) => { const t = Date.parse(iso); return Number.isFinite(t) ? `${dayP(t)} ${hmP(t)} PKT${utc ? ` (${hmU(t)} UTC)` : ""}` : "—"; };
const sum = (ts: CT[]) => ts.reduce((a, t) => a + t.v, 0);

export default function Results({ f, p, from, to, label, utc, four, onDay }: { f: Filters; p: Prod | undefined; from: number; to: number; label: string; utc: boolean; four: GoldenData["four"]; onDay?: (d: string) => void }) {
  const ts = useMemo(() => (p ? closedOf(p, f, from, to, false) : []), [p, f, from, to]);
  const st = useMemo(() => statOf(ts, null, f.cost), [ts, f.cost]);
  // the equity, minute by minute (closed + open trades marked at the 1-minute candles), Golden Map exit
  const eq = useMemo(() => {
    if (f.exit !== "map" || !ts.length) return null;
    const T: PTrade[] = []; for (const t of ts) { const x = ptOf(t.r, t.lot, t.v / t.lot); if (x) T.push(x); }
    return equityOf(sizeTrades(T, 1, 0, "none").T, four);
  }, [ts, f.exit, four]);
  const byExit = useMemo(() => (p ? EXITS.map(([k]) => closedOf(p, { ...f, exit: k }, from, to, false)) : []), [p, f, from, to]);
  if (!p) return <p className="gd-empty">Working out…</p>;
  if (!ts.length) return <p className="gd-empty">No closed trades in {label.toLowerCase()} with these filters.</p>;

  const days = [...st.byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  let bal = 0; const balPts = days.map(([d, v]) => { const before = bal; bal += v; const low = eq?.dayLow.get(d);
    return { k: d, label: dname(d), a: bal, b: low == null ? null : low, bad: v < 0, tip: <>day <b className={tone(v)}>{sg0(v)}</b>{low != null ? <> · balance before the day {sg0(before)}</> : null}</> }; });
  const weeks = [...st.byWeek.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const weekLow = (w: string) => { let lo: [string, number] | null = null; for (const [d, v] of days) if (tradingWeekOf(d) === w && (!lo || v < lo[1])) lo = [d, v]; return lo; };
  const plays = [0, 1, 2, 3].map((k) => ts.filter((t) => t.play === k));
  const lead = leads(ts);

  return <div className="gd-sec">
    <Card title={`The profit: ${sg0(st.total)}`} sub={<>{label} · the closed balance at the end of every trading day{eq ? ", and the equity at each day's lowest minute (open trades marked)" : ""}; losing days marked red</>}>
      <Lines pts={balPts} names={["balance", eq ? "lowest" : undefined]} label="Balance by trading day" />
    </Card>
    <div className="gd-tiles gd-tiles-6">
      <Tile label="A day" value={<span className={tone(st.total / Math.max(1, st.days))}>{sg0(st.total / Math.max(1, st.days))}</span>} note={`${st.days} trading days · ${(st.n / Math.max(1, st.days)).toFixed(0)} trades a day`} />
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
      <Card title="Every trading day" sub="Blue = profit, red = loss (by the trading day of the entry)"><Bars items={days.map(([d, v]) => ({ k: d, label: dname(d), v }))} label="Every trading day" /></Card>
      <Card title="The days as a calendar" sub="Brighter = a bigger day"><Calendar days={st.byDay} onDay={onDay} /></Card>
    </div>
    <Card title="Every week, with its worst day" sub="The bar = the week (from Sunday 17:00 New York); the tick = its lowest day">
      <Bars items={weeks.map(([w, v]) => { const lo = weekLow(w); return { k: w, label: dname(w), v, mark: lo?.[1] ?? null, markTip: lo ? `lowest day ${dname(lo[0])}` : "" }; })} label="Every week" />
      <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Week of</th><th>Trades</th><th>Total</th><th>Lowest day</th><th>Losing days</th></tr></thead>
        <tbody>{[...weeks].reverse().map(([w, v]) => { const ws = ts.filter((t) => tradingWeekOf(t.day) === w), s = statOf(ws), lo = weekLow(w);
          return <tr key={w}><td>{dname(w)}</td><td>{s.n}</td><td className={tone(v)}>{sg0(v)}</td><td className={tone(lo?.[1] ?? 0)}>{lo ? `${sg0(lo[1])} · ${dname(lo[0])}` : "—"}</td><td>{s.losingDays} / {s.days}</td></tr>; })}
          <tr className="gd-total"><td>TOTAL</td><td>{st.n.toLocaleString("en-US")}</td><td className={tone(st.total)}>{sg0(st.total)}</td><td className={tone(st.lowDay?.usd ?? 0)}>{st.lowDay ? `${sg0(st.lowDay.usd)} · ${dname(st.lowDay.day)}` : "—"}</td><td>{st.losingDays} / {st.days}</td></tr></tbody></table></div>
    </Card>

    <Card title="The four plays" sub="The stat block for each play and the total (tap a row for its trades)">
      <StatTable name="plays" utc={utc} grand={st.total} cost={f.cost} rows={[...plays.map((x, k) => ({ k: String(k), label: SHORT[k], col: PLAY_COL[k], ts: x })), { k: "all", label: "Total", ts, total: true }]} />
      <div className="gd-mult">{plays.map((x, k) => { const s = statOf(x); let c = 0; const pts = [...x].sort((a, b) => a.x - b.x).map((t, i) => { c += t.v; return { k: String(i), label: `${dayP(t.x)} ${hmP(t.x)}`, a: c }; });
        return <div key={k} className="gd-mult-c"><p><i className="gd-sq" style={{ background: PLAY_COL[k] }} /><b>{SHORT[k]}</b> <b className={tone(s.total)}>{sg0(s.total)}</b></p>
          <p className="gd-sub">{s.n} trades · worst day {s.worstDay ? `${usd0(s.worstDay.usd)} (${dname(s.worstDay.day)})` : "none"}</p><Lines pts={pts} names={["balance"]} height={70} small label={`${SHORT[k]} balance`} /></div>; })}</div>
    </Card>

    <Card title="Each play by exit" sub={`Total of each exit at ${f.oneLot ? "1 lot" : "the lot used"}${f.cost ? ", after cost" : ""}; the small line = against the Golden Map`}>
      <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Play</th>{EXITS.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
        <tbody>{[0, 1, 2, 3, -1].map((k) => { const vs = byExit.map((xs) => sum(k < 0 ? xs : xs.filter((t) => t.play === k))), m = vs[0];
          return <tr key={k} className={k < 0 ? "gd-total" : ""}><td>{k >= 0 ? <><i className="gd-sq" style={{ background: PLAY_COL[k] }} />{SHORT[k]}</> : "Total"}</td>
            {vs.map((v, j) => <td key={j}><b className={tone(v)}>{sg0(v)}</b>{j > 0 ? <small className={`gd-vs ${tone(v - m)}`}>{sg0(v - m)} vs Map</small> : null}</td>)}</tr>; })}</tbody></table></div>
    </Card>
    <div className="gd-cols-2">
      <Card title="Each play by side" sub="Buy and sell (no side is ever switched off)"><SplitTable ts={ts} a={(t) => t.dir === 1} names={["Buy", "Sell"]} cols={[BUY_COL, SELL_COL]} /></Card>
      <Card title="With and against the daily trend" sub="EMA 20 against EMA 50 of the daily closes at the entry"><SplitTable ts={ts.filter((t) => t.r.trend)} a={(t) => t.r.trend === "with"} names={["With", "Against"]} /></Card>
    </div>

    <Card title="How much a trade usually makes" sub="Every trade by its result in dollars (bins); the long ends are joined into the first and last bin"><Hist ts={ts} /></Card>
    <div className="gd-cols-2">
      <Card title="Buy and sell, week by week"><Bars2 items={weeks.map(([w]) => { const ws = ts.filter((t) => tradingWeekOf(t.day) === w); return { k: w, label: dname(w), a: sum(ws.filter((t) => t.dir === 1)), b: sum(ws.filter((t) => t.dir === -1)) }; })} names={["Buy", "Sell"]} cols={[BUY_COL, SELL_COL]} label="Buy and sell week by week" /></Card>
      <Card title="Trades a day" sub="With the average line"><Bars items={days.map(([d]) => ({ k: d, label: dname(d), v: ts.filter((t) => t.day === d).length, col: "var(--gd-bar-pos)" }))} fmt={(v) => `${Math.round(v)} trades`} avg={st.n / Math.max(1, st.days)} label="Trades a day" /></Card>
    </div>
    <p className="gd-sub">Trades counted on the trading day of their entry, closed trades only{f.cost ? `, after the $${COST} cost a lot` : ", before cost"}. Charts: {tfName("60")} = one hour.</p>
  </div>;
}

function SplitTable({ ts, a, names, cols }: { ts: CT[]; a: (t: CT) => boolean; names: [string, string]; cols?: [string, string] }) {
  const row = (xs: CT[]) => { const s = statOf(xs); return [s.n, s.total, s.winRate, s.perTrade] as const; };
  return <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Play</th>{names.map((n, j) => <th key={n} colSpan={2}>{cols ? <i className="gd-dot" style={{ background: cols[j] }} /> : null}{n}</th>)}</tr></thead>
    <tbody>{[0, 1, 2, 3, -1].map((k) => { const xs = k < 0 ? ts : ts.filter((t) => t.play === k), A = row(xs.filter(a)), B = row(xs.filter((t) => !a(t)));
      return <tr key={k} className={k < 0 ? "gd-total" : ""}><td>{k >= 0 ? <><i className="gd-sq" style={{ background: PLAY_COL[k] }} />{SHORT[k]}</> : "Total"}</td>
        {[A, B].map((x, j) => <Fragment2 key={j} x={x} />)}</tr>; })}</tbody></table></div>;
}
const Fragment2 = ({ x }: { x: readonly [number, number, number, number] }) => <><td className={x[0] < FEW ? "gd-fewc" : ""}>{x[0]} · {(x[2] * 100).toFixed(0)}%</td><td className={tone(x[1])}>{sg0(x[1])}</td></>;

function Hist({ ts }: { ts: CT[] }) {
  const vs = ts.map((t) => t.v).sort((a, b) => a - b), q = (p: number) => vs[Math.min(vs.length - 1, Math.max(0, Math.floor(p * (vs.length - 1))))];
  const lo = q(0.02), hi = q(0.98), raw = (hi - lo) / 24 || 1, p10 = Math.pow(10, Math.floor(Math.log10(raw))), w = [1, 2, 2.5, 5, 10].map((x) => x * p10).find((x) => x >= raw) ?? raw;
  const b0 = Math.floor(lo / w) * w, n = Math.max(1, Math.ceil((hi - b0) / w)), cnt = new Array(n).fill(0);
  for (const v of vs) cnt[Math.max(0, Math.min(n - 1, Math.floor((v - b0) / w)))]++;
  return <Bars items={cnt.map((c, i) => { const a = b0 + i * w; return { k: String(i), label: usd0(a), v: c, col: a + w <= 0 ? "var(--gd-bar-neg)" : "var(--gd-bar-pos)", tip: <>{usd0(a)} to {usd0(a + w)}</> }; })} fmt={(v) => `${Math.round(v)} trades`} label="Trades by result" />;
}

// "In plain words": four short cards from the numbers (groups of at least 30 trades)
function leads(ts: CT[]) {
  const grp = (key: (t: CT) => string) => { const m = new Map<string, CT[]>(); for (const t of ts) { const k = key(t); m.set(k, [...(m.get(k) ?? []), t]); } return [...m.entries()].filter(([, x]) => x.length >= FEW).map(([k, x]) => ({ k, n: x.length, total: sum(x), per: sum(x) / x.length })); };
  const pairs = grp((t) => `${SHORT[t.play]} ${tfName(t.tf)}`).sort((a, b) => b.total - a.total);
  const dots = grp((t) => t.r.h1s?.dot || "").filter((x) => DOTS.includes(x.k)).sort((a, b) => b.per - a.per);
  const parts = grp((t) => partOf(t.t0)).sort((a, b) => b.per - a.per);
  const hours = grp((t) => hmP(t.t0).slice(0, 2)).sort((a, b) => b.total - a.total);
  const weak = [...pairs].sort((a, b) => a.per - b.per)[0];
  const out: { t: string; s: string; warn?: boolean }[] = [];
  out.push({ t: "What works best", s: pairs[0] ? `${pairs[0].k} made ${sg0(pairs[0].total)} on ${pairs[0].n} trades (${sg0(pairs[0].per)} a trade)${pairs[1] ? `, then ${pairs[1].k} ${sg0(pairs[1].total)}` : ""}.` : "Not enough trades yet." });
  out.push({ t: "The best condition", s: dots[0] ? `In the dot ${dots[0].k}: ${sg0(dots[0].per)} a trade on ${dots[0].n} trades${dots.length > 1 ? `; the weakest dot is ${dots[dots.length - 1].k} at ${sg0(dots[dots.length - 1].per)} a trade` : ""}.` : "Not enough trades in one dot yet." });
  const pn = (k: string) => PARTS.find((x) => x[0] === k)?.[1] ?? k;
  out.push({ t: "The best hours", s: parts[0] ? `${pn(parts[0].k)} (PKT) earns the most a trade, ${sg0(parts[0].per)}${hours[0] ? `; the best single hour is ${hours[0].k}:00 PKT with ${sg0(hours[0].total)}` : ""}.` : "Not enough trades yet." });
  out.push({ t: "What needs a look", warn: true, s: weak ? `${weak.k}: ${sg0(weak.per)} a trade on ${weak.n} trades (${sg0(weak.total)}), the weakest pair with ${FEW} trades or more.` : "Nothing stands out yet." });
  return out;
}
