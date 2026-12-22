"use client";
// Golden Dashboard, section H "Zones" (Kaiser 18 Dec design): the zones log for the period (zones marked from its first trading day
// to its last), read from the server; the same numbers in the connector (golden_dashboard section "zones").
import { useEffect, useMemo, useState } from "react";
import { Bars } from "./charts";
import { zonesData, ZPLAYS } from "./data-zones";
import type { Row } from "../golden-demos/engine";
import type { FourData } from "../golden-demos/four";
import type { ZoneRow } from "../api/mcp/zones";
import { PLAY_COL } from "./model";
import { Card, CsvButton, csvDownload, tfName, usd0 } from "./ui";

const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");

export default function Zones({ from, to, label, rows, four }: { from: string; to: string; label: string; rows: Row[]; four: FourData | undefined }) {
  const [zones, setZones] = useState<ZoneRow[] | null>(null), [err, setErr] = useState("");
  useEffect(() => { let alive = true; setZones(null); setErr("");
    fetch(`/api/zone-log-lite?from=${from}&to=${to}`).then((r) => r.json()).then((j) => { if (!alive) return; if (Array.isArray(j.rows)) setZones(j.rows); else setErr(j.error ?? "the zones log could not be read"); }).catch(() => alive && setErr("the zones log could not be read"));
    return () => { alive = false; }; }, [from, to]);
  const Z = useMemo(() => (zones && rows.length ? zonesData(zones, rows, four) : null), [zones, rows, four]);
  if (err) return <p className="gd-empty">{err}.</p>;
  if (!Z) return <p className="gd-empty">Reading the zones log…</p>;
  if (!Z.n) return <p className="gd-empty">No zones logged in {label.toLowerCase()}.</p>;
  const st = Z.statuses;
  const csvSt = () => csvDownload("zones-status", ["by", ...st], [...ZPLAYS.map((n, p) => [n, ...st.map((s) => Z.counts[`Golden ${n}`]?.[s] ?? 0)]), ...[...Z.byChart].map(([tf, c]) => [tfName(tf), ...st.map((s) => c[s] ?? 0)])]);
  const csvCh = () => csvDownload("zones-per-chart", ["chart", "zones", "reached", "reached_pct", "per_day"], Z.perChart.map((c) => [tfName(c.tf), c.n, c.reached, c.n ? ((c.reached / c.n) * 100).toFixed(1) : "", c.perDay.toFixed(2)]));
  const g = (x: { n: number; moved: number; sum: number; withT: number; hitT: number; mapN: number; map: number; mapHitN: number; mapHit: number }) => <><td>{x.n}</td><td>{x.moved ? usd0(x.sum / x.moved) : "—"}</td><td>{x.withT ? `${x.hitT} of ${x.withT} (${pct(x.hitT, x.withT)})` : "—"}</td>
    <td>{x.mapN ? <>{usd0(x.map)}<small className="gd-tile-n"> {x.mapN} rows · those reaching the target {usd0(x.mapHit)}</small></> : "—"}</td></>;

  return <div className="gd-sec">
    <div className="gd-tiles gd-tiles-4">
      <article className="gd-tile"><span className="gd-tile-l">Zones marked</span><strong className="gd-tile-v">{Z.n.toLocaleString("en-US")}</strong><small className="gd-tile-n">{Z.days.length} trading days · {(Z.n / Math.max(1, Z.days.length)).toFixed(1)} a day</small></article>
      <article className="gd-tile"><span className="gd-tile-l">Reached</span><strong className="gd-tile-v">{pct(Z.reached, Z.n)}</strong><small className="gd-tile-n">{Z.reached.toLocaleString("en-US")} zones touched</small></article>
      {ZPLAYS.slice(0, 2).map((n) => { const c = Z.counts[`Golden ${n}`] ?? {}; return <article key={n} className="gd-tile"><span className="gd-tile-l">{n} traded</span><strong className="gd-tile-v">{(c.TRADED ?? 0).toLocaleString("en-US")}</strong><small className="gd-tile-n">{c.SKIPPED ?? 0} skipped · {c.MISSED ?? 0} missed</small></article>; })}
    </div>

    <Card title="Zones marked per day" sub="By the trading day the zone was marked (all charts)"><Bars items={Z.perDay.map((x) => ({ k: x.d, label: x.d.slice(5), v: x.n }))} label="Zones marked per day" fmt={(v) => String(Math.round(v))} /></Card>

    <div className="gd-cols-2">
      <Card title="Per chart" sub="Zones marked, how many were reached (touched), and per trading day" right={<CsvButton onClick={csvCh} />}>
        <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Chart</th><th>Zones</th><th>Reached</th><th>Reached %</th><th>A day</th></tr></thead>
          <tbody>{Z.perChart.map((c) => <tr key={c.tf}><td>{tfName(c.tf)}</td><td>{c.n}</td><td>{c.reached}</td><td>{pct(c.reached, c.n)}</td><td>{c.perDay.toFixed(1)}</td></tr>)}</tbody></table></div>
      </Card>
      <Card title="What happened to each zone, by play" sub="Every zone counted once for each play" right={<CsvButton onClick={csvSt} />}>
        <div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Play</th>{st.map((s) => <th key={s}>{s.toLowerCase()}</th>)}</tr></thead>
          <tbody>{ZPLAYS.map((n, p) => { const c = Z.counts[`Golden ${n}`] ?? {}; return <tr key={n}><td><i className="gd-sq" style={{ background: PLAY_COL[p] }} />{n}</td>{st.map((s) => <td key={s}>{c[s] ?? 0}</td>)}</tr>; })}</tbody></table></div>
      </Card>
    </div>

    <Card title="What happened to each zone, by chart" sub="The four plays together (each zone counted once for each play)">
      <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Chart</th>{st.map((s) => <th key={s}>{s.toLowerCase()}</th>)}</tr></thead>
        <tbody>{[...Z.byChart].sort((a, b) => Number(a[0]) - Number(b[0])).map(([tf, c]) => <tr key={tf}><td>{tfName(tf)}</td>{st.map((s) => <td key={s}>{c[s] ?? 0}</td>)}</tr>)}</tbody></table></div>
    </Card>

    <Card title="Skipped and missed zones: what came after" sub={`Average best move of the gold price ($) in the trade's direction in the 4 hours after (1-minute candles${Z.pricesTo ? `, to ${Z.pricesTo.slice(0, 16).replace("T", " ")} UTC` : ""}); first target = the row's own target, counted only when it came before the row's stop within the 4 hours (an M5-close-stop row: the $20 emergency stop or an M5 close $10 against); Golden Map = the rows' own Golden Map result (a zone without a row has none)`}>
      <div className="gd-table-wrap gd-sticky"><table className="gd-table"><thead><tr><th>Play</th><th>Skipped</th><th>Best move 4 h</th><th>Would reach the first target (before the stop)</th><th>Golden Map (1 lot, after cost)</th><th>Missed</th><th>Best move 4 h</th><th>Would reach the first target (before the stop)</th><th>Golden Map (1 lot, after cost)</th></tr></thead>
        <tbody>{Z.after.map((x) => <tr key={x.p}><td><i className="gd-sq" style={{ background: PLAY_COL[x.p] }} />{x.name}</td>{g(x.skipped)}{g(x.missed)}</tr>)}</tbody></table></div>
    </Card>
  </div>;
}
