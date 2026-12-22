"use client";
// Golden Dashboard, section C "Timeframes" (Kaiser 18 Dec design): the play x chart heat map (total in $ thousands, or per trade,
// win rate, profit factor), the plain rankings of the play + chart pairs, and the stat block of every chart for each play.
// Trades by the trading day of their entry, as Results; the same numbers in the connector (golden_dashboard section "timeframes").
import { useMemo, useState } from "react";
import { timeframesData, type TfCell } from "./data";
import { FEW, PLAY_COL, SHORT, type Filters, type Prod } from "./model";
import StatTable, { TradeList } from "./stat-table";
import { Card, CsvButton, csvDownload, sg0, tfName, tone } from "./ui";

type Metric = "total" | "lot" | "day" | "per" | "win" | "pf";
const METRICS: [Metric, string][] = [["total", "Total ($ thousands)"], ["lot", "Profit a lot"], ["day", "Profit a day"], ["per", "Per trade"], ["win", "Win rate"], ["pf", "Profit factor"]];
const valOf = (c: TfCell, m: Metric) => (m === "total" ? c.total : m === "lot" ? c.perLot : m === "day" ? c.perDay : m === "per" ? c.perTrade : m === "win" ? c.winRate : c.pf ?? Infinity);
const k$ = (v: number) => { const a = Math.abs(v) / 1000; return `${v < 0 ? "-" : "+"}${a >= 10 ? Math.round(a).toLocaleString("en-US") : a.toFixed(1)}`; };
const txt = (c: TfCell, m: Metric) => (!c.n ? "·" : m === "total" ? k$(c.total) : m === "lot" ? sg0(c.perLot) : m === "day" ? k$(c.perDay) : m === "per" ? sg0(c.perTrade) : m === "win" ? `${Math.round(c.winRate * 100)}%` : c.pf == null ? "∞" : c.pf.toFixed(2));
const pairName = (c: TfCell) => `${SHORT[c.play]} ${tfName(c.tf)}`;

export default function Timeframes({ f, p, from, to, label, utc }: { f: Filters; p: Prod | undefined; from: number; to: number; label: string; utc: boolean }) {
  const T = useMemo(() => (p ? timeframesData(p, f, from, to) : null), [p, f, from, to]);
  const [m, setM] = useState<Metric>("total");
  const [pick, setPick] = useState<string | null>(null);
  const [play, setPlay] = useState(-1);
  if (!p || !T) return <p className="gd-empty">Working out…</p>;
  if (!T.ts.length) return <p className="gd-empty">No closed trades in {label.toLowerCase()} with these filters.</p>;
  const tfs = T.tfs.filter((tf) => T.grid[0][T.tfs.indexOf(tf)].n > 0);
  const ix = (tf: string) => T.tfs.indexOf(tf);
  // the colour: a loss (total below $0) red; otherwise green, brighter = more (against the best pair of the four plays)
  const body = T.grid.slice(1).flatMap((row) => tfs.map((tf) => row[ix(tf)])).filter((c) => c.n > 0);
  const pos = body.filter((c) => c.total >= 0).map((c) => valOf(c, m)).filter(Number.isFinite), lo = Math.min(...pos, 0), hi = Math.max(...pos, 1e-9);
  const neg = Math.min(...body.map((c) => (m === "win" || m === "pf" ? c.total : valOf(c, m))), -1e-9);
  const bg = (c: TfCell) => {
    if (!c.n) return {};
    if (c.total < 0) { const a = 0.25 + 0.55 * Math.min(1, (m === "win" || m === "pf" ? c.total : valOf(c, m)) / neg); return { background: `rgba(226,77,77,${a.toFixed(2)})`, color: a > 0.5 ? "#fff" : undefined }; }
    const v = valOf(c, m), r = Number.isFinite(v) ? (hi > lo ? (v - lo) / (hi - lo) : 1) : 1, a = 0.12 + 0.78 * r;
    return { background: `rgba(30,142,90,${a.toFixed(2)})`, color: a > 0.7 ? "#fff" : undefined };
  };
  const sel = pick ? T.pairs.find((c) => `${c.play}|${c.tf}` === pick) ?? null : null;
  const csv = () => csvDownload("timeframes-heat-map", ["play", ...tfs.map(tfName), "all charts"],
    T.grid.map((row, k) => [k === 0 ? "All plays" : SHORT[k - 1], ...tfs.map((tf) => (row[ix(tf)].n ? valOf(row[ix(tf)], m).toFixed(2) : "")), row[row.length - 1].n ? valOf(row[row.length - 1], m).toFixed(2) : ""]));
  const rows = (k: number) => [...tfs.map((tf) => ({ k: tf, label: tfName(tf), ts: T.grid[k + 1][ix(tf)].ts })).filter((r) => r.ts.length),
    { k: "all", label: k < 0 ? "All charts" : `${SHORT[k]}, all charts`, ts: T.grid[k + 1][T.grid[0].length - 1].ts, total: true }];

  return <div className="gd-sec">
    <Card title="Play x chart" sub={<>Colour and number = {METRICS.find((x) => x[0] === m)![1].toLowerCase()}; red = a loss, brighter green = more, &quot;·&quot; = no trades, dashed = fewer than {FEW} trades. Tap a box for its trades.</>}
      right={<CsvButton onClick={csv} />}>
      <div className="gd-chips" role="group" aria-label="Heat map value">{METRICS.map(([k, l]) => <button key={k} type="button" className={m === k ? "on" : ""} aria-pressed={m === k} onClick={() => setM(k)}>{l}</button>)}</div>
      <div className="gd-table-wrap gd-sticky"><table className="gd-table gd-heat"><thead><tr><th>Play</th>{tfs.map((tf) => <th key={tf}>{tfName(tf)}</th>)}<th>All</th></tr></thead>
        <tbody>{[1, 2, 3, 4, 0].map((k) => { const row = T.grid[k], all = row[row.length - 1];
          return <tr key={k} className={k === 0 ? "gd-total" : ""}><td>{k > 0 && <i className="gd-sq" style={{ background: PLAY_COL[k - 1] }} />}{k === 0 ? "All plays" : SHORT[k - 1]}</td>
            {tfs.map((tf) => { const c = row[ix(tf)], id = `${c.play}|${c.tf}`;
              return <td key={tf} className={`gd-hc${c.n && c.n < FEW ? " gd-hfew" : ""}${k > 0 && c.n ? " gd-click" : ""}${pick === id ? " on" : ""}`} style={k > 0 ? bg(c) : undefined}
                title={c.n ? `${k === 0 ? "All plays" : SHORT[k - 1]} ${tfName(tf)}: ${c.n} trades · ${sg0(c.total)} · ${sg0(c.perLot)} a lot · ${sg0(c.perDay)} a day (${c.days} days) · ${sg0(c.perTrade)} a trade · win ${Math.round(c.winRate * 100)}%${c.n < FEW ? " · few trades" : ""}` : "no trades"}
                onClick={k > 0 && c.n ? () => setPick(pick === id ? null : id) : undefined}>{txt(c, m)}</td>; })}
            <td className={`gd-hc ${tone(all.total)}`}><b>{txt(all, m)}</b></td></tr>; })}</tbody></table></div>
      {sel && <div className="gd-pick"><p className="gd-sub"><b>{pairName(sel)}</b> · {sel.n} trades · <b className={tone(sel.total)}>{sg0(sel.total)}</b> · {sg0(sel.perLot)} a lot · {sg0(sel.perDay)} a day ({sel.days} days) · {sg0(sel.perTrade)} a trade · win {Math.round(sel.winRate * 100)}%{sel.n < FEW ? " · few trades" : ""}</p><TradeList ts={sel.ts} utc={utc} /></div>}
    </Card>

    <div className="gd-cols-2">
      <Rank title="The 10 best pairs by total" xs={T.rank.bestTotal} />
      <Rank title="The 10 weakest pairs by total" xs={T.rank.weakTotal} />
      <Rank title={`The 10 best pairs by per trade (${FEW} trades or more)`} xs={T.rank.bestPer} />
      <Rank title={`The 10 weakest pairs by per trade (${FEW} trades or more)`} xs={T.rank.weakPer} />
    </div>

    <Card title="Every chart, the stat block" sub="For all plays or one play; tap a row for its trades">
      <div className="gd-chips" role="group" aria-label="Play">{[-1, 0, 1, 2, 3].map((k) => <button key={k} type="button" className={play === k ? "on" : ""} aria-pressed={play === k} onClick={() => setPlay(k)}>{k < 0 ? "All plays" : SHORT[k]}</button>)}</div>
      <StatTable name={`charts-${play < 0 ? "all" : SHORT[play].toLowerCase()}`} utc={utc} grand={T.st.total} cost={f.cost} rows={rows(play)} />
    </Card>
  </div>;
}

function Rank({ title, xs }: { title: string; xs: TfCell[] }) {
  return <Card title={title}>
    {xs.length === 0 ? <p className="gd-empty">No pair with enough trades.</p> : <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>#</th><th>Pair</th><th>Trades</th><th>Total</th><th>A lot</th><th>A day<small className="gd-sub"> (days)</small></th><th>Per trade</th><th>Win rate</th></tr></thead>
      <tbody>{xs.map((c, i) => <tr key={`${c.play}|${c.tf}`} className={c.n < FEW ? "gd-few" : ""}><td>{i + 1}</td><td><i className="gd-sq" style={{ background: PLAY_COL[c.play] }} />{pairName(c)}{c.n < FEW ? <small className="gd-fewtag"> few</small> : null}</td>
        <td>{c.n}</td><td className={tone(c.total)}>{sg0(c.total)}</td><td className={tone(c.perLot)}>{sg0(c.perLot)}</td><td className={tone(c.perDay)}>{sg0(c.perDay)} <small className="gd-sub">({c.days})</small></td><td className={tone(c.perTrade)}>{sg0(c.perTrade)}</td><td>{Math.round(c.winRate * 100)}%</td></tr>)}</tbody></table></div>}
  </Card>;
}
