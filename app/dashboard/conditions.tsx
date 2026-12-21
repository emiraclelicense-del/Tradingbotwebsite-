"use client";
// Golden Dashboard, section E "Market conditions" (Kaiser 18 Dec design). The nine dots as a 3 x 3 map (rows = where the market came
// from, columns = where it is now; the diagonal = a steady market), coloured by the distance of the profit a trade from the average:
// brighter blue = further above, pale blue = earns but below the average, striped grey = about $0 (-$100 to +$100), red = below
// -$100; dashed + "few" under 30 trades. Then the stat block for every other cut. The same numbers in the connector ("conditions").
import { useMemo, useState } from "react";
import { conditionsData, FROMS, type DotBox, type ZoneTouch } from "./data-cond";
import type { Group } from "./data-time";
import type { GoldenData } from "../golden-demos/engine";
import { FEW, type Filters, type Prod } from "./model";
import StatTable, { TradeList } from "./stat-table";
import { Card, CsvButton, csvDownload, sg0, tone } from "./ui";

// the box's look (Kaiser's colour rule); maxAbove = the box furthest above the average (for the brightness)
function look(b: DotBox, avg: number, maxAbove: number): { cls: string; style?: React.CSSProperties } {
  const few = b.n > 0 && b.n < FEW ? " gd-dfew" : "";
  if (!b.n) return { cls: "gd-dbox gd-dnone" };
  if (b.perTrade < -100) return { cls: `gd-dbox gd-dneg${few}` };
  if (b.perTrade <= 100) return { cls: `gd-dbox gd-dzero${few}` };
  if (b.perTrade < avg) return { cls: `gd-dbox gd-dpale${few}` };
  const r = maxAbove > 0 ? Math.min(1, (b.perTrade - avg) / maxAbove) : 1, a = 0.35 + 0.6 * r;
  return { cls: `gd-dbox gd-dpos${few}`, style: { background: `rgba(51,140,237,${a.toFixed(2)})`, color: a > 0.6 ? "#fff" : undefined } };
}

export default function Conditions({ f, p, from, to, label, utc, data, zones }: { f: Filters; p: Prod | undefined; from: number; to: number; label: string; utc: boolean; data: Pick<GoldenData, "four" | "d1">; zones: ZoneTouch[] | null }) {
  const C = useMemo(() => (p ? conditionsData(p, f, from, to, data, zones) : null), [p, f, from, to, data, zones]);
  const [pick, setPick] = useState<string | null>(null);
  if (!p || !C) return <p className="gd-empty">Working out…</p>;
  if (!C.ts.length) return <p className="gd-empty">No closed trades in {label.toLowerCase()} with these filters.</p>;
  const maxAbove = Math.max(0, ...C.boxes.filter((b) => b.n).map((b) => b.perTrade - C.avg));
  const sel = pick ? C.boxes.find((b) => b.dot === pick) ?? null : null;
  const csv = () => csvDownload("nine-dots", ["came_from", "now", "dot", "trades", "days", "total", "per_trade"], C.boxes.map((b) => [b.from, b.now, b.dot, b.n, b.days, b.total.toFixed(2), b.perTrade.toFixed(2)]));
  const table = (name: string, gs: Group[]) => <StatTable name={name} utc={utc} grand={C.st.total} cost={f.cost}
    rows={[...gs.filter((g) => g.ts.length).map((g) => ({ k: g.k, label: g.label, ts: g.ts })), { k: "all", label: "All", ts: C.ts, total: true }]} />;

  return <div className="gd-sec">
    <Card title="The nine dots" sub={<>Rows = where the market came from, columns = where it is now (the last H1 candle closed before the entry); the outlined diagonal is a steady market. Each box: profit a trade, trades and days. Average of all trades {sg0(C.avg)} a trade. Tap a box for its trades.</>} right={<CsvButton onClick={csv} />}>
      <div className="gd-dotmap" role="table" aria-label="The nine dots: came from (rows) and now (columns)">
        <span className="gd-dcorner" role="columnheader">From ↓ · now →</span>{FROMS.map((b) => <span key={b} className="gd-dhead" role="columnheader">{b}</span>)}
        {FROMS.map((a) => <div key={a} className="gd-drow" role="row"><span className="gd-dhead" role="rowheader">{a}</span>
          {FROMS.map((b) => { const x = C.boxes.find((y) => y.from === a && y.now === b)!, l = look(x, C.avg, maxAbove);
            return <button key={b} type="button" role="cell" className={`${l.cls}${a === b ? " gd-ddiag" : ""}${pick === x.dot ? " on" : ""}`} style={l.style} disabled={!x.n} onClick={() => setPick(pick === x.dot ? null : x.dot)}
              title={`${x.dot}: ${x.n} trades on ${x.days} days · ${sg0(x.total)} · ${sg0(x.perTrade)} a trade`}>
              <b>{x.n ? sg0(x.perTrade) : "·"}</b><small>{x.n ? `${x.n} trades · ${x.days} day${x.days === 1 ? "" : "s"}` : "no trades"}</small>{x.n > 0 && x.n < FEW && <small>few</small>}
            </button>; })}</div>)}
      </div>
      <p className="gd-key-row"><span className="gd-dkey gd-dpos" style={{ background: "rgba(51,140,237,.85)" }} />further above the average <span className="gd-dkey gd-dpale" />earns, below the average <span className="gd-dkey gd-dzero" />about $0 (−$100 to +$100 a trade) <span className="gd-dkey gd-dneg" />below −$100 a trade <span className="gd-dkey gd-dfew" />fewer than {FEW} trades{C.noDot.length ? ` · ${C.noDot.length} trades have no dot` : ""}</p>
      {sel && <div className="gd-pick"><p className="gd-sub"><b>{sel.dot}</b> · {sel.n} trades on {sel.days} days · <b className={tone(sel.total)}>{sg0(sel.total)}</b> · {sg0(sel.perTrade)} a trade</p><TradeList ts={sel.ts} utc={utc} /></div>}
    </Card>

    <Card title="The market's size before the day" sub="The average daily range of the 5 trading days before, as % of the close before; quiet / normal / wide = the thirds of all days since 2 Sep">{table("market-size", C.marketSize)}</Card>
    <Card title="By tide" sub="How many of the four signs are on the trade's side (daily trend, day run, H1, M15)">{table("tide", C.tide)}</Card>
    <Card title="By H1 ADX band" sub="The ADX(14) of the last H1 candle closed before the entry">{table("h1-adx", C.adx)}</Card>
    <Card title="By the day's run" sub="From the day's open (18:05 New York) to the entry, in H1 ATRs, in the trade's direction (+ = the day ran the trade's way)">{table("day-run", C.run)}</Card>
    <div className="gd-cols-2">
      <Card title="By H1 structure" sub="Up / down structure of the H1 candles, with or against the trade">{table("h1-structure", C.struct)}</Card>
      <Card title="Hours since the H1 turn" sub="From the last H1 structure turn to the entry">{table("h1-turn", C.turn)}</Card>
    </div>
    <Card title="By aligned charts" sub="How many of the 10 charts (M1-H1) are on the trade's side of their EMA 50 at the entry">{table("aligned", C.aligned)}</Card>
    <div className="gd-cols-2">
      <Card title="By zone size" sub="Entry to the row's stop, in dollars">{table("zone-size", C.zsize)}</Card>
      <Card title="By touch count of the zone" sub={C.zonesRead ? "Which touch of the zone the entry was, from the zones log (logged from 17 Dec; older trades: not known)" : "Reading the zones log…"}>{table("zone-touch", C.touch)}</Card>
    </div>
    <Card title="By H1 ATR band" sub="The H1 ATR at the entry against the H1 ATRs of the 60 days before: quiet = lowest third, normal = middle, wild = highest">{table("h1-atr", C.atr)}</Card>
  </div>;
}
