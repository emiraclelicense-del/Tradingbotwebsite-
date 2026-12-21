"use client";
// Golden Dashboard, section K "Top combinations" (Kaiser 18 Dec design): the plain sentence, the two lists by the luck test by day
// (strongest leads / earns less than the rest) with the bar, and the plain rankings. The same numbers in the connector
// (golden_dashboard section "combinations"). A line found here is a lead to test, never a rule.
import { Fragment, useMemo } from "react";
import { MIN_DAYS, MIN_TRADES, combosData, type Combo } from "./data-combos";
import type { Filters, Prod } from "./model";
import { Card, CsvButton, csvDownload, sg0 } from "./ui";

// red only for a group that loses money (Kaiser 18 Dec, K)
const money = (v: number) => <span className={v < 0 ? "gd-neg" : ""}>{sg0(v)}</span>;
const pct = (c: Combo) => `${Math.round((c.won / c.n) * 100)}%`;
const sc = (v: number | null) => (v == null ? "—" : v.toFixed(2));

function ScoreTable({ xs, bar }: { xs: Combo[]; bar: number | null }) {
  const row = (c: Combo, kid = false) => <tr key={c.id} className={kid ? "gd-kid" : ""}>
    <td>{kid ? "↳ " : ""}{c.label}{c.clock ? <small className="gd-sub"> · against the other sessions of the same days</small> : null}</td><td>{c.n}</td><td>{c.days}</td><td>{pct(c)}</td><td>{money(c.total)}</td>
    <td>{sg0(c.vsRest)}</td><td><b>{sc(c.score)}</b>{kid && c.foldScore != null ? <small className="gd-sub"> · {sc(c.foldScore)} against the line above</small> : null}</td>
    <td>{c.past ? <b className="gd-badge-past">past the bar</b> : <small className="gd-sub">below the bar</small>}</td><td>{c.both ? "yes" : "no"}</td></tr>;
  if (!xs.length) return <p className="gd-empty">No group here.</p>;
  return <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Group</th><th>Trades</th><th>Days</th><th>Win rate</th><th>Total</th><th>A trade against the rest (1 lot)</th><th>Score{bar != null ? ` (bar ${bar.toFixed(2)})` : ""}</th><th></th><th>Both halves</th></tr></thead>
    <tbody>{xs.map((c) => <Fragment key={c.id}>{row(c)}{c.kids.map((k) => row(k, true))}</Fragment>)}</tbody></table></div>;
}

function RankTable({ xs, extra }: { xs: Combo[]; extra?: [string, (c: Combo) => React.ReactNode] }) {
  if (!xs.length) return <p className="gd-empty">No group.</p>;
  return <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>#</th><th>Group</th><th>Trades</th><th>Total</th><th>A trade</th><th>PF</th><th>Losing weeks</th>{extra && <th>{extra[0]}</th>}</tr></thead>
    <tbody>{xs.map((c, i) => <tr key={c.id}><td>{i + 1}</td><td>{c.label}</td><td>{c.n}</td><td>{money(c.total)}</td><td>{money(c.per)}</td><td>{c.pf == null ? "—" : c.pf.toFixed(2)}</td><td>{c.losingWeeks} of {c.weeks}</td>{extra && <td>{extra[1](c)}</td>}</tr>)}</tbody></table></div>;
}

export default function Combos({ f, p, from, to, label }: { f: Filters; p: Prod | undefined; from: number; to: number; label: string }) {
  const C = useMemo(() => (p ? combosData(p, f, from, to) : null), [p, f, from, to]);
  if (!p || !C) return <p className="gd-empty">Working out…</p>;
  if (!C.ts.length) return <p className="gd-empty">No closed trades in {label.toLowerCase()} with these filters.</p>;
  const csv = () => csvDownload("combinations", ["group", "of", "trades", "days", "win_rate_pct", "total", "per_trade", "vs_rest_1_lot", "score", "past_the_bar", "both_halves", "losing_weeks", "weeks", "profit_factor", "change_per_trade"],
    C.groups.map((c) => [c.label, c.dims.join("+"), c.n, c.days, ((c.won / c.n) * 100).toFixed(1), c.total.toFixed(2), c.per.toFixed(2), c.vsRest.toFixed(2), c.score?.toFixed(3) ?? "", c.past ? "yes" : "no", c.both ? "yes" : "no", c.losingWeeks, c.weeks, c.pf?.toFixed(2) ?? "", c.change?.toFixed(2) ?? ""]));
  const chg = (c: Combo) => (c.change == null ? "—" : <>{sg0(c.change)} <small className="gd-sub">({sg0(c.before!)} → {sg0(c.recent!)})</small></>);
  return <div className="gd-sec">
    <Card title="In plain words" sub={`Groups of 2 and of 3 of play, chart, dot and part of the day (PKT), with ${MIN_TRADES} trades or more on ${MIN_DAYS} days or more`} right={<CsvButton onClick={csv} />}>
      <p className="gd-lead-big">{C.plain}</p>
      <p className="gd-sub">{C.N} groups scored · the bar √(2 ln {C.N}) = <b>{C.bar == null ? "—" : C.bar.toFixed(2)}</b> (it rises when more groups are scored) · the score at one lot: each day the group&apos;s trades against the average of the other trades of the same trading day, each day counted once · dollars at the lot used. A line found here is a lead to test, never a rule.</p>
    </Card>
    <Card title="Strongest leads" sub="By the score, highest first; a group inside a listed group is folded under it unless it passes against that line">
      <ScoreTable xs={C.strong} bar={C.bar} />
    </Card>
    <Card title="Earns less than the rest" sub="Leads to test, not skip rules · by the score, lowest first (red only for a group that loses money)">
      <ScoreTable xs={C.weak} bar={C.bar} />
    </Card>
    <h3 className="gd-h3">Plain rankings · the same groups, no badge</h3>
    <div className="gd-cols-2">
      <Card title="Top 20 by total"><RankTable xs={C.ranks.byTotal} /></Card>
      <Card title="Top 20 by per trade"><RankTable xs={C.ranks.byPer} /></Card>
      <Card title="Top 20 by profit factor"><RankTable xs={C.ranks.byPf} /></Card>
      <Card title="The 20 steadiest" sub="Fewest losing weeks, then total; 4 weeks or more"><RankTable xs={C.ranks.steadiest} /></Card>
      <Card title="The bottom 20 by total"><RankTable xs={C.ranks.bottom} /></Card>
      <Card title="Improved most / fell most" sub={`Per trade, the last 2 weeks against the 6 weeks before`}>
        <RankTable xs={C.ranks.improved} extra={["Change a trade", chg]} />
        <RankTable xs={C.ranks.fell} extra={["Change a trade", chg]} />
      </Card>
    </div>
  </div>;
}
