"use client";
// Golden Dashboard, Results "The day minute by minute, for any day" (23 Dec): pick a trading day (calendar or the arrows)
// and see the chosen product's day at its own lots, after cost, Golden Map exit: the whole day (closed + open marked at the
// 1-minute close) and the closed profit, the lots open (buy / sell) with every entry and exit, the session lines and the
// High-impact USD releases; the day's figures beside the chart and the five trades that lost most during the biggest drop.
import { useId, useMemo, useState } from "react";
import type { GoldenData } from "../golden-demos/engine";
import { dayLines, dayMinute, daysOf, type DayMinute } from "./day-minute";
import { BUY_COL, PLAY_COL, SELL_COL, SHORT, type Filters, type Prod } from "./model";
import { Card, hmP, hmU, lots, sg0, tfName, tone, useWidth } from "./ui";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dname = (d: string) => { const x = new Date(`${d}T12:00:00Z`); return `${WD[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
const money = (v: number) => (Math.round(v) === 0 ? "$0" : sg0(v));
const kfmt = (v: number) => (Math.abs(v) >= 1000 ? `${v < 0 ? "−" : ""}${+(Math.abs(v) / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}k` : `${v < 0 ? "−" : ""}${Math.round(Math.abs(v))}`);
const mins = (n: number) => (n >= 60 ? `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, "0")} min` : `${n} min`);
function ticks(lo: number, hi: number) {
  const sp = hi - lo; if (sp <= 0) return [0];
  const raw = sp / 4, p10 = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map((x) => x * p10).find((x) => x >= raw) ?? raw;
  const out: number[] = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(Math.round(v)); return out;
}

export default function DayMinuteCard({ f, p, four, utc, high, period }: { f: Filters; p: Prod; four: GoldenData["four"]; utc: boolean; high: number[] | null; period: { from: number; to: number } }) {
  const days = useMemo(() => daysOf(p, f), [p, f]);
  const [pick, setPick] = useState<string | null>(null);
  // the day shown: the one picked, else the last day of the chosen period with a trade (else the last day with a trade)
  const auto = useMemo(() => { const inP = days.filter((d) => { const t = Date.parse(`${d}T12:00:00Z`); return t >= period.from - 86400000 && t < period.to + 86400000; }); return inP[inP.length - 1] ?? days[days.length - 1] ?? null; }, [days, period.from, period.to]);
  const day = pick ?? auto;
  const D = useMemo(() => (day ? dayMinute(p, f, day, four) : null), [p, f, day, four]);
  const i = day ? days.indexOf(day) : -1;
  const prev = i > 0 ? days[i - 1] : i < 0 && day ? [...days].reverse().find((d) => d < day) ?? null : null;
  const next = i >= 0 && i < days.length - 1 ? days[i + 1] : i < 0 && day ? days.find((d) => d > day) ?? null : null;
  const zone = utc ? "UTC" : "PKT", hm = (t: number) => (utc ? hmU(t) : hmP(t));
  const picker = <div className="gd-dm-pick">
    <button type="button" className="gd-dm-arrow" disabled={!prev} onClick={() => prev && setPick(prev)} aria-label="The trading day before" title={prev ? dname(prev) : undefined}>‹</button>
    <input type="date" className="gd-dm-date" value={day ?? ""} min={days[0]} max={days[days.length - 1]} onChange={(e) => e.target.value && setPick(e.target.value)} aria-label="Trading day" />
    <button type="button" className="gd-dm-arrow" disabled={!next} onClick={() => next && setPick(next)} aria-label="The next trading day" title={next ? dname(next) : undefined}>›</button>
    {pick && pick !== auto && <button type="button" className="gd-dm-reset" onClick={() => setPick(null)}>Last day</button>}
  </div>;
  return <Card title="The day minute by minute" right={picker}
    sub={<>{day ? dname(day) : "—"} · the trading day 17:00 to 17:00 New York ({D ? `${hm(D.d0)} to ${hm(D.d0 + 86400000)} ${zone}` : ""}) · the trades entered that day at the lot used, after cost, Golden Map exit; open trades marked at the 1-minute close</>}>
    {!D || !D.n ? <p className="gd-empty">No closed trade on {day ? dname(day) : "this day"} with these filters{days.length ? "; use the arrows for a day with trades" : ""}.</p>
      : <DayView D={D} lines={dayLines(D.d0, D.d1, high)} hm={hm} zone={zone} />}
  </Card>;
}

function DayView({ D, lines, hm, zone }: { D: DayMinute; lines: ReturnType<typeof dayLines>; hm: (t: number) => string; zone: string }) {
  const [ref, W] = useWidth<HTMLDivElement>(700);
  const [hv, setHv] = useState<number | null>(null);
  const cid = useId().replace(/:/g, "");
  const pts = D.pts, n = pts.length, ph = W <= 640;
  const H = ph ? 240 : 320, L = ph ? 40 : 54, R = 12, T = 26, B = 22, fs = ph ? 10 : 11, LH = ph ? 86 : 104, LT = 8, LB = 24;
  const vs = pts.flatMap((x) => [x.whole, x.closed]), lo0 = Math.min(0, ...vs), hi0 = Math.max(0, ...vs), pad = (hi0 - lo0 || 1) * 0.08, lo = lo0 - pad, hi = hi0 + pad;
  const span = Math.max(86400000, D.d1 - D.d0), X = (t: number) => L + ((t - D.d0) / span) * (W - L - R), Y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B), y0 = Y(0);
  const path = (k: "whole" | "closed") => pts.map((x, j) => `${j ? "L" : "M"}${X(x.t).toFixed(1)},${Y(x[k]).toFixed(1)}`).join("");
  const dW = path("whole"), area = `${dW}L${X(pts[n - 1].t).toFixed(1)},${y0.toFixed(1)}L${X(pts[0].t).toFixed(1)},${y0.toFixed(1)}Z`;
  const at = (t: number) => pts[Math.max(0, Math.min(n - 1, Math.round((t - D.d0) / 60000)))];
  // the lots chart: buy up, sell down, one scale
  const lm = Math.max(0.01, ...pts.map((x) => Math.max(x.buy, x.sell))), ym = LT + (LH - LT - LB) / 2, LY = (v: number) => ym - (v / lm) * ((LH - LT - LB) / 2);
  const lp = (k: "buy" | "sell", s: number) => `${pts.map((x, j) => `${j ? "L" : "M"}${X(x.t).toFixed(1)},${LY(s * x[k]).toFixed(1)}`).join("")}L${X(pts[n - 1].t).toFixed(1)},${ym}L${X(pts[0].t).toFixed(1)},${ym}Z`;
  // the risk chart (23 Dec, base lot note item 6): 0 at the top, the highest risk of the day at the foot
  const rm = Math.min(-1, ...pts.map((x) => x.risk)), RY = (v: number) => LT + (v / rm) * (LH - LT - LB);
  const rp = `${pts.map((x, j) => `${j ? "L" : "M"}${X(x.t).toFixed(1)},${RY(Math.min(0, x.risk)).toFixed(1)}`).join("")}`, ra = `${rp}L${X(pts[n - 1].t).toFixed(1)},${LT}L${X(pts[0].t).toFixed(1)},${LT}Z`;
  const hp = hv == null ? null : pts[hv];
  const move = (e: React.PointerEvent<SVGSVGElement>) => { const b = e.currentTarget.getBoundingClientRect(), t = D.d0 + ((e.clientX - b.left - L) / (W - L - R)) * span; setHv(Math.max(0, Math.min(n - 1, Math.round((t - D.d0) / 60000)))); };
  const anchor = (t: number) => { const x = X(t); return x > W * 0.78 ? "end" : x < W * 0.22 ? "start" : "middle"; };
  const end = pts[n - 1], dA = at(D.drop.from), dB = at(D.drop.to);
  const stepH = ph ? 6 : 3, nT = Math.floor(span / 3600000 / stepH) + 1, tks = Array.from({ length: nT }, (_, j) => D.d0 + j * stepH * 3600000);
  const LAB = { asia: "Asia", london: "London", ny: "New York", news: "USD" } as const;
  const vl = (y1: number, y2: number, lab: boolean) => lines.map((l, j) => <g key={j}><line x1={X(l.t)} x2={X(l.t)} y1={y1} y2={y2} className={l.k === "news" ? "gd-dm-news" : "gd-dm-sess"}><title>{`${l.k === "news" ? "High-impact USD release" : LAB[l.k]} ${hm(l.t)} ${zone}`}</title></line>
    {lab && <text x={X(l.t) + 3} y={l.k === "news" ? 20 : 10} fontSize={fs - 1} className={l.k === "news" ? "gd-dm-news-t" : "gd-axis"}>{LAB[l.k]}</text>}</g>);
  return <div className="gd-dm">
    <div ref={ref} className="gd-dm-chart">
      <p className="gd-caption" style={{ visibility: hp ? "visible" : "hidden" }}>{hp ? <>{hm(hp.t)} {zone} · day <b className={tone(Math.round(hp.whole))}>{money(hp.whole)}</b> · closed <b className={tone(Math.round(hp.closed))}>{money(hp.closed)}</b> · open <b className={tone(Math.round(hp.whole - hp.closed))}>{money(hp.whole - hp.closed)}</b> · lots buy {lots(hp.buy)} · sell {lots(hp.sell)} · risk at stops <b className={tone(Math.round(hp.risk))}>{money(hp.risk)}</b></> : "·"}</p>
      <svg width={W} height={H} className="gd-dayc" role="img" onPointerMove={move} onPointerLeave={() => setHv(null)}
        aria-label={`The day minute by minute: end ${money(end.whole)}, high ${money(D.hi.v)} at ${hm(D.hi.t)}, low ${money(D.lo.v)} at ${hm(D.lo.t)}, biggest drop ${money(D.drop.v)} from ${hm(D.drop.from)} to ${hm(D.drop.to)} ${zone}`}>
        <defs><clipPath id={`${cid}u`}><rect x={0} y={0} width={W} height={Math.max(0, y0)} /></clipPath><clipPath id={`${cid}d`}><rect x={0} y={y0} width={W} height={Math.max(0, H - y0)} /></clipPath></defs>
        {ticks(lo0, hi0).map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="gd-dm-grid" /><text x={L - 6} y={Y(v) + 4} textAnchor="end" fontSize={fs} className="gd-axis">{v === 0 ? "0" : kfmt(v)}</text></g>)}
        {vl(T - 4, H - B, true)}
        <path d={area} className="gd-dm-up" clipPath={`url(#${cid}u)`} />
        <path d={area} className="gd-dm-dn" clipPath={`url(#${cid}d)`} />
        <line x1={L} x2={W - R} y1={y0} y2={y0} className="gd-zero-d" />
        <path d={path("closed")} fill="none" className="gd-dm-closed" strokeWidth={1.25} />
        <path d={dW} fill="none" className="gd-pl-pos" strokeWidth={2} clipPath={`url(#${cid}u)`} />
        <path d={dW} fill="none" className="gd-pl-neg" strokeWidth={2} clipPath={`url(#${cid}d)`} />
        {D.drop.v < 0 && <g className="gd-dm-drop"><line x1={X(dA.t)} y1={Y(dA.whole)} x2={X(dB.t)} y2={Y(dB.whole)} /><circle cx={X(dA.t)} cy={Y(dA.whole)} r={3.5} /><circle cx={X(dB.t)} cy={Y(dB.whole)} r={3.5} />
          <text x={(X(dA.t) + X(dB.t)) / 2 + 8} y={(Y(dA.whole) + Y(dB.whole)) / 2} fontSize={fs} fontWeight={700} className="gd-lbl gd-halo" textAnchor={X((dA.t + dB.t) / 2) > W * 0.7 ? "end" : "start"}>drop {money(D.drop.v)}{ph ? "" : <> · {hm(D.drop.from)}→{hm(D.drop.to)}</>}</text></g>}
        {D.hi.v > 0 && <><circle cx={X(D.hi.t)} cy={Y(D.hi.v)} r={4} className="gd-f-pos gd-ring2" /><text x={X(D.hi.t)} y={Math.max(T + 6, Y(D.hi.v) - 8)} fontSize={fs + 1} fontWeight={700} className="gd-lbl gd-halo" textAnchor={anchor(D.hi.t)}>high {money(D.hi.v)} · {hm(D.hi.t)}</text></>}
        {D.lo.v < 0 && <><circle cx={X(D.lo.t)} cy={Y(D.lo.v)} r={4} className="gd-f-neg gd-ring2" /><text x={X(D.lo.t)} y={Math.min(H - B - 2, Y(D.lo.v) + 16)} fontSize={fs + 1} fontWeight={700} className="gd-lbl gd-halo" textAnchor={anchor(D.lo.t)}>low {money(D.lo.v)} · {hm(D.lo.t)}</text></>}
        <circle cx={X(end.t)} cy={Y(end.whole)} r={4} className="gd-dotm" />
        <text x={X(end.t) - 6} y={Y(end.whole) + (end.whole >= 0 ? -8 : 16)} fontSize={fs + 1} fontWeight={700} className="gd-lbl gd-halo" textAnchor="end">end {money(end.whole)}</text>
        {hp && <><line x1={X(hp.t)} x2={X(hp.t)} y1={T} y2={H - B} className="gd-cross" /><circle cx={X(hp.t)} cy={Y(hp.whole)} r={4} className="gd-dotm" /></>}
      </svg>
      <div className="gd-dm-legend"><span><i className="gd-dm-k-whole" />the day: closed + open</span><span><i className="gd-dm-k-closed" />closed only</span><span><i className="gd-dm-k-sess" />Asia 05:00 · London 13:00 · New York 18:30 PKT</span><span><i className="gd-dm-k-news" />High-impact USD release</span></div>
      <p className="gd-dm-lh">Lots open, minute by minute <span style={{ color: BUY_COL }}>■ buy (up)</span> <span style={{ color: SELL_COL }}>■ sell (down)</span> · ● entry · ○ exit</p>
      <svg width={W} height={LH} className="gd-dayc" role="img" aria-label={`Lots open: most ${lots(D.most.lots)} at ${hm(D.most.t)} ${zone}`} onPointerMove={move} onPointerLeave={() => setHv(null)}>
        {vl(LT, LH - LB, false)}
        <path d={lp("buy", 1)} fill={BUY_COL} fillOpacity={0.35} stroke={BUY_COL} strokeWidth={1.25} />
        <path d={lp("sell", -1)} fill={SELL_COL} fillOpacity={0.35} stroke={SELL_COL} strokeWidth={1.25} />
        <line x1={L} x2={W - R} y1={ym} y2={ym} className="gd-zero-d" />
        <text x={L - 6} y={LT + 8} textAnchor="end" fontSize={fs} className="gd-axis">{lots(lm)}</text><text x={L - 6} y={ym - 4} textAnchor="end" fontSize={fs} className="gd-axis">buy</text>
        <text x={L - 6} y={ym + 12} textAnchor="end" fontSize={fs} className="gd-axis">sell</text><text x={L - 6} y={LH - LB} textAnchor="end" fontSize={fs} className="gd-axis">{lots(lm)}</text>
        {D.marks.map((m, j) => { const x = at(m.t), y = LY(m.buy ? x.buy : -x.sell);
          return <circle key={j} cx={X(m.t)} cy={m.entry ? y : ym + (m.buy ? -3 : 3)} r={2.6} className={m.entry ? "gd-dm-in" : "gd-dm-out"} style={{ ["--c" as string]: m.buy ? BUY_COL : SELL_COL }} />; })}
        {tks.map((t, j) => <text key={j} x={X(t)} y={LH - 6} fontSize={fs} className="gd-axis" textAnchor={j === 0 ? "start" : j === nT - 1 ? "end" : "middle"}>{hm(t)}</text>)}
        {hp && <line x1={X(hp.t)} x2={X(hp.t)} y1={LT} y2={LH - LB} className="gd-cross" />}
      </svg>
      <p className="gd-dm-lh">Risk at stops, minute by minute: the money lost if every open trade hit its stop at that minute (emergency stop where a trade has one) · highest {money(D.risk.v)}{D.risk.v < 0 ? ` at ${hm(D.risk.t)} ${zone}` : ""}</p>
      <svg width={W} height={LH} className="gd-dayc" role="img" aria-label={`Risk at stops: highest ${money(D.risk.v)} at ${hm(D.risk.t)} ${zone}`} onPointerMove={move} onPointerLeave={() => setHv(null)}>
        {vl(LT, LH - LB, false)}
        <path d={ra} className="gd-dm-dn" />
        <path d={rp} fill="none" className="gd-pl-neg" strokeWidth={1.5} />
        <line x1={L} x2={W - R} y1={LT} y2={LT} className="gd-zero-d" />
        <text x={L - 6} y={LT + 8} textAnchor="end" fontSize={fs} className="gd-axis">0</text><text x={L - 6} y={LH - LB} textAnchor="end" fontSize={fs} className="gd-axis">{kfmt(rm)}</text>
        {D.risk.v < 0 && <circle cx={X(D.risk.t)} cy={RY(D.risk.v)} r={3.5} className="gd-f-neg gd-ring2" />}
        {tks.map((t, j) => <text key={j} x={X(t)} y={LH - 6} fontSize={fs} className="gd-axis" textAnchor={j === 0 ? "start" : j === nT - 1 ? "end" : "middle"}>{hm(t)}</text>)}
        {hp && <><line x1={X(hp.t)} x2={X(hp.t)} y1={LT} y2={LH - LB} className="gd-cross" /><circle cx={X(hp.t)} cy={RY(Math.min(0, hp.risk))} r={3} className="gd-dotm" /></>}
      </svg>
      {D.noStop > 0 && <p className="gd-sub">{D.noStop} trade{D.noStop === 1 ? "" : "s"} without a stop not counted in the risk.</p>}
      {!D.priced && <p className="gd-sub">Some minutes have no 1-minute candle: the open trades are held at the last close there.</p>}
    </div>
    <aside className="gd-dm-figs">
      <dl>
        <div><dt>The day&apos;s result</dt><dd className={tone(Math.round(D.result))}>{money(D.result)}</dd><small>{D.n} trade{D.n === 1 ? "" : "s"}</small></div>
        <div><dt>Highest point</dt><dd className={tone(Math.round(D.hi.v))}>{money(D.hi.v)}</dd><small>{D.hi.v > 0 ? `${hm(D.hi.t)} ${zone}` : "never above zero"}</small></div>
        <div><dt>Lowest point</dt><dd className={tone(Math.round(D.lo.v))}>{money(D.lo.v)}</dd><small>{D.lo.v < 0 ? `${hm(D.lo.t)} ${zone}` : "never below zero"}</small></div>
        <div><dt>Biggest drop from a high</dt><dd className={tone(Math.round(D.drop.v))}>{money(D.drop.v)}</dd><small>{D.drop.v < 0 ? `${hm(D.drop.from)} → ${hm(D.drop.to)} ${zone} (from ${money(D.drop.hi)})` : "none"}</small></div>
        <div><dt>Below zero</dt><dd>{mins(D.below)}</dd><small>above zero {mins(D.above)}</small></div>
        <div><dt>Highest risk at stops</dt><dd className={tone(Math.round(D.risk.v))}>{money(D.risk.v)}</dd><small>{D.risk.v < 0 ? `${hm(D.risk.t)} ${zone} · ${D.risk.n} open · −${Math.abs(D.risk.v / 1000).toFixed(2)}% of $100,000` : "—"}</small></div>
        <div><dt>Most lots open at once</dt><dd>{lots(D.most.lots)}</dd><small>{D.most.lots > 0 ? `${hm(D.most.t)} ${zone} · buy ${lots(D.most.buy)} · sell ${lots(D.most.sell)}` : "—"}</small></div>
      </dl>
      <h4>The five trades that lost most in the biggest drop</h4>
      {D.losers.length ? <div className="gd-table-wrap"><table className="gd-table gd-dm-tbl"><thead><tr><th>Entry</th><th>Play · chart</th><th>Side</th><th>Lot</th><th title="What the trade lost from the high to the low of the drop">In drop</th><th>Result</th></tr></thead>
        <tbody>{D.losers.map(({ c, usd }) => <tr key={c.r.tk ?? c.r.key}><td>{hm(c.t0)}</td><td><i className="gd-sq" style={{ background: PLAY_COL[c.play] }} />{SHORT[c.play]} {tfName(c.tf)}</td><td>{c.dir === 1 ? "Buy" : "Sell"}</td><td>{lots(c.lot)}</td><td className="gd-neg">{money(usd)}</td><td className={tone(Math.round(c.v))}>{money(c.v)}</td></tr>)}</tbody></table></div>
        : <p className="gd-sub">{D.drop.v < 0 ? "No trade lost in the drop on its own." : "The day had no drop from a high."}</p>}
    </aside>
  </div>;
}
