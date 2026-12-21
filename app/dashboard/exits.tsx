"use client";
// Golden Dashboard, section G "Exits" (Kaiser 18 Dec design): the Golden Map's choices by play and their result, every exit compared,
// the first target and the moves while open. The same numbers in the connector (golden_dashboard section "exits").
import { useMemo } from "react";
import { exitsData, type Agg } from "./data-exits";
import type { FourData } from "../golden-demos/four";
import { PLAY_COL, SHORT, type Filters, type Prod } from "./model";
import { Card, CsvButton, csvDownload, sg0, tone, usd0 } from "./ui";

const pn = (k: number) => (k < 0 ? "All plays" : SHORT[k]);
const PlayCell = ({ k }: { k: number }) => <td>{k >= 0 && <i className="gd-sq" style={{ background: PLAY_COL[k] }} />}{pn(k)}</td>;
const cell = (a: Agg) => (a.n ? <><b className={tone(a.total)}>{sg0(a.total)}</b><small className="gd-sub"> · {a.n} · {sg0(a.total / a.n)}/trade · win {Math.round((a.won / a.n) * 100)}%</small></> : "·");
const mins = (m: number | null) => (m == null ? "—" : m >= 90 ? `${(m / 60).toFixed(1)} h` : `${Math.round(m)} min`);

export default function Exits({ f, p, from, to, label, four }: { f: Filters; p: Prod | undefined; from: number; to: number; label: string; four: FourData | undefined }) {
  const E = useMemo(() => (p ? exitsData(p, f, from, to, four) : null), [p, f, from, to, four]);
  if (!p || !E) return <p className="gd-empty">Working out…</p>;
  if (!E.ts.length) return <p className="gd-empty">No closed trades in {label.toLowerCase()} with these filters.</p>;
  const rowsOrder = [0, 1, 2, 3, 4];   // index into E.plays: the four plays, then all
  const csvChoice = () => csvDownload("golden-map-choices", ["play", ...E.choices.flatMap((c) => [`${c} trades`, `${c} total`])], E.choice.map((r) => [pn(r.k), ...r.cells.flatMap((a) => [a.n, a.total.toFixed(2)])]));
  const csvExit = () => csvDownload("exits-compared", ["exit", ...E.plays.map(pn)], E.byExit.map((x) => [x.name, ...x.plays.map((a) => a.total.toFixed(2))]));
  const csvMove = () => csvDownload("moves-while-open", ["play", "trades", "avg_best_move", "avg_worst_move", "avg_given_back", "kept_of_best_pct"], E.move.map((m) => [pn(m.k), m.n, m.best?.toFixed(2) ?? "", m.worst?.toFixed(2) ?? "", m.giveBack?.toFixed(2) ?? "", m.kept == null ? "" : (m.kept * 100).toFixed(1)]));

  return <div className="gd-sec">
    <Card title="The Golden Map's choices" sub={E.mapOn ? "How often the Golden Map chose each exit, by play, and the result of each choice (total · trades · per trade · win rate)" : "The exit filter is not the Golden Map: the choices below are still the Golden Map's, the results are at the exit chosen"} right={<CsvButton onClick={csvChoice} />}>
      <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Play</th>{E.choices.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{rowsOrder.map((i) => { const r = E.choice[i]; return <tr key={r.k} className={r.k < 0 ? "gd-total" : ""}><PlayCell k={r.k} />{r.cells.map((a, j) => <td key={j}>{cell(a)}</td>)}</tr>; })}</tbody></table></div>
    </Card>

    <Card title="Every exit compared" sub="The same trades closed at each exit (Golden Map, Run, Strike, Split, Guard), by play" right={<CsvButton onClick={csvExit} />}>
      <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Exit</th>{E.plays.map((k) => <th key={k}>{k >= 0 && <i className="gd-sq" style={{ background: PLAY_COL[k] }} />}{pn(k)}</th>)}</tr></thead>
        <tbody>{E.byExit.map((x) => <tr key={x.k} className={x.k === f.exit ? "gd-total" : ""}><td>{x.name}{x.k === f.exit ? <small className="gd-sub"> · chosen</small> : null}</td>{x.plays.map((a, j) => <td key={j} className={a.n ? tone(a.total) : ""}>{a.n ? sg0(a.total) : "·"}</td>)}</tr>)}</tbody></table></div>
    </Card>

    <div className="gd-cols-2">
      <Card title="First target" sub="Of the trades with a first target: how many reached it, and the average time from the entry to the hit">
        <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Play</th><th>With a target</th><th>Hit</th><th>Hit %</th><th>Average time to hit</th></tr></thead>
          <tbody>{rowsOrder.map((i) => { const x = E.t1[i]; return <tr key={x.k} className={x.k < 0 ? "gd-total" : ""}><PlayCell k={x.k} /><td>{x.n}</td><td>{x.hit}</td><td>{x.pct == null ? "—" : `${(x.pct * 100).toFixed(1)}%`}</td><td>{mins(x.avgMin)}</td></tr>; })}</tbody></table></div>
      </Card>
      <Card title="Moves while the trade was open" sub="From the 1-minute candles, entry to exit, at the lot used: the best move in the trade's favour, the worst against it, and the open profit given back before the exit (averages a trade)" right={<CsvButton onClick={csvMove} />}>
        <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Play</th><th>Trades</th><th>Best move</th><th>Worst move</th><th>Given back</th><th>Kept of the best</th></tr></thead>
          <tbody>{rowsOrder.map((i) => { const m = E.move[i]; return <tr key={m.k} className={m.k < 0 ? "gd-total" : ""}><PlayCell k={m.k} /><td>{m.n}</td><td className="gd-pos">{m.best == null ? "—" : sg0(m.best)}</td><td className="gd-neg">{m.worst == null ? "—" : usd0(m.worst)}</td><td>{m.giveBack == null ? "—" : usd0(m.giveBack)}</td><td>{m.kept == null ? "—" : `${(m.kept * 100).toFixed(0)}%`}</td></tr>; })}</tbody></table></div>
      </Card>
    </div>
  </div>;
}
