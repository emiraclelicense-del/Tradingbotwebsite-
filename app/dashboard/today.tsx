"use client";
// Golden Dashboard, section A "Today, live" (Kaiser 18 Dec design): the first thing on the page, read again every minute.
import { useMemo, useState } from "react";
import { COST, type LiveBar, type OpenBook } from "../golden-demos/engine";
import { dayLine, rowParts, todayData, todayTiles, type Day, type DayPt } from "./data";
import GoldChart, { type Candle, type Mark } from "./gold-chart";
import { BUY_COL, PLAY_COL, PRODUCTS, SELL_COL, SHORT, type CT, type Filters, type Prod, type Product } from "./model";
import { Card, CsvButton, Tile, csvDownload, dayP, hmP, hmU, lots, sg0, tfName, tone, usd0, useWidth, when } from "./ui";

const leadNum = (s: string) => { const m = /^-?\d+(\.\d+)?/.exec((s ?? "").trim()); return m ? Number(m[0]) : null; };

export default function Today({ f, prods, live, candles, dots, utc, d0, loading }: { f: Filters; prods: Partial<Record<Product, Prod>>; live: LiveBar[]; candles: Candle[]; dots: { e: number; dot: string }[]; utc: boolean; d0: number; loading: boolean }) {
  // each product today (the same figures as the connector's golden_dashboard tool)
  const days = useMemo(() => todayData(prods, f, live, d0), [prods, f, live, d0]);
  const D = days[f.product];
  if (!D) return <p className="gd-empty">{loading ? "Loading today's trades…" : "No data."}</p>;
  const bk = D.bk;
  const T = todayTiles(D), { open, stops, tgt, rowStops } = T, pts = dayLine(D);
  const p = prods[f.product]!;

  return <div className="gd-sec">
    <div className="gd-tiles gd-tiles-5 gd-tiles-live">
      <Tile label="Closed today" value={<span className={tone(T.closed)}>{sg0(T.closed)}</span>} note={<ClosedLine T={T} />}
        tip={`Everything taken off since the start of the trading day (17:00 New York): the trades closed in full (${D.won} won · ${D.lost} lost), by their exit time, and the parts of the open trades closed at their first target (Golden Map exit Run / Split half, Guard 30 %), each after its own share of the $17 cost`} />
      <Tile label="Open now" value={<span className={tone(open)}>{bk.n ? sg0(open) : "—"}</span>} note={`${bk.n} open · ${lots(bk.lots.t)} lots still open`} tip={bk.pxT ? `only the part still running, after the cost of its own lots; at the last 1-minute close ${bk.px?.toFixed(2)}, ${hmP(Date.parse(bk.pxT))} PKT (${hmU(Date.parse(bk.pxT))} UTC)` : "no price yet"} />
      <Tile label="If closed now" value={<span className={tone(T.closed + open)}>{sg0(T.closed + open)}</span>} note="closed today + open now" />
      <Tile label="At the stops" value={<span className={tone(stops)}>{bk.n ? usd0(stops) : "—"}</span>} note={bk.n ? `day then ${sg0(T.closed + stops)}${bk.m5n ? " · at least; can be more" : ""}` : "no open trade"}
        tip={`The part still running if every open trade hits its stop (the parts already closed are in Closed today). ${bk.m5n} of the open trades have a stop that acts on an M5 close (Bounce / Break M1-M6, Rebound / Reclaim M1-M6 at $10), so they can end beyond it: at least ${usd0(stops)}. At the row stops: ${usd0(rowStops)}.${bk.noStop ? ` ${bk.noStop} trades have no stop on the row.` : ""} Day then = Closed today + At the stops.`} />
      <Tile label="At the first targets" value={<span className={tone(tgt)}>{bk.n ? sg0(tgt) : "—"}</span>} note={bk.n ? `day then ${sg0(T.closed + tgt)}` : "no open trade"}
        tip={`The part still running if every open trade reaches its first target (a trade already past it at the price now), after the cost of its own lots: the right end of "From the stops to the first targets".${bk.noTgt ? ` ${bk.noTgt} trades have no first target (at the price now).` : ""} Day then = Closed today + At the first targets.`} />
    </div>

    <div className="gd-cards-3">
      {PRODUCTS.map(([k, name]) => { const d = days[k], q = prods[k]; if (!d || !q) return <Card key={k} title={name}><p className="gd-empty">Working out…</p></Card>;
        const b = d.bk, t = todayTiles(d), o = t.open, parts = new Map<string, number>();
        for (const t of d.closed) { const x = t.tier === "Grid" || !t.tier ? "Grid" : t.tier === "Test" ? "tests" : "signals"; parts.set(x, (parts.get(x) ?? 0) + 1); }
        return <Card key={k} cls={k === f.product ? "gd-on" : ""} title={name} sub={q.note}>
          <dl className="gd-dl"><dt>Open now</dt><dd>{b.n} trades · {lots(b.lots.t)} lots · <b className={tone(o)}>{b.n ? sg0(o) : "$0"}</b>{b.n > 0 && k !== "signals" ? <small className="gd-sub gd-dd-sub">at the stops {usd0(t.stops)} · at the first targets {sg0(t.tgt)}</small> : null}</dd>
            <dt>Closed today</dt><dd><b className={tone(t.closed)}>{sg0(t.closed)}</b><small className="gd-sub gd-dd-sub"><ClosedLine T={t} /></small></dd></dl>
          {k === "signals" && <div className="gd-mini">{b.rows.length === 0 ? <p className="gd-sub">No signal open now.</p> : b.rows.map((x) => <p key={x.r.tk ?? x.r.key}>
            <i className="gd-sq" style={{ background: PLAY_COL[x.r.play] }} />{SHORT[x.r.play]} {tfName(x.r.tf)} {x.r.side.toLowerCase()} · {q.tier.get(x.r.tk ?? x.r.key)} · lot {lots(x.lot)} · sent {when(Date.parse(x.r.rl!.t0), utc)}</p>)}</div>}
          {k === "harvest" && <p className="gd-sub">Its closed trades are Golden Grid trades plus signals{parts.size ? ` (${["Grid", "signals", "tests"].filter((x) => parts.has(x)).map((x) => `${parts.get(x)} ${x === "Grid" ? "Grid" : x}`).join(" + ")})` : ""}, at its own lots, so its dollars are not compared with the Golden Grid.</p>}
        </Card>; })}
    </div>

    <Card title="Gold today with our trades" sub={<>The EMA 50 of the 5-minute chart in gold on every timeframe. Colour = the side: <span className="gd-key"><i className="gd-sq" style={{ background: "#1e9e5a" }} />buy</span><span className="gd-key"><i className="gd-sq" style={{ background: "#e5484d" }} />sell</span>; ▲▼ open (▲ buy, ▼ sell), ● closed (white ring won, dark ring lost); the play is in the tooltip.</>}>
      <GoldChart candles={candles} px={bk.px} startMs={d0} dots={dots} marks={marksOf(D, p, d0)} />
    </Card>

    <Card title="The whole day, minute by minute" sub={`${PRODUCTS.find((x) => x[0] === f.product)![1]}: closed today (the trades closed in full and the parts closed by then) + open now, at every 1-minute close from the start of the trading day; the peak and the low marked`}><DayChart pts={pts} k="whole" utc={utc} /></Card>

    <div className="gd-cols-2">
      <Card title="Open profit today, minute by minute" sub={`${PRODUCTS.find((x) => x[0] === f.product)![1]}, the part still running in that minute at the 1-minute close; a trade leaves at its exit (Golden Map: its Golden Map exit minute, as in Closed today)`}><DayChart pts={pts} k="open" utc={utc} /></Card>
      <Card title="From the stops to the first targets" sub="The open trades now: all at their stops, now, all at their first targets">
        <RangeBar lo={stops} now={open} hi={tgt} none={bk.n === 0} />
        <LotsBox bk={bk} />
      </Card>
    </div>

    <OpenTable bk={bk} adj={D.adj} utc={utc} tier={p.tier} />
    <Card title="Today's closed trades" sub="In the order they closed; blue = profit, red = loss"><ClosedBars closed={D.closed} utc={utc} /></Card>
  </div>;
}

// the small line under Closed today: the trades closed in full and the parts closed of the trades still open
function ClosedLine({ T }: { T: ReturnType<typeof todayTiles> }) {
  return <>{T.fullN} fully closed {sg0(T.fullUsd)}{T.partN ? <> · {T.partN} part-closed {sg0(T.partUsd)}</> : null}</>;
}

// the chart's markers: the open trades and the trades entered today that closed
function marksOf(D: Day, p: Prod, d0: number): Mark[] {
  const out: Mark[] = [];
  for (const b of D.bk.rows) if (b.e != null) out.push({ id: `o|${b.r.tk ?? b.r.key}`, play: b.r.play, tf: b.r.tf, dir: b.dir, t0: Date.parse(b.r.rl!.t0), e: b.e, open: true, won: null, stop: b.stopMin ?? b.stop, t1: b.t1, lot: b.lot, v: b.pl == null ? null : b.banked + b.pl + D.adj * b.lot, tier: p.tier.get(b.r.tk ?? b.r.key) });
  for (const t of D.closed) { const e = leadNum(t.r.entry); if (e == null || t.t0 < d0) continue;
    out.push({ id: `c|${t.r.tk ?? t.r.key}`, play: t.play, tf: t.tf, dir: t.dir, t0: t.t0, e, open: false, won: t.won, stop: leadNum(t.r.stop), t1: t.r.xp?.t1?.px ?? null, lot: t.lot, v: t.v, tier: t.tier }); }
  return out;
}

// today minute by minute: k = "open" (the part still running) or "whole" (closed today + open), the peak and the low marked with their minute
function DayChart({ pts, k: key, utc }: { pts: DayPt[]; k: "open" | "whole"; utc: boolean }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hv, setHv] = useState<number | null>(null);
  if (pts.length < 2) return <div ref={ref}><p className="gd-empty">{key === "open" ? "No open trade today yet." : "No trade today yet."}</p></div>;
  const hm = (t: number) => (utc ? hmU(t) : hmP(t)), zone = utc ? " UTC" : " PKT";
  const H = W <= 640 ? 150 : 180, P = 6, B = 20, vs = pts.map((x) => x[key]), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs), sp = hi - lo || 1;
  const X = (n: number) => P + (n / (pts.length - 1)) * (W - 2 * P), Y = (v: number) => P + (1 - (v - lo) / sp) * (H - B - 2 * P);
  const k = hv ?? pts.length - 1, pt = pts[k], every = Math.max(1, Math.round(pts.length / (W / 70)));
  const iLo = vs.indexOf(Math.min(...vs)), iHi = vs.indexOf(Math.max(...vs));
  return <div ref={ref}>
    <p className="gd-caption">{when(pt.t, utc)}{zone} · <b className={tone(pt[key])}>{sg0(pt[key])}</b>{key === "whole"
      ? <> · closed by then <b className={tone(pt.whole - pt.open)}>{sg0(pt.whole - pt.open)}</b> · open <b className={tone(pt.open)}>{sg0(pt.open)}</b></>
      : <> · buy {pt.buyN} <b className={tone(pt.buy)}>{sg0(pt.buy)}</b> · sell {pt.sellN} <b className={tone(pt.sell)}>{sg0(pt.sell)}</b></>}</p>
    <svg width={W} height={H} role="img" aria-label={`${key === "open" ? "Open profit" : "The whole day"} minute by minute: high ${sg0(vs[iHi])} at ${hm(pts[iHi].t)}, low ${sg0(vs[iLo])} at ${hm(pts[iLo].t)}`}
      onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setHv(Math.max(0, Math.min(pts.length - 1, Math.round(((e.clientX - b.left - P) / (W - 2 * P)) * (pts.length - 1))))); }} onPointerLeave={() => setHv(null)}>
      <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} className="gd-zero" />
      <polyline points={pts.map((x, n) => `${X(n).toFixed(1)},${Y(x[key]).toFixed(1)}`).join(" ")} className="gd-line" />
      {pts.map((x, n) => (n % every === 0 && X(n) < W - 30 ? <text key={n} x={X(n)} y={H - 5} className="gd-axis" textAnchor={X(n) < 24 ? "start" : "middle"}>{hm(x.t)}</text> : null))}
      <circle cx={X(iHi)} cy={Y(vs[iHi])} r={3} className="gd-dotm" /><circle cx={X(iLo)} cy={Y(vs[iLo])} r={3} className="gd-dotm" />
      <text x={X(iHi)} y={Math.max(11, Y(vs[iHi]) - 6)} className="gd-axis" textAnchor={iHi > pts.length * 0.8 ? "end" : iHi < pts.length * 0.2 ? "start" : "middle"}>high {sg0(vs[iHi])} · {hm(pts[iHi].t)}</text>
      <text x={X(iLo)} y={Math.min(H - B - 2, Y(vs[iLo]) + 14)} className="gd-axis" textAnchor={iLo > pts.length * 0.8 ? "end" : iLo < pts.length * 0.2 ? "start" : "middle"}>low {sg0(vs[iLo])} · {hm(pts[iLo].t)}</text>
      {hv != null && <><line x1={X(k)} x2={X(k)} y1={P} y2={H - B} className="gd-cross" /><circle cx={X(k)} cy={Y(pt[key])} r={4} className="gd-dotm" /></>}
    </svg>
  </div>;
}

// one bar: all at the stops ... now ... all at the first targets
function RangeBar({ lo, now, hi, none }: { lo: number; now: number; hi: number; none: boolean }) {
  if (none) return <p className="gd-empty">No open trade right now.</p>;
  const a = Math.min(lo, now, hi, 0), b = Math.max(lo, now, hi, 0), sp = b - a || 1, x = (v: number) => `${((v - a) / sp) * 100}%`;
  return <div className="gd-range" role="img" aria-label={`At the stops ${usd0(lo)}, now ${sg0(now)}, at the first targets ${sg0(hi)}`}>
    <div className="gd-range-track"><span className="gd-range-neg" style={{ left: x(Math.min(lo, 0)), width: `${(Math.abs(Math.min(lo, 0) - Math.min(0, Math.max(lo, 0))) / sp) * 100}%` }} />
      <span className="gd-range-pos" style={{ left: x(0), width: `${(Math.max(hi, 0) / sp) * 100}%` }} />
      <i className="gd-range-zero" style={{ left: x(0) }} /><i className="gd-range-now" style={{ left: x(now) }} title={`now ${sg0(now)}`} /></div>
    <div className="gd-range-lab"><span>At the stops<b className={tone(lo)}>{usd0(lo)}</b></span><span>Now<b className={tone(now)}>{sg0(now)}</b></span><span>At first targets<b className={tone(hi)}>{sg0(hi)}</b></span></div>
  </div>;
}

function LotsBox({ bk }: { bk: OpenBook }) {
  const mx = Math.max(0.01, ...bk.lots.play, bk.lots.buy, bk.lots.sell);
  const row = (key: string, name: string, col: string, v: number, n: number) => <div key={key} className="gd-hbar"><span><i className="gd-sq" style={{ background: col }} />{name}</span>
    <span className="gd-hbar-track"><i style={{ width: `${(v / mx) * 100}%`, background: col }} /></span><b>{lots(v)}</b><small>{n}</small></div>;
  return <div className="gd-lots">
    <p className="gd-sub">Lots open (and trades) by play and side · {bk.hitN} of {bk.n} trades past the first target</p>
    {SHORT.map((s, i) => row(s, s, PLAY_COL[i], bk.lots.play[i], bk.byPlay[i]))}
    {row("buy", "Buy", BUY_COL, bk.lots.buy, bk.rows.filter((b) => b.dir === 1).length)}
    {row("sell", "Sell", SELL_COL, bk.lots.sell, bk.rows.filter((b) => b.dir === -1).length)}
  </div>;
}

function OpenTable({ bk, adj, utc, tier }: { bk: OpenBook; adj: number; utc: boolean; tier: Map<string, string> }) {
  const [all, setAll] = useState(false);
  // closed = the part closed at the first target, after its share of the cost; open = the part still running, after the cost of
  // its own lot; trade = closed + open
  const pl = (b: OpenBook["rows"][number]) => rowParts(b, adj).open, part = (b: OpenBook["rows"][number]) => rowParts(b, adj).part,
    tot = (b: OpenBook["rows"][number]) => { const v = pl(b); return v == null ? null : v + part(b); };
  const rows = [...bk.rows].sort((a, b) => (tot(b) ?? -Infinity) - (tot(a) ?? -Infinity)), shown = all ? rows : rows.slice(0, 8);
  const csv = () => csvDownload("open-trades", ["play", "chart", "side", "tier", "opened_pkt", "opened_utc", "entry", "stop", "first_target", "lot", "lot_still_open", "part_closed_usd", "open_usd", "trade_usd", "past_first_target"],
    rows.map((b) => { const t = Date.parse(b.r.rl!.t0); return [SHORT[b.r.play], tfName(b.r.tf), b.r.side.toLowerCase(), tier.get(b.r.tk ?? b.r.key) ?? "", `${dayP(t)} ${hmP(t)}`, new Date(t).toISOString().slice(0, 16).replace("T", " "), b.e, b.stopMin ?? b.stop, b.t1, lots(b.lot), lots(b.openLot), part(b).toFixed(2), pl(b)?.toFixed(2) ?? "", tot(b)?.toFixed(2) ?? "", b.hit ? "yes" : "no"]; }));
  return <Card title={`Open trades: ${bk.n}`} sub="Best first, at the last 1-minute close; past the first target, its part there is closed (in Closed today, after its share of the $17 cost) and only the rest is open" right={bk.n ? <CsvButton onClick={csv} /> : null}>
    {bk.n === 0 ? <p className="gd-empty">No open trade right now.</p> : <>
      <div className="gd-table-wrap gd-desk"><table className="gd-table"><thead><tr><th>Play</th><th>Chart</th><th>Side</th><th>Opened</th><th>Entry</th><th>Stop</th><th>First target</th><th>Lot</th><th>Part closed</th><th>Open</th><th>Trade</th></tr></thead>
        <tbody>{shown.map((b) => { const t = Date.parse(b.r.rl!.t0), v = pl(b), w = tot(b);
          return <tr key={b.r.tk ?? b.r.key}><td><i className="gd-sq" style={{ background: PLAY_COL[b.r.play] }} />{SHORT[b.r.play]}</td><td>{tfName(b.r.tf)}</td><td><i className="gd-dot" style={{ background: b.dir === 1 ? BUY_COL : SELL_COL }} />{b.dir === 1 ? "buy" : "sell"}</td>
            <td>{when(t, utc)}</td><td>{b.e?.toFixed(2) ?? "—"}</td><td>{(b.stopMin ?? b.stop)?.toFixed(2) ?? "—"}{b.m5 ? <small className="gd-sub"> M5 close</small> : null}</td><td>{b.t1?.toFixed(2) ?? "—"}{b.hit ? <small className="gd-sub"> hit</small> : null}</td><td>{lots(b.lot)}{b.f ? <small className="gd-sub"> · {lots(b.openLot)} open</small> : null}</td>
            <td className={b.f ? tone(part(b)) : ""}>{b.f ? sg0(part(b)) : "—"}</td><td className={v == null ? "" : tone(v)}>{v == null ? "—" : sg0(v)}</td><td className={w == null ? "" : tone(w)}><b>{w == null ? "—" : sg0(w)}</b></td></tr>; })}</tbody></table></div>
      <div className="gd-phone gd-tcards">{shown.map((b) => { const t = Date.parse(b.r.rl!.t0), v = pl(b), w = tot(b);
        return <div key={b.r.tk ?? b.r.key} className="gd-tcard"><div><p><i className="gd-sq" style={{ background: PLAY_COL[b.r.play] }} /><b>{SHORT[b.r.play]} {tfName(b.r.tf)}</b> · <i className="gd-dot" style={{ background: b.dir === 1 ? BUY_COL : SELL_COL }} />{b.dir === 1 ? "buy" : "sell"} · lot {lots(b.lot)}</p>
          <p className="gd-sub">{when(t, utc)} · entry {b.e?.toFixed(2) ?? "—"} · stop {(b.stopMin ?? b.stop)?.toFixed(2) ?? "—"}{b.f ? ` · part closed ${sg0(part(b))} · open ${v == null ? "—" : sg0(v)}` : ""}</p></div><b className={w == null ? "" : tone(w)}>{w == null ? "—" : sg0(w)}</b></div>; })}</div>
      {rows.length > 8 && <button type="button" className="gd-more" onClick={() => setAll(!all)}>{all ? "Show the best 8" : `Show all ${rows.length}`}</button>}
    </>}
  </Card>;
}

function ClosedBars({ closed, utc }: { closed: CT[]; utc: boolean }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hv, setHv] = useState<number | null>(null);
  if (!closed.length) return <div ref={ref}><p className="gd-empty">No trade closed today yet.</p></div>;
  const H = 150, P = 4, mx = Math.max(1, ...closed.map((t) => Math.abs(t.v))), lo = Math.min(0, ...closed.map((t) => t.v)), hi = Math.max(0, ...closed.map((t) => t.v));
  const bw = (W - 2 * P) / closed.length, Y = (v: number) => P + ((hi - v) / ((hi - lo) || mx)) * (H - 2 * P), t = hv == null ? null : closed[hv];
  return <div ref={ref}>
    <p className="gd-caption">{t ? <><i className="gd-sq" style={{ background: PLAY_COL[t.play] }} />{SHORT[t.play]} {tfName(t.tf)} {t.dir === 1 ? "buy" : "sell"} · closed {when(t.x, utc)} · lot {lots(t.lot)} · <b className={tone(t.v)}>{sg0(t.v)}</b></>
      : <>{closed.length} trades · {closed.filter((x) => x.won).length} won · total <b className={tone(closed.reduce((a, x) => a + x.v, 0))}>{sg0(closed.reduce((a, x) => a + x.v, 0))}</b> · hover or tap a bar</>}</p>
    <svg width={W} height={H} role="img" aria-label="Today's closed trades in the order they closed" onPointerLeave={() => setHv(null)}>
      <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} className="gd-zero" />
      {closed.map((c, i) => { const y0 = Y(0), y1 = Y(c.v), w = Math.max(1, bw - (bw > 4 ? 2 : 0));
        return <g key={i} onPointerEnter={() => setHv(i)} onClick={() => setHv(i)}><rect x={P + i * bw} y={P} width={bw} height={H - 2 * P} fill="transparent" />
          <rect x={P + i * bw} y={Math.min(y0, y1)} width={w} height={Math.max(1, Math.abs(y1 - y0))} rx={w > 6 ? 2 : 0} className={c.v >= 0 ? "gd-bar-pos" : "gd-bar-neg"} opacity={hv == null || hv === i ? 1 : 0.55} /></g>; })}
    </svg>
  </div>;
}
