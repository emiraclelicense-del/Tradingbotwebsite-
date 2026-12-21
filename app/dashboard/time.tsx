"use client";
// Golden Dashboard, section D "Time" (Kaiser 18 Dec design): profit by hour of entry (PKT) for each play with the four parts of the
// day marked, by session and part of the day, by weekday (table only), and the news cuts. Trades by the trading day of their entry,
// closed only; the same numbers in the connector (golden_dashboard section "time").
import { useMemo, useState } from "react";
import { Bars } from "./charts";
import { timeData, type Group } from "./data-time";
import { PARTS, PLAY_COL, SHORT, type Filters, type Prod } from "./model";
import StatTable from "./stat-table";
import { Card, CsvButton, csvDownload, sg0, tone } from "./ui";

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
const PART_COL = ["rgba(120,130,160,.20)", "rgba(210,142,5,.20)", "rgba(51,140,237,.18)", "rgba(152,135,239,.20)"];

export default function Time({ f, p, from, to, label, utc, high }: { f: Filters; p: Prod | undefined; from: number; to: number; label: string; utc: boolean; high: number[] | null }) {
  const T = useMemo(() => (p ? timeData(p, f, from, to, high ?? []) : null), [p, f, from, to, high]);
  const [play, setPlay] = useState(-1);
  if (!p || !T) return <p className="gd-empty">Working out…</p>;
  if (!T.ts.length) return <p className="gd-empty">No closed trades in {label.toLowerCase()} with these filters.</p>;
  const val = (x: (typeof T.hours)[number]) => (play < 0 ? x.all : x.play[play].v), cnt = (x: (typeof T.hours)[number]) => (play < 0 ? x.n : x.play[play].n);
  const partName = (h: number) => PARTS.find(([, , a, b]) => h >= a && h < b)![1];
  const items = T.hours.map((x) => ({ k: String(x.h), label: hh(x.h), v: val(x), col: play >= 0 && val(x) >= 0 ? PLAY_COL[play] : undefined, tip: <>{cnt(x)} trades · {partName(x.h)}</> }));
  const csv = () => csvDownload("profit-by-hour-pkt", ["hour_pkt", "part_of_day", "trades", "all_plays", ...SHORT.map((s) => s.toLowerCase())],
    T.hours.map((x) => [hh(x.h), partName(x.h), x.n, x.all.toFixed(2), ...x.play.map((y) => y.v.toFixed(2))]));
  const table = (name: string, gs: Group[], total = true) => <StatTable name={name} utc={utc} grand={T.st.total} cost={f.cost}
    rows={[...gs.filter((g) => g.ts.length).map((g) => ({ k: g.k, label: g.label, ts: g.ts })), ...(total ? [{ k: "all", label: "All", ts: T.ts, total: true }] : [])]} />;

  return <div className="gd-sec">
    <Card title="Profit by hour of entry (PKT)" sub={<>Every hour of the day by the entry time, for all plays or one play; the bands under the bars are Kaiser&apos;s parts of the day.{utc ? " UTC = PKT − 5 h." : ""}</>} right={<CsvButton onClick={csv} />}>
      <div className="gd-chips" role="group" aria-label="Play">{[-1, 0, 1, 2, 3].map((k) => <button key={k} type="button" className={play === k ? "on" : ""} aria-pressed={play === k} onClick={() => setPlay(k)}>{k >= 0 && <i className="gd-sq" style={{ background: PLAY_COL[k] }} />}{k < 0 ? "All plays" : SHORT[k]}</button>)}</div>
      <Bars items={items} height={190} label={`Profit by hour of entry, PKT, ${play < 0 ? "all plays" : SHORT[play]}`} />
      <div className="gd-parts" aria-hidden>{PARTS.map(([k, l, a, b], i) => <span key={k} style={{ flexGrow: b - a, background: PART_COL[i] }}>{l}</span>)}</div>
      <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Hour (PKT)</th><th>Part</th><th>Trades</th><th>All plays</th>{SHORT.map((s, i) => <th key={s}><i className="gd-sq" style={{ background: PLAY_COL[i] }} />{s}</th>)}</tr></thead>
        <tbody>{T.hours.filter((x) => x.n).map((x) => <tr key={x.h}><td>{hh(x.h)}</td><td>{partName(x.h)}</td><td>{x.n}</td><td className={tone(x.all)}><b>{sg0(x.all)}</b></td>
          {x.play.map((y, i) => <td key={i} className={y.n ? tone(y.v) : ""}>{y.n ? sg0(y.v) : "·"}</td>)}</tr>)}</tbody></table></div>
    </Card>

    <Card title="By session" sub="Asian, London and New York by the entry time (the sessions of the Golden Grid page); tap a row for its trades">{table("by-session", T.sessions)}</Card>
    <Card title="By part of the day" sub="Night, Early, Community and Evening (PKT), together the 24 hours">{table("by-part-of-day", T.parts)}</Card>
    <Card title="By weekday" sub="By the trading day of the entry (a trading day ends at 17:00 New York and is named by the date it ends on)">{table("by-weekday", T.weekdays)}</Card>

    <Card title="News" sub={high == null ? "Reading the news calendar…" : `High-impact USD releases from the News page (${T.releases} in this period); a trade is put with the release nearest to its entry`}>
      {high != null && <>
        <h3 className="gd-h3">High-news days against the other days</h3>{table("news-days", T.newsDay)}
        <h3 className="gd-h3">Minutes from the entry to the nearest High release</h3>{table("news-minutes", T.newsMin)}
      </>}
      <h3 className="gd-h3">The Fed day and the day after</h3>{table("fed-days", T.fed)}
    </Card>
  </div>;
}
