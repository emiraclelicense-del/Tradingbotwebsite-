"use client";
// Golden Dashboard, section A "Today, live" (18 Dec design): the first thing on the page, read again every minute.
import { useEffect, useId, useMemo, useState } from "react";
import { COST, swNames, type LiveBar, type OpenBook } from "../golden-demos/engine";
import { dayLine, rowParts, todayData, todayResults, todayTiles, type Day, type DayPt, type TodayResults } from "./data";
import GoldChart, { type Candle, type Mark } from "./gold-chart";
import LiveChart, { type LiveNow } from "./live-chart";
import type { JudgeData } from "../judge/types";
import type { Five } from "../judge/types5";
import { BUY_COL, PLAY_COL, PRODUCTS, SELL_COL, SHORT, oneName, type CT, type Filters, type Prod, type Product } from "./model";
import { setPctAcct } from "./ui-text";
import { Card, CsvButton, csvDownload, dayP, hmP, hmU, lots, sg0, tfName, tone, usd0, useWidth, when } from "./ui";

const leadNum = (s: string) => { const m = /^-?\d+(\.\d+)?/.exec((s ?? "").trim()); return m ? Number(m[0]) : null; };

const SHOW_UNDER = false;
export default function Today({ f, prods, live, candles, readAt, dots, utc, d0, loading, onPx, dayChart, judge = null, five = null }: { judge?: JudgeData | null; five?: Five | null; f: Filters; prods: Partial<Record<Product, Prod>>; live: LiveBar[]; candles: Candle[]; readAt: number; dots: { e: number; dot: string }[]; utc: boolean; d0: number; loading: boolean; onPx?: (ms: number, px: number | null) => void; dayChart?: React.ReactNode }) {
  // each product today (the same figures as the connector's golden_dashboard tool)
  const days = useMemo(() => todayData(prods, f, live, d0), [prods, f, live, d0]);
  const D = days[f.product], p = prods[f.product];
  const pts = useMemo(() => (D ? dayLine(D) : []), [D]);
  const R = useMemo(() => (D && p ? todayResults(D, p, f, pts) : null), [D, p, f, pts]);
  // the one price minute of every figure below (the header shows it: "updated 18:29 PKT")
  const pxT = !loading && D?.bk.pxT ? Date.parse(D.bk.pxT) : 0;
  const pxNow = !loading && D ? D.bk.px : null;
  useEffect(() => { onPx?.(pxT, pxNow); }, [pxT, pxNow, onPx]);
  const [topAt, setTopAt] = useState<HTMLDivElement | null>(null);
  if (loading) return <><p className="gd-empty">Reading today&apos;s trades and the latest gold prices…</p>{dayChart}</>;
  if (!D || !p || !R) return <><p className="gd-empty">No data.</p>{dayChart}</>;
  const bk = D.bk;
  const T = todayTiles(D), { open, stops, tgt, rowStops } = T;
  const hm = (t: number) => `${utc ? hmU(t) : hmP(t)} ${utc ? "UTC" : "PKT"}`;

  // 1. the boxes at the top. 29 Dec (user): the 4 boxes and the 7 under the live chart said the same twice; now one row here, with
  // the price of every second (LiveChart draws it into the place below); in the chart's full screen the panel stays under the chart
  const amt = (v: number) => <b className={tone(Math.round(v))}>{money(v)}</b>;
  const top = ({ openNow, total, hi, n, buy, sell, closed, full, part, stops, tgt }: LiveNow) => <>
    <Box label="Open now" v={openNow} notes={[`${n} open · ${lots(buy + sell)} lots`]}
      tip={`The part of the open trades still running, after the cost of its own lots, at the price now (at the last 1-minute close when no price of the second comes${bk.pxT ? `: ${bk.px?.toFixed(2)}, ${hmP(Date.parse(bk.pxT))} PKT` : ""})`} />
    <Box label="Closed today" v={closed} notes={[`${T.fullN + full} fully closed`, `${T.partN + part} part-closed`]}
      tip={`Everything taken off since the start of the trading day (17:00 New York): the trades closed in full (${D.won} won · ${D.lost} lost) ${sg0(T.fullUsd)}, by their exit time, and the parts of the open trades closed at their first target (Golden Map exit Run / Split half, Guard 30 %) ${sg0(T.partUsd)}, each after its own share of the $17 cost`} />
    <Box label="Today's total" v={total} notes={[<span key="h">high so far {amt(hi)}</span>]} tip="Closed today + open now: the day if every open trade closed at the price now" />
    <Box label="Fall from the high" v={total - hi} notes={["from the day's best minute"]} tip="Today's total now, less its highest minute of the day" />
    <Box label="Lots, net" v={0} text={lots(buy - sell).replace("-", "−")} notes={[`buy ${lots(buy)} · sell ${lots(sell)}`]} tip="The lots still open: buys less sells" />
    <Box label="At the stops" v={closed + stops} notes={n ? [<span key="s">open trades {amt(stops)}</span>, bk.m5n ? "at least; can be more" : "at the stops"] : ["no open trade"]}
      tip={`The day if every open trade hits its stop: closed today + the part still running at the stops. ${bk.m5n} of the open trades have a stop that acts on an M5 close, so they can end beyond it. At the row stops: ${usd0(rowStops)}.${bk.noStop ? ` ${bk.noStop} trades have no stop on the row.` : ""}`} />
    <Box label="At the targets" v={closed + tgt} notes={n ? [<span key="t">open trades {amt(tgt)}</span>, "at the first targets"] : ["no open trade"]}
      tip={`The day if every open trade reaches its first target: closed today + the part still running at the first targets, after the cost of its own lots.${bk.noTgt ? ` ${bk.noTgt} trades have no first target (at the price now).` : ""}`} />
  </>;

  return <div className="gd-sec">
    <div ref={setTopAt} className="gd-strip5 gd-strip4 gd-strip7" />

    {/* 22 Dec, items 10-11: the live chart with live trade monitoring, higher up, full screen with the whole-day line under it */}
    <Card title="Live chart" sub="drag, pinch or wheel to move and zoom (older candles come by themselves, back to 1 September 2026); drag the price or time scale to stretch; double-click the price scale for the automatic fit · PKT times · tap a trade below to see it on the chart" cls="gd-big">
      <LiveChart view={JSON.stringify(f)} judge={judge} five={five} product={f.product} candles={candles} readAt={readAt} bk={bk} adj={D.adj} keepQ={!!p.g.quarter?.now?.keep} closed={D.closed} marks={marksOf(D, p, d0, f)} notOn={notOnOf(D, p)} skipped={skippedOf(p, d0)} dots={dots} whole={pts} tiles={T} high={R.high?.whole ?? null} topAt={topAt} top={top}
        under={<div className="gd-live-under"><h4>Whole day, minute by minute</h4><DayLine pts={pts} utc={utc} /></div>} />
    </Card>

    {/* 23 Dec (user): the older chart, the stops-to-targets bar and the open trades table are hidden for now (the live chart above
        has them); SHOW_UNDER brings them back */}
    {SHOW_UNDER && <>
    {/* 22 Dec: what is happening now first. 2. gold today with our trades (the live chart) */}
    <Card title="Gold today with our trades" sub="▲ buy / ▼ sell entry in the side colour · ● closed: green profit, red loss, grey zero · ◐ half closed at the first target · open trades: entry, stop and first target dashed">
      <GoldChart candles={candles} px={bk.px} startMs={d0} dots={dots} marks={marksOf(D, p, d0, f)} />
    </Card>

    {/* 3. stops to first targets, then the open trades */}
    <Card title="Stops to first targets" sub="the open trades: all at their stops, now, all at their first targets" cls="gd-big">
      <RangeBar lo={stops} now={open} hi={tgt} closed={T.closed} none={bk.n === 0} />
    </Card>
    <OpenTable bk={bk} adj={D.adj} utc={utc} tier={p.tier} />
    </>}

    {/* 4. 28 Dec (team note, Part 2): the one day chart, in place of the whole-day line, the open profit and the closed-only card */}
    {dayChart}
    <Card title="Today's closed trades" sub="In the order they closed; green = profit, red = loss"><ClosedBars closed={D.closed} utc={utc} /></Card>

    {/* 5. today's results, by play, skipped today */}
    <TodayCard R={R} f={f} hm={hm} />

    {/* 6. the products (24 Dec: four, with Golden Breakout) */}
    <div className="gd-prod3">
      {PRODUCTS.map(([k, name]) => { const d = days[k], q = prods[k]; setPctAcct(q?.plan?.acct ?? 0);   // 24 Dec: each card in % of its own account
        const sub = k === "grid" ? "every trade at the lot used" : k === "signals" ? "every signal at its tier lot" : k === "breakout" ? "$500 at the first stop" : "its own lots · not compared with the Grid";
        if (!d || !q) return <div key={k} className="gd-pcard"><b className="gd-pcard-t">{name}</b><small className="gd-sub">{sub}</small><p className="gd-empty">Working out…</p></div>;
        const b = d.bk, t = todayTiles(d);
        return <div key={k} className={`gd-pcard ${k === f.product ? "gd-on" : ""}`}><b className="gd-pcard-t">{name}</b><small className="gd-sub">{sub}</small>
          <KV l="Closed today" v={t.closed} n={`${t.fullN} fully closed · ${t.partN} part-closed`} />
          <KV l="Open now" v={b.n ? t.open : 0} n={`${b.n} open · ${lots(b.lots.t)} lots`} />
          <KV l="At the stops" v={b.n ? t.stops : 0} />
          <KV l="At first targets" v={b.n ? t.tgt : 0} />
          {k === "signals" && (b.rows.length === 0 ? <small className="gd-sub">No signal open now.</small> : <div className="gd-mini">{b.rows.map((x) => <p key={x.r.tk ?? x.r.key}>
            <i className="gd-sq" style={{ background: PLAY_COL[x.r.play] }} />{SHORT[x.r.play]} {tfName(x.r.tf)} {x.r.side.toLowerCase()} · {q.tier.get(x.r.tk ?? x.r.key)} · lot {lots(x.lot)} · sent {when(Date.parse(x.r.rl!.t0), utc)}</p>)}</div>)}
        </div>; })}{(() => { setPctAcct(prods[f.product]?.plan?.acct ?? 0); return null; })()}
    </div>

    {/* 7. lots open */}
    <Card title="Lots open" sub={`by play and side · ${bk.hitN} of ${bk.n} trades past the first target`}><LotsBox bk={bk} /></Card>
  </div>;
}

// one of the boxes at the top: profit green, loss red, zero in the text colour as $0 (text: shown in place of the dollars)
function Box({ label, v, text, notes, cls = "", tip }: { label: string; v: number; text?: string; notes: React.ReactNode[]; cls?: string; tip?: string }) {
  // 28 Dec: the % of the account smaller beside the dollars (one size for both ran out of the box), under them when the box is narrow
  const t = text ?? money(v), k = t.indexOf(" ("), usd = k < 0 ? t : t.slice(0, k), pct = k < 0 ? "" : t.slice(k + 1);
  return <div className={`gd-sbox ${cls}`} title={tip}><span className="gd-sl">{label}</span><span className={`gd-sv ${tone(Math.round(v))}`}><span>{usd}</span>{pct ? <span className="gd-sv-p">{pct}</span> : null}</span>{notes.map((n, i) => <span key={i} className="gd-sn">{n}</span>)}</div>;
}
// $0 for zero (no sign), otherwise signed
const money = (v: number) => (Math.round(v) === 0 ? "$0" : sg0(v));
// one row of a product card: label left, number right, the small note under the number
function KV({ l, v, n }: { l: string; v: number; n?: string }) {
  return <div className="gd-kv"><span className="gd-kv-l">{l}</span><b className={`gd-kv-v ${tone(Math.round(v))}`}>{money(v)}</b>{n && <small className="gd-kv-n">{n}</small>}</div>;
}

function TodayCard({ R, f, hm }: { R: TodayResults; f: Filters; hm: (t: number) => string }) {
  const F = ({ l, v, cls = "", n }: { l: string; v: React.ReactNode; cls?: string; n?: string }) => <div><span className="gd-f9l">{l}</span><span className={`gd-f9v ${cls}`}>{v}</span>{n && <span className="gd-f9n">{n}</span>}</div>;
  const S = R.skip;
  return <section className="gd-card gd-big gd-todayc">
    <div className="gd-ttl-row"><h3>Today&apos;s results</h3><small className="gd-sub">trades entered today · {f.cost ? "after $17 a lot" : "before cost"}</small></div>
    <div className="gd-fig9">
      <F l="Trades today" v={R.trades} /><F l="Closed" v={R.closed} /><F l="Open" v={R.open} />
      <F l="Won" v={R.won} cls={R.won ? "gd-pos" : ""} /><F l="Lost" v={R.lost} cls={R.lost ? "gd-neg" : ""} /><F l="Win rate" v={R.winRate == null ? "—" : `${(R.winRate * 100).toFixed(1)}%`} />
      <F l="Biggest loss" v={R.biggest < 0 ? usd0(R.biggest) : "none"} cls={R.biggest < 0 ? "gd-neg" : ""} />
      <F l="Day's low" v={R.low ? money(R.low.whole) : "—"} cls={R.low ? tone(Math.round(R.low.whole)) : ""} n={R.low ? `${hm(R.low.t)} · below zero ${R.belowMin} min` : undefined} />
      <F l="Day's high" v={R.high ? money(R.high.whole) : "—"} cls={R.high ? tone(Math.round(R.high.whole)) : ""} n={R.high ? `${hm(R.high.t)} · now ${money(R.now)}` : undefined} />
    </div>
    <div className="gd-sec-t">By play</div>
    <div className="gd-play4">{R.plays.map((x) => <div key={x.k} className={x.n ? "" : "gd-mute"}><span>{SHORT[x.k]}</span><b className={x.closed ? tone(Math.round(x.usd)) : ""}>{x.n} · {x.closed ? money(x.usd) : "—"}</b></div>)}</div>
    <div className="gd-sec-t">Skipped today <small className="gd-sub">at {oneName(f.product)}, {f.cost ? "after cost" : "before cost"}</small></div>
    <div className="gd-fig9 gd-fig3">
      <F l="Skipped" v={S.n} n={`${S.running} still running`} />
      <F l="Would have won" v={money(S.wonUsd)} cls={S.wonUsd ? "gd-pos" : ""} n={`${S.wonN} trades`} />
      <F l="Would have lost" v={money(S.lostUsd)} cls={S.lostUsd ? "gd-neg" : ""} n={`${S.lostN} trades`} />
    </div>
    <div className={`gd-band ${S.saved < 0 ? "gd-band-bad" : ""}`}><b>{S.saved < 0 ? "The skips cost" : "The skips saved"}</b><span className={tone(Math.round(S.saved))}>{money(S.saved)}</span>
      <small>{S.why.length ? `most skipped: ${S.why.slice(0, 3).map(([k, n]) => `${k} ${n}`).join(" · ")}` : "nothing skipped today"}</small></div>
  </section>;
}

// the small line under Closed today: the trades closed in full and the parts closed of the trades still open
function ClosedLine({ T }: { T: ReturnType<typeof todayTiles> }) {
  return <>{T.fullN} fully closed {sg0(T.fullUsd)}{T.partN ? <> · {T.partN} part-closed {sg0(T.partUsd)}</> : null}</>;
}

// the chart's markers: the open trades and the trades entered today that closed
// the rows of today a switch held back (not taken, with the switch's name), for the live chart's marks
// 30 Dec: for a trade that is open in the demo account only: closed on the page, left out by it (the reason) or hidden by a filter
function notOnOf(D: Day, p: Prod) {
  const m = new Map<string, string>(), key = (k: string) => k.replace(/\|/g, " ");
  for (const r of p.rows) m.set(key(r.tk ?? r.key), r.rl && !r.rl.inR && r.rl.marks.length ? r.rl.marks[0] : "hidden");
  for (const [k, why] of p.plan?.skip ?? []) m.set(key(k), why);
  for (const t of D.closed) if (!t.q) m.set(key(t.r.tk ?? t.r.key), "closed");
  return m;
}
function skippedOf(p: Prod, d0: number) {
  const out: { t0: number; dir: number; e: number; text: string }[] = [];
  for (const r of p.rows) { if (!r.rl || r.rl.inR || !r.rl.marks.length) continue; const t0 = Date.parse(r.rl.t0), e = leadNum(r.entry); if (!(t0 >= d0) || e == null) continue;
    out.push({ t0, dir: r.side.toLowerCase() === "buy" ? 1 : -1, e, text: r.rl.marks[0] }); }
  return out;
}
function marksOf(D: Day, p: Prod, d0: number, f: Filters): Mark[] {
  const out: Mark[] = [];
  // open: the entry, and the half closed at the first target (Run / Split half, Guard 30 %) once the target is hit
  for (const b of D.bk.rows) if (b.e != null) { const id = `${b.r.tk ?? b.r.key}${b.q ? "|q" : b.kp ? "|k" : ""}`, ht = b.hitT ? Date.parse(b.hitT) : NaN;
    out.push({ id: `o|${id}`, play: b.r.play, tf: b.r.tf, dir: b.dir, t0: Date.parse(b.r.rl!.t0), e: b.e, open: true, won: null, stop: b.stopMin ?? b.stop, t1: b.t1, lot: b.lot, v: b.pl == null ? null : b.banked + b.pl + (b.kp ? 0 : D.adj * b.lot), tier: p.tier.get(b.r.tk ?? b.r.key), sw: swNames(b.r),
      x: null, xpx: null, half: b.f > 0 && b.hit && b.t1 != null && Number.isFinite(ht) ? { t: ht, px: b.t1 } : null }); }
  // closed today: the entry (if it was today) and the exit at its exit time and price (the Golden Map exit's own point when chosen)
  for (const t of D.closed) { const e = leadNum(t.r.entry); if (e == null) continue;
    const xp = t.q && t.kp ? t.kp.px : t.q && t.r.q ? t.r.q.px : f.exit === "map" ? t.r.mx?.px : f.exit === "run" || f.exit === "split" ? t.r.xp?.run?.px : f.exit === "strike" ? t.r.xp?.strike?.px : t.r.xp?.guard?.px;
    out.push({ id: `c|${t.r.tk ?? t.r.key}${t.q ? (t.kp ? "|k" : "|q") : ""}`, play: t.play, tf: t.tf, dir: t.dir, t0: t.t0, e, open: false, won: t.won, stop: leadNum(t.r.stop), t1: t.r.xp?.t1?.px ?? null, lot: t.lot, v: t.v, tier: t.tier, sw: swNames(t.r),
      x: t.x, xpx: xp ?? null, half: null, before: t.t0 < d0 }); }
  return out;
}

// today minute by minute, closed today + open, under the full-screen live chart. 21 Dec: one line, green
// above zero and red below (the same path clipped under the zero line), y labels on the left, dashed zero, the high and the low marked
function DayLine({ pts, utc }: { pts: DayPt[]; utc: boolean }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hv, setHv] = useState<number | null>(null);
  const cid = useId().replace(/:/g, "");
  if (pts.length < 2) return <div ref={ref}><p className="gd-empty">No trade today yet.</p></div>;
  const hm = (t: number) => (utc ? hmU(t) : hmP(t)), zone = utc ? " UTC" : " PKT", ph = W <= 640;
  const H = ph ? 230 : 300, L = ph ? 36 : 52, R = 14, T = 24, B = ph ? 34 : 40, fs = ph ? 10 : 11;
  const vs = pts.map((x) => x.whole), mn = Math.min(...vs), mx = Math.max(...vs), lo = Math.min(0, mn), hi = Math.max(0, mx), sp = hi - lo || 1;
  const X = (n: number) => L + (n / (pts.length - 1)) * (W - L - R), Y = (v: number) => T + (1 - (v - lo) / sp) * (H - T - B);
  const k = hv ?? pts.length - 1, pt = pts[k], nT = ph ? 4 : 7, iLo = vs.indexOf(mn), iHi = vs.indexOf(mx), y0 = Y(0);
  // 21 Dec (item 6): two colours only, green above zero and red below; a stretch flat at zero is grey #8A9692 (it is in
  // neither coloured path, so the two never overlap there)
  const at0 = (v: number) => Math.abs(v) < 0.5, P = (n: number) => `${X(n).toFixed(1)},${Y(pts[n].whole).toFixed(1)}`;
  let d = "", dz = "", pen = -1;
  for (let n = 1; n < pts.length; n++) { const flat = at0(pts[n - 1].whole) && at0(pts[n].whole);
    if (flat) dz += `M${P(n - 1)} L${P(n)} `; else { d += pen === n - 1 ? `L${P(n)} ` : `M${P(n - 1)} L${P(n)} `; pen = n; } }
  const ticks = niceTicks(lo, hi);
  const anchor = (i: number) => (i > pts.length * 0.75 ? "end" : i < pts.length * 0.25 ? "start" : "middle");
  return <div ref={ref}>
    <p className="gd-caption" style={{ visibility: hv == null ? "hidden" : "visible" }}>{when(pt.t, utc)}{zone} · <b className={tone(Math.round(pt.whole))}>{money(pt.whole)}</b> · closed by then <b className={tone(Math.round(pt.whole - pt.open))}>{money(pt.whole - pt.open)}</b> · open <b className={tone(Math.round(pt.open))}>{money(pt.open)}</b></p>
    <svg width={W} height={H} className="gd-dayc" role="img" aria-label={`The whole day minute by minute: high ${sg0(mx)} at ${hm(pts[iHi].t)}, low ${sg0(mn)} at ${hm(pts[iLo].t)}`}
      onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setHv(Math.max(0, Math.min(pts.length - 1, Math.round(((e.clientX - b.left - L) / (W - L - R)) * (pts.length - 1))))); }} onPointerLeave={() => setHv(null)}>
      <defs><clipPath id={cid}><rect x={0} y={y0} width={W} height={H} /></clipPath><clipPath id={`${cid}a`}><rect x={0} y={0} width={W} height={y0} /></clipPath></defs>
      {ticks.map((v) => <text key={v} x={L - 6} y={Y(v) + 4} textAnchor="end" fontSize={fs} className="gd-axis">{v === 0 ? "0" : kfmt(v)}</text>)}
      <line x1={L} x2={W - R} y1={y0} y2={y0} className="gd-zero-d" />
      <path d={d} fill="none" className="gd-pl-pos" strokeWidth={2} clipPath={`url(#${cid}a)`} />
      <path d={d} fill="none" className="gd-pl-neg" strokeWidth={2} clipPath={`url(#${cid})`} />
      {dz && <path d={dz} fill="none" stroke="#8A9692" strokeWidth={2} />}
      {Array.from({ length: nT }, (_, j) => { const n = Math.round((j / (nT - 1)) * (pts.length - 1));
        return <text key={j} x={X(n)} y={H - 4} fontSize={fs} className="gd-axis" textAnchor={j === 0 ? "start" : j === nT - 1 ? "end" : "middle"}>{hm(pts[n].t)}</text>; })}
      {mx > 0 && <><circle cx={X(iHi)} cy={Y(mx)} r={4} className="gd-f-pos" />
        <text x={X(iHi)} y={Math.max(12, Y(mx) - 9)} fontSize={fs + 1} fontWeight={700} className="gd-lbl" textAnchor={anchor(iHi)}>high {sg0(mx)} · {hm(pts[iHi].t)}</text></>}
      {mn < 0 && <><circle cx={X(iLo)} cy={Y(mn)} r={4} className="gd-f-neg" />
        <text x={X(iLo)} y={Math.min(H - B + 12, Y(mn) + 17)} fontSize={fs + 1} fontWeight={700} className="gd-lbl" textAnchor={anchor(iLo)}>low {sg0(mn)} · {hm(pts[iLo].t)}</text></>}
      {hv != null && <><line x1={X(k)} x2={X(k)} y1={T} y2={H - B} className="gd-cross" /><circle cx={X(k)} cy={Y(pt.whole)} r={4} className="gd-dotm" /></>}
    </svg>
  </div>;
}
// three ticks above zero (and below when the day went under), rounded to a thousand when they can be
function niceTicks(lo: number, hi: number) {
  const out = [0], step = (hi - lo) / 3.4;
  if (step <= 0) return out;
  const r = step >= 3000 ? 1000 : step >= 300 ? 100 : 10;
  for (let v = step; v <= hi + 1e-6; v += step) out.push(Math.round(v / r) * r);
  for (let v = -step; v >= lo - 1e-6; v -= step) out.push(Math.round(v / r) * r);
  return [...new Set(out)];
}
const kfmt = (v: number) => (Math.abs(v) >= 1000 ? `${v < 0 ? "−" : ""}${Math.round(Math.abs(v) / 1000)}k` : `${v < 0 ? "−" : ""}${Math.round(Math.abs(v))}`);

// 21 Dec: the red share = |at the stops| / (|at the stops| + at the targets); the black mark = now on the way from
// the stops to the targets; under it the three values, each with the day then (closed today + that value)
function RangeBar({ lo, now, hi, closed, none }: { lo: number; now: number; hi: number; closed: number; none: boolean }) {
  if (none) return <p className="gd-empty">No open trade right now.</p>;
  const neg = Math.max(0, -lo), pos = Math.max(0, hi), red = neg + pos ? (neg / (neg + pos)) * 100 : 50;
  const at = hi - lo ? Math.max(0, Math.min(100, ((now - lo) / (hi - lo)) * 100)) : 50;
  const Lab = ({ l, v, al }: { l: string; v: number; al: string }) => <div className={`gd-rb-l ${al}`}><span className="gd-rb-k">{l}</span><b className={tone(Math.round(v))}>{money(v)}</b><small>day {money(closed + v)}</small></div>;
  return <div className="gd-rb" role="img" aria-label={`At the stops ${money(lo)}, now ${money(now)}, at the first targets ${money(hi)}`}>
    <div className="gd-rb-bar"><span className="gd-rb-neg" style={{ width: `${red}%` }} /><span className="gd-rb-pos" /></div>
    <div className="gd-rb-mk"><i style={{ left: `${at}%` }} title={`now ${money(now)}`} /></div>
    <div className="gd-rb-labs"><Lab l="At the stops" v={lo} al="" /><Lab l="Now" v={now} al="gd-c" /><Lab l="At first targets" v={hi} al="gd-r" /></div>
  </div>;
}

function LotsBox({ bk }: { bk: OpenBook }) {
  const mx = Math.max(0.01, ...bk.lots.play, bk.lots.buy, bk.lots.sell);
  const row = (key: string, name: string, col: string, v: number, n: number) => <div key={key} className="gd-hbar"><span><i className="gd-sq" style={{ background: col }} />{name}</span>
    <span className="gd-hbar-track"><i style={{ width: `${(v / mx) * 100}%`, background: col }} /></span><b>{lots(v)}</b><small>{n}</small></div>;
  return <div className="gd-lots">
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
  const csv = () => csvDownload("open-trades", ["play", "chart", "side", "tier", "opened_pkt", "opened_utc", "entry", "stop", "first_target", "lot", "lot_still_open", "part_closed_usd", "open_usd", "trade_usd", "past_first_target", "quarter_kept", "one_more_day"],
    rows.map((b) => { const t = Date.parse(b.r.rl!.t0); return [SHORT[b.r.play], tfName(b.r.tf), b.r.side.toLowerCase(), tier.get(b.r.tk ?? b.r.key) ?? "", `${dayP(t)} ${hmP(t)}`, new Date(t).toISOString().slice(0, 16).replace("T", " "), b.e, b.stopMin ?? b.stop, b.t1, lots(b.lot), lots(b.openLot), part(b).toFixed(2), pl(b)?.toFixed(2) ?? "", tot(b)?.toFixed(2) ?? "", b.hit ? "yes" : "no", b.q ? "yes" : "", b.kp ? "yes" : ""]; }));
  return <Card title={`Open trades: ${bk.n}`} sub="Best first, at the last 1-minute close; past the first target, its part there is closed (in Closed today, after its share of the $17 cost) and only the rest is open" right={bk.n ? <CsvButton onClick={csv} /> : null}>
    {bk.n === 0 ? <p className="gd-empty">No open trade right now.</p> : <>
      <div className="gd-table-wrap gd-desk"><table className="gd-table"><thead><tr><th>Play</th><th>Chart</th><th>Side</th><th>Opened</th><th>Entry</th><th>Stop</th><th>First target</th><th>Lot</th><th>Part closed</th><th>Open</th><th>Trade</th></tr></thead>
        <tbody>{shown.map((b) => { const t = Date.parse(b.r.rl!.t0), v = pl(b), w = tot(b);
          return <tr key={`${b.r.tk ?? b.r.key}${b.q ? "|q" : b.kp ? "|k" : ""}`}><td><i className="gd-sq" style={{ background: PLAY_COL[b.r.play] }} />{SHORT[b.r.play]}{b.q ? <small className="gd-sub"> quarter kept</small> : b.kp ? <small className="gd-sub"> one more day, from 16:45</small> : null}</td><td>{tfName(b.r.tf)}</td><td><i className="gd-dot" style={{ background: b.dir === 1 ? BUY_COL : SELL_COL }} />{b.dir === 1 ? "buy" : "sell"}</td>
            <td>{when(t, utc)}</td><td>{b.e?.toFixed(2) ?? "—"}</td><td>{(b.stopMin ?? b.stop)?.toFixed(2) ?? "—"}{b.m5 ? <small className="gd-sub"> M5 close</small> : null}</td><td>{b.t1?.toFixed(2) ?? "—"}{b.hit && !b.kp ? <small className="gd-sub"> hit</small> : null}</td><td>{lots(b.lot)}{b.f ? <small className="gd-sub"> · {lots(b.openLot)} open</small> : null}</td>
            <td className={b.f ? tone(part(b)) : ""}>{b.f ? sg0(part(b)) : "—"}</td><td className={v == null ? "" : tone(v)}>{v == null ? "—" : sg0(v)}</td><td className={w == null ? "" : tone(w)}><b>{w == null ? "—" : sg0(w)}</b></td></tr>; })}</tbody></table></div>
      <div className="gd-phone gd-tcards">{shown.map((b) => { const t = Date.parse(b.r.rl!.t0), v = pl(b), w = tot(b);
        return <div key={`${b.r.tk ?? b.r.key}${b.q ? "|q" : b.kp ? "|k" : ""}`} className="gd-tcard"><div><p><i className="gd-sq" style={{ background: PLAY_COL[b.r.play] }} /><b>{SHORT[b.r.play]} {tfName(b.r.tf)}</b> · <i className="gd-dot" style={{ background: b.dir === 1 ? BUY_COL : SELL_COL }} />{b.dir === 1 ? "buy" : "sell"} · lot {lots(b.lot)}{b.q ? " · quarter kept" : b.kp ? " · one more day, from 16:45" : ""}</p>
          <p className="gd-sub">{when(t, utc)} · entry {b.e?.toFixed(2) ?? "—"} · stop {(b.stopMin ?? b.stop)?.toFixed(2) ?? "—"}{b.f ? ` · part closed ${sg0(part(b))} · open ${v == null ? "—" : sg0(v)}` : ""}</p></div><b className={w == null ? "" : tone(w)}>{w == null ? "—" : sg0(w)}</b></div>; })}</div>
      {rows.length > 8 && <button type="button" className="gd-more" onClick={() => setAll(!all)}>{all ? "Show the best 8" : `Show all ${rows.length}`}</button>}
    </>}
  </Card>;
}

function ClosedBars({ closed, utc }: { closed: CT[]; utc: boolean }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hv, setHv] = useState<number | null>(null);
  if (!closed.length) return <div ref={ref}><p className="gd-empty">No trade closed today yet.</p></div>;
  const own = closed.filter((x) => !x.q), wonT = own.filter((x) => x.won), wonN = wonT.length, lostN = own.length - wonN;   // (a quarter that closed today of an earlier trade: its bar and money, not a trade of today)
  const wonUsd = closed.reduce((a, x) => a + (x.won ? x.v : 0), 0), total = closed.reduce((a, x) => a + x.v, 0), lostUsd = total - wonUsd;
  const H = 150, P = 4, mx = Math.max(1, ...closed.map((t) => Math.abs(t.v))), lo = Math.min(0, ...closed.map((t) => t.v)), hi = Math.max(0, ...closed.map((t) => t.v));
  const bw = (W - 2 * P) / closed.length, Y = (v: number) => P + ((hi - v) / ((hi - lo) || mx)) * (H - 2 * P), t = hv == null ? null : closed[hv];
  return <div ref={ref}>
    {/* 22 Dec: the 4 figures (label left, number right; one column on phones), one small line, then the bars */}
    <div className="gd-fig9 gd-fig4">
      <div><span className="gd-f9l">Won</span><span className={`gd-f9v ${wonN ? "gd-pos" : ""}`}>{wonN} · {money(wonUsd)}</span></div>
      <div><span className="gd-f9l">Lost</span><span className={`gd-f9v ${lostN ? "gd-neg" : ""}`}>{lostN} · {money(lostUsd)}</span></div>
      <div><span className="gd-f9l">Win rate</span><span className="gd-f9v">{(own.length ? wonN / own.length * 100 : 0).toFixed(1)}%</span></div>
      <div><span className="gd-f9l">Total</span><span className={`gd-f9v ${tone(Math.round(total))}`}>{own.length} trades · {money(total)}</span></div>
    </div>
    <p className="gd-caption">{t ? <><i className="gd-sq" style={{ background: PLAY_COL[t.play] }} />{SHORT[t.play]} {tfName(t.tf)} {t.dir === 1 ? "buy" : "sell"}{t.q ? (t.kp ? " (its extra day)" : " (its quarter)") : ""} · closed {when(t.x, utc)} · lot {lots(t.lot)} · <b className={tone(t.v)}>{sg0(t.v)}</b></>
      : <>{wonN ? <>average win <b className="gd-pos">{money(wonUsd / wonN)}</b></> : "no win"} · {lostN ? <>average loss <b className="gd-neg">{money(lostUsd / lostN)}</b></> : "no loss"} · hover or tap a bar</>}</p>
    <svg width={W} height={H} role="img" aria-label="Today's closed trades in the order they closed" onPointerLeave={() => setHv(null)}>
      <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} className="gd-zero" />
      {closed.map((c, i) => { const y0 = Y(0), y1 = Y(c.v), w = Math.max(1, bw - (bw > 4 ? 2 : 0));
        return <g key={i} onPointerEnter={() => setHv(i)} onClick={() => setHv(i)}><rect x={P + i * bw} y={P} width={bw} height={H - 2 * P} fill="transparent" />
          <rect x={P + i * bw} y={Math.min(y0, y1)} width={w} height={Math.max(1, Math.abs(y1 - y0))} rx={w > 6 ? 2 : 0} className={c.v >= 0 ? "gd-bar-pos" : "gd-bar-neg"} opacity={hv == null || hv === i ? 1 : 0.55} /></g>; })}
    </svg>
  </div>;
}
