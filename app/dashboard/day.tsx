"use client";
// Golden Dashboard, section L "Day view" (Kaiser 18 Dec design): one trading day alone, opened here or by tapping a day bar or a
// calendar day on Results. The same numbers in the connector (golden_dashboard section "day" with "day").
import { useMemo } from "react";
import { dayData } from "./data-day";
import StatTable, { TradeList, type SRow } from "./stat-table";
import { EXITS, PLAY_COL, SHORT, t0Of, type Filters, type Prod } from "./model";
import { tradingDayOf } from "../trading-day";
import type { GoldenData } from "../golden-demos/engine";
import { Card, Tile, hmP, lots, sg0, tone, usd0, when } from "./ui";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dn = (d: string) => `${WD[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

export default function DayView({ f, p, day, setDay, utc, data }: { f: Filters; p: Prod | undefined; day: string; setDay: (d: string) => void; utc: boolean; data: Pick<GoldenData, "four"> }) {
  // the trading days with rows of this product (newest last)
  const days = useMemo(() => (p ? [...new Set(p.rows.filter((r) => r.rl).map((r) => tradingDayOf(t0Of(r))))].sort() : []), [p]);
  const d = day && days.includes(day) ? day : day || days[days.length - 1] || "";
  const X = useMemo(() => (p && d ? dayData(p, f, d, data) : null), [p, f, d, data]);
  if (!p || !X) return <p className="gd-empty">Working out…</p>;
  const i = days.indexOf(d), { st, eq, ts } = X.R;
  const pick = <div className="gd-daypick">
    <button type="button" disabled={i <= 0} onClick={() => setDay(days[i - 1])} aria-label="The day before">‹</button>
    <label><span className="gd-sub">Trading day</span> <input type="date" value={d} min={days[0]} max={days[days.length - 1]} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
    <button type="button" disabled={i < 0 || i >= days.length - 1} onClick={() => setDay(days[i + 1])} aria-label="The day after">›</button>
    <b>{dn(d)}</b>
  </div>;
  const playRows: SRow[] = [...[0, 1, 2, 3].map((k) => ({ k: String(k), label: SHORT[k], col: PLAY_COL[k], ts: X.plays[k] })), { k: "all", label: "All plays", ts, total: true }];
  return <div className="gd-sec">
    <Card title="The day" sub="Trades by the trading day of their entry (17:00 New York to 17:00 New York)">{pick}</Card>
    {!ts.length && !X.rows ? <p className="gd-empty">No rows on this day with these filters.</p> : <>
    <div className="gd-tiles gd-tiles-4">
      <Tile label="The day's result" value={<span className={tone(st.total)}>{sg0(st.total)}</span>} note={`${st.n} trades · ${st.wins} won · ${st.losses} lost`} />
      <Tile label="Lots · cost" value={lots(st.lots)} note={f.cost ? `cost ${usd0(-st.fees)} · before cost ${sg0(st.total + st.fees)}` : "before cost"} />
      <Tile label="The day's drawdown" value={eq && eq.peak.usd < 0 ? <span className="gd-neg">{usd0(eq.peak.usd)}</span> : eq ? "none" : "—"} note={eq ? (eq.peak.usd < 0 ? `at ${when(Date.parse(eq.peak.t), utc)}, open trades marked` : "") : "Golden Map exit only"} />
      <Tile label="Most lots open at once" value={eq ? lots(eq.mostLots) : "—"} note={eq && eq.mostLotsT ? `at ${when(Date.parse(eq.mostLotsT), utc)}` : ""} />
    </div>
    <div className="gd-cols-2">
      <Card title="Taken and skipped by rule" sub={`${X.rows} rows on the day: ${X.taken} taken with the rules, ${X.skipped} skipped by a rule, ${X.notTraded} not traded by the script`}>
        <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Play</th><th>Taken</th><th>Skipped by a rule</th><th>Not traded</th></tr></thead>
          <tbody>{X.playRows.map((r) => <tr key={r.k}><td><i className="gd-sq" style={{ background: PLAY_COL[r.k] }} />{SHORT[r.k]}</td><td>{r.taken}</td><td>{r.skipped}</td><td>{r.notTraded}</td></tr>)}</tbody></table></div>
        {X.byRule.length > 0 && <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Rule that skipped</th><th>Rows</th></tr></thead>
          <tbody>{X.byRule.map(([k, n]) => <tr key={k}><td>{k}</td><td>{n}</td></tr>)}</tbody></table></div>}
      </Card>
      <Card title="The dot through the day" sub="The market condition at each H1 candle close (PKT)">
        {X.dots.length ? <ul className="gd-dotday">{X.dots.map((x) => <li key={x.e}><small className="gd-sub">{hmP(x.e)}</small> <b>{x.dot || "—"}</b></li>)}</ul> : <p className="gd-empty">No H1 candle closed yet.</p>}
      </Card>
    </div>
    <Card title="The four plays" sub="The standard stat block of the day">
      <StatTable rows={playRows} grand={st.total} cost={f.cost} name={`day-${d}-plays`} utc={utc} />
    </Card>
    <Card title="Every exit compared" sub="The same trades of the day closed at each exit">
      <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Play</th>{EXITS.map(([k, l]) => <th key={k}>{l}{k === f.exit ? " · chosen" : ""}</th>)}</tr></thead>
        <tbody>{X.R.exitTable.map(({ k, vs }) => <tr key={k} className={k < 0 ? "gd-total" : ""}><td>{k >= 0 && <i className="gd-sq" style={{ background: PLAY_COL[k] }} />}{k < 0 ? "All plays" : SHORT[k]}</td>{vs.map((v, j) => <td key={j} className={tone(v)}>{sg0(v)}</td>)}</tr>)}</tbody></table></div>
    </Card>
    <Card title="The day's trades" sub="Newest first"><TradeList ts={ts} utc={utc} /></Card>
    </>}
  </div>;
}
