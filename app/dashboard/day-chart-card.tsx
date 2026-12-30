"use client";
// Golden Dashboard, "The day, minute by minute" (28 Dec team note, Part 2): the one day chart in place of the three before. The main
// line = closed + open of every trade, green above zero and red below; closed only and open only to switch on and off; under it on
// the same clock the lots open (buys up, sells down) and the risk at the stops; the figures on top, all figures at the minute
// touched, the slider, and any trading day since 26 Oct 2026 (arrows, date). The numbers: day-chart.ts.
import { useEffect, useId, useMemo, useState } from "react";
import type { GoldenData, LiveBar } from "../golden-demos/engine";
import { dayChart, type DayChartData, type DcPt } from "./day-chart";
import { EXITS, PLAY_COL, SHORT, type Filters, type Prod } from "./model";
import { hmP, hmU, lots, tfName, tone, useWidth } from "./ui";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dname = (d: string) => { const x = new Date(`${d}T12:00:00Z`); return `${WD[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
const usd = (v: number) => { const r = Math.round(Math.abs(v)); return r === 0 ? "$0" : `${v < 0 ? "−" : "+"}$${r.toLocaleString("en-US")}`; };
const kf = (v: number) => { const a = Math.abs(v), s = v < 0 ? "−" : ""; return a >= 1000 ? `${s}${+(a / 1000).toFixed(1)}k` : `${s}${Math.round(a)}`; };
// a text with a shorter form on a phone
const WN = ({ w, n }: { w: string; n: string }) => <><span className="gd-dc-w">{w}</span><span className="gd-dc-n">{n}</span></>;
const T = (v: number) => tone(Math.round(v)), NO_LIVE: LiveBar[] = [];
const count = (b: number, s: number) => [b ? `${b} buy${b === 1 ? "" : "s"}` : "", s ? `${s} sell${s === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
function ticks(lo: number, hi: number) {
  const raw = (hi - lo) / 5; if (!(raw > 0)) return [0];
  const p = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 5, 10].map((x) => x * p).find((x) => x >= raw) ?? raw, out: number[] = [];
  for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(Math.round(v)); return out;
}

export default function DayChartCard({ f, name, data, live, utc, days, prodOf, onDay, lotsNote, showLosers = false }: { onDay?: (day: string) => void; f: Filters; name: string; data: Pick<GoldenData, "four" | "bo">; live: LiveBar[]; utc: boolean; days: string[]; prodOf: (day: string) => Prod | undefined; lotsNote?: string; showLosers?: boolean }) {
  const [pick, setPick] = useState<string | null>(null);
  const last = days[days.length - 1] ?? null, day = pick && days.includes(pick) ? pick : last, i = day ? days.indexOf(day) : -1;
  useEffect(() => { if (day) onDay?.(day); }, [day, onDay]);
  const p = day ? prodOf(day) : undefined, lv = day === last ? live : NO_LIVE;
  const D = useMemo(() => (p && day ? dayChart(p, f, day, data, lv) : null), [p, f, day, data, lv]);
  // a date without trading (weekend, holiday) goes to the trading day before it
  const toDate = (v: string) => { if (!v) return; const d = [...days].reverse().find((x) => x <= v) ?? days[0]; if (d) setPick(d === last ? null : d); };
  const go = (d: string | undefined) => { if (d) setPick(d === last ? null : d); };
  return <section className="gd-card gd-big gd-dc">
    <header className="gd-dc-h"><div><h3>The day, minute by minute</h3>
      <p>{name}, all trades, open ones included, {f.cost ? "after $17 a lot" : "before cost"}{f.exit !== "map" ? `, ${EXITS.find((e) => e[0] === f.exit)![1]} exit` : ""}{lotsNote ? `, ${lotsNote}` : ""}. Times in {utc ? "UTC" : "PKT"}.</p></div>
      <div className="gd-dc-pick">
        <button type="button" disabled={i <= 0} onClick={() => go(days[i - 1])} aria-label="The trading day before">‹</button>
        <label><span>{day ? dname(day) : "—"}</span><input type="date" aria-label="Trading day" value={day ?? ""} min={days[0]} max={last ?? undefined} onChange={(e) => toDate(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* the browser opens it itself */ } }} /></label>
        <button type="button" disabled={i < 0 || i >= days.length - 1} onClick={() => go(days[i + 1])} aria-label="The next trading day">›</button>
      </div></header>
    {!D ? <p className="gd-empty">Working out…</p> : D.pts.length < 2 ? <p className="gd-empty">No gold price yet on {day ? dname(day) : "this day"}.</p>
      : <View key={day} D={D} acct={p?.plan?.acct ?? 0} utc={utc} showLosers={showLosers} />}
  </section>;
}

type Show = { closed: boolean; open: boolean; lots: boolean; risk: boolean };
function View({ D, acct, utc, showLosers }: { D: DayChartData; acct: number; utc: boolean; showLosers: boolean }) {
  const pts = D.pts, n = pts.length, end = pts[n - 1];
  const [show, setShow] = useState<Show>({ closed: true, open: false, lots: true, risk: true });
  const [whole, setWhole] = useState(false);
  const [sel, setSel] = useState<number | null>(null);   // the minute chosen (slider, touch); null = the last one, it moves on with the day
  const [hv, setHv] = useState<number | null>(null);     // the minute under the mouse
  const k = Math.min(n - 1, hv ?? sel ?? n - 1), at = pts[k], hm = (t: number) => (utc ? hmU(t) : hmP(t));
  const pct = (v: number) => (acct > 0 && Math.round(v) !== 0 ? <span className="gd-dc-pct"> ({v > 0 ? "+" : "−"}{Math.abs((v / acct) * 100).toFixed(2)}%)</span> : null);
  const nT = D.won + D.lost, back = Math.min(0, end.whole - D.hi.v), run = D.running;
  const tile = (l: React.ReactNode, v: number, note: React.ReactNode, tip?: string) => <div title={tip}><span>{l}</span><b className={T(v)}>{usd(v)}{pct(v)}</b><small>{note}</small></div>;
  const chip = (l: string, v: React.ReactNode, cls: string, key?: keyof Show, sides?: [string, string]) => { const body = <><span><i className={cls} />{l}</span><b>{v}</b>{sides && <small><span>buys {sides[0]}</span><span>sells {sides[1]}</span></small>}</>;
    return key ? <button type="button" className={show[key] ? "on" : ""} aria-pressed={show[key]} onClick={() => setShow((o) => ({ ...o, [key]: !o[key] }))} title={`${show[key] ? "Hide" : "Show"} ${l.toLowerCase()}`}>{body}</button> : <div className="gd-dc-fix">{body}</div>; };
  return <>
    <div className="gd-dc-tiles">
      {tile(run ? "Result now" : "Result at the end", end.whole, <WN w="closed and open together" n="closed + open" />)}
      {tile(run ? "Closed today" : "Closed", end.closed, nT ? <>won {D.won} / lost {D.lost}<span className="gd-dc-pct">, win rate {((D.won / nT) * 100).toFixed(1)}%</span></> : "no trade closed", "The trades closed in full by their exit time, and the parts closed at the first target, each after its own share of the cost")}
      {tile(run ? "Open now" : "Open at the end", end.open, end.n ? `${count(D.buyN, D.sellN)}, ${lots(end.buy + end.sell)} lots` : "no open trade", "Only the parts still running, after the cost of their own lots")}
      {tile("If all stops are hit", end.risk, end.n ? <><WN w="day would end at " n="day at " /><span className="gd-dc-nb">{usd(end.closed + end.risk)}</span></> : "no open trade", "The parts still running if each one hits the stop it has now, after cost. A stop that acts on an M5 close can end beyond it")}
      {tile("Highest point", D.hi.v, `at ${hm(D.hi.t)}`)}
      {tile("Lowest point", D.lo.v, `at ${hm(D.lo.t)}`)}
      {tile("Biggest drop", D.drop.v, D.drop.v < 0 ? `${hm(D.drop.from)} to ${hm(D.drop.to)}` : "none")}
      {tile(<WN w="Given back from the high" n="Given back" />, back, D.hi.v > 0 && back < 0 ? `${Math.round((-back / D.hi.v) * 100)}% of the high` : "nothing")}
    </div>
    <div className="gd-dc-chips" aria-live="off">
      <div className="gd-dc-now"><span>{k < n - 1 ? "At" : run ? "Now" : "End"}</span><b>{hm(at.t)}</b></div>
      {chip("Result", <em className={T(at.whole)}>{usd(at.whole)}</em>, "res")}
      {chip("Closed", <em className={T(at.closed)}>{usd(at.closed)}</em>, "clo", "closed")}
      {chip("Open", <em className={T(at.open)}>{usd(at.open)}</em>, "ope", "open", [usd(at.ob), usd(at.os)])}
      {chip("Lots", <>{lots(at.buy + at.sell)}<span className="gd-dc-pct"> in {at.n} trade{at.n === 1 ? "" : "s"}</span></>, "lot", "lots", [lots(at.buy), lots(at.sell)])}
      {chip("Risk", <em className={T(at.risk)}>{usd(at.risk)}</em>, "rsk", "risk")}
    </div>
    <Plot D={D} show={show} whole={whole} k={k} hm={hm} onHover={setHv} onPick={setSel} />
    <div className="gd-dc-foot">
      <label><span>Any minute</span><input type="range" min={0} max={n - 1} value={sel ?? n - 1} aria-valuetext={hm(at.t)} onChange={(e) => { const v = Number(e.target.value); setHv(null); setSel(v >= n - 1 ? null : v); }} /></label>
      {run && <div><button type="button" className={whole ? "" : "on"} aria-pressed={!whole} onClick={() => setWhole(false)}>So far</button><button type="button" className={whole ? "on" : ""} aria-pressed={whole} onClick={() => setWhole(true)}>Whole day</button></div>}
    </div>
    {D.noStop > 0 && <p className="gd-sub">{D.noStop} trade{D.noStop === 1 ? " has" : "s have"} no stop on the row and {D.noStop === 1 ? "is" : "are"} not in the risk.</p>}
    {showLosers && D.losers.length > 0 && <div className="gd-dc-los"><h4>The five trades that lost most in the biggest drop</h4><div className="gd-table-wrap"><table className="gd-table"><thead><tr><th>Entry</th><th>Play · chart</th><th>Side</th><th>Lot</th><th>In the drop</th><th>Result</th></tr></thead>
      <tbody>{D.losers.map((x) => <tr key={x.r.tk ?? x.r.key}><td>{hm(x.t0)}</td><td><i className="gd-sq" style={{ background: PLAY_COL[x.r.play] }} />{SHORT[x.r.play]} {tfName(x.r.tf)}</td><td>{x.dir === 1 ? "buy" : "sell"}</td><td>{lots(x.lot)}</td><td className="gd-neg">{usd(x.usd)}</td><td className={x.v == null ? "" : T(x.v)}>{x.v == null ? "open" : usd(x.v)}</td></tr>)}</tbody></table></div></div>}
  </>;
}

// the three charts on one clock, one drawing
function Plot({ D, show, whole, k, hm, onHover, onPick }: { D: DayChartData; show: Show; whole: boolean; k: number; hm: (t: number) => string; onHover: (i: number | null) => void; onPick: (i: number | null) => void }) {
  const [ref, W] = useWidth<HTMLDivElement>(700);
  const id = useId().replace(/:/g, ""), pts = D.pts, n = pts.length, ph = W <= 560, H1 = 3600000;
  const G = useMemo(() => {
    const L = ph ? 40 : 52, R = ph ? 8 : 12, fs = ph ? 10.5 : 12, t0 = Math.floor(pts[0].t / H1) * H1, t1 = Math.max(t0 + H1, whole ? D.d1 : pts[n - 1].t);
    const X = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
    let lo = 0, hi = 0; for (const x of pts) { lo = Math.min(lo, x.whole, show.closed ? x.closed : 0, show.open ? x.open : 0); hi = Math.max(hi, x.whole, show.closed ? x.closed : 0, show.open ? x.open : 0); }
    if (hi - lo < 10) hi = lo + 10;
    // main: the session names on top, a free strip under the lines for the size of the biggest drop
    const a0 = ph ? 34 : 38, aH = ph ? 200 : 270, a1 = a0 + aH, strip = 28, Y = (v: number) => a0 + (1 - (v - lo) / (hi - lo)) * aH, y0 = Y(0);
    let y = a1 + strip; const P = (v: number) => v.toFixed(1);
    const line = (g: (x: DcPt) => number, F: (v: number) => number) => pts.map((x, i) => `${i ? "L" : "M"}${P(X(x.t))},${P(F(g(x)))}`).join("");
    const step = (g: (x: DcPt) => number, F: (v: number) => number) => { let v = g(pts[0]), s = `M${P(X(pts[0].t))},${P(F(v))}`; for (let i = 1; i < n; i++) { const z = g(pts[i]); if (z !== v) { s += `H${P(X(pts[i].t))}V${P(F(z))}`; v = z; } } return `${s}H${P(X(pts[n - 1].t))}`; };
    const close = (s: string, base: number) => `${s}V${P(base)}H${P(X(pts[0].t))}Z`;
    let lot: null | { t: number; y0: number; b: string; s: string; end: number } = null, rsk: null | { t: number; y0: number; r: string; end: number; min: number } = null;
    if (show.lots) { const mb = Math.max(...pts.map((x) => x.buy)), ms = Math.max(...pts.map((x) => x.sell)), h = ph ? 54 : 66, t = y + 26, sc = h / Math.max(0.01, mb + ms), b0 = t + 12 + mb * sc;
      lot = { t, y0: b0, b: mb > 0 ? step((x) => x.buy, (v) => b0 - v * sc) : "", s: ms > 0 ? step((x) => x.sell, (v) => b0 + v * sc) : "", end: t + 12 + h }; y = lot.end; }
    if (show.risk) { const min = Math.min(-1, D.risk.v), h = ph ? 58 : 72, t = y + 28, b0 = t + 12; rsk = { t, y0: b0, r: step((x) => Math.min(0, x.risk), (v) => b0 + (v / min) * h), end: b0 + h, min }; y = rsk.end; }
    const hrs = (t1 - t0) / H1, st = [1, 2, 3, 4, 6].find((q) => ((W - L - R) / hrs) * q >= (ph ? 58 : 62)) ?? 6, tk: number[] = []; for (let t = t0; t <= t1; t += H1) if (((t + 5 * H1) / H1) % st === 0) tk.push(t);
    const ses = ([[0, "Asia"], [8, "London"], [13.5, "New York"]] as const).flatMap(([h, l]) => { const o: { t: number; l: string }[] = []; for (let d = Math.floor(t0 / 86400000) * 86400000; d < t1; d += 86400000) { const t = d + h * H1; if (t >= t0 && t <= t1) o.push({ t, l }); } return o; });
    const w = line((x) => x.whole, Y);
    return { L, R, fs, t0, t1, X, Y, y0, a0, a1, strip, bot: y, H: y + 24, w, area: close(w, y0), c: show.closed ? step((x) => x.closed, Y) : "", o: show.open ? line((x) => x.open, Y) : "", lot, rsk, tk, ses, yt: ticks(lo, hi) };
  }, [pts, n, W, ph, show, whole, D.d1, D.risk.v, H1]);
  const { L, R, fs, X, Y, y0 } = G, at = pts[k];
  const idx = (e: React.PointerEvent) => { const b = e.currentTarget.getBoundingClientRect(), t = G.t0 + ((e.clientX - b.left - L) / (W - L - R)) * (G.t1 - G.t0); return Math.max(0, Math.min(n - 1, Math.round((t - pts[0].t) / 60000))); };
  const move = (e: React.PointerEvent) => { if (e.pointerType === "mouse") onHover(idx(e)); else if (e.isPrimary) { const v = idx(e); onPick(v >= n - 1 ? null : v); } };
  // the high's label before it, the low's after it (the size of the drop stands left of its end), the other side when there is no room
  const side = (t: number, w: number, left: boolean) => ((left ? X(t) - w - 10 > L : X(t) + w + 10 > W - R) ? { x: X(t) - 8, textAnchor: "end" as const } : { x: X(t) + 8, textAnchor: "start" as const });
  const dx0 = X(D.drop.from), dx1 = X(D.drop.to), dw = 7 * usd(D.drop.v).length, dEnd = dx1 - 4 - dw > L, hi = `High ${usd(D.hi.v)}${ph ? "" : ` at ${hm(D.hi.t)}`}`, lo = `Low ${usd(D.lo.v)}${ph ? "" : ` at ${hm(D.lo.t)}`}`;
  return <div ref={ref} className="gd-dc-plot">
    <svg width={W} height={G.H} role="img" onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => { if (e.pointerType === "mouse") onHover(null); }}
      aria-label={`The day minute by minute: ${usd(pts[n - 1].whole)} at ${hm(pts[n - 1].t)}, high ${usd(D.hi.v)} at ${hm(D.hi.t)}, low ${usd(D.lo.v)} at ${hm(D.lo.t)}, biggest drop ${usd(D.drop.v)} from ${hm(D.drop.from)} to ${hm(D.drop.to)}`}>
      <defs><clipPath id={`${id}u`}><rect x={0} y={0} width={W} height={Math.max(0, y0 - 1)} /></clipPath><clipPath id={`${id}d`}><rect x={0} y={y0 + 1} width={W} height={G.H} /></clipPath></defs>
      {D.drop.v < 0 && <rect x={dx0} width={Math.max(1, dx1 - dx0)} y={G.a0 - 8} height={G.a1 - G.a0 + 8 + G.strip} className="gd-dc-band" />}
      {G.yt.map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className={v === 0 ? "gd-dc-zero" : "gd-dm-grid"} /><text x={L - 7} y={Y(v) + 4} textAnchor="end" fontSize={fs} className="gd-axis">{kf(v)}</text></g>)}
      {G.ses.map((s) => <g key={s.t}><line x1={X(s.t)} x2={X(s.t)} y1={G.a0 - 16} y2={G.bot} className="gd-dc-ses" /><text x={X(s.t) + (X(s.t) > W - 60 ? -4 : 4)} y={12} textAnchor={X(s.t) > W - 60 ? "end" : "start"} fontSize={fs} className="gd-axis">{s.l}</text></g>)}
      <path d={G.area} className="gd-dm-up" clipPath={`url(#${id}u)`} /><path d={G.area} className="gd-dm-dn" clipPath={`url(#${id}d)`} />
      {G.c && <path d={G.c} className="gd-dc-clo" />}{G.o && <path d={G.o} className="gd-dc-ope" />}
      <path d={G.w} fill="none" strokeWidth={ph ? 1.6 : 2} strokeLinejoin="round" className="gd-pl-pos" clipPath={`url(#${id}u)`} /><path d={G.w} fill="none" strokeWidth={ph ? 1.6 : 2} strokeLinejoin="round" className="gd-pl-neg" clipPath={`url(#${id}d)`} />
      {D.drop.v < 0 && <text x={dEnd ? dx1 - 4 : dx0 + 4} y={G.a1 + G.strip - 6} textAnchor={dEnd ? "end" : "start"} fontSize={fs} fontWeight={700} className="gd-dc-dropt gd-halo">{usd(D.drop.v)}</text>}
      {D.hi.v > 0 && <><circle cx={X(D.hi.t)} cy={Y(D.hi.v)} r={4} className="gd-f-pos gd-ring2" /><text {...side(D.hi.t, 6.6 * hi.length, true)} y={Y(D.hi.v) - 2} fontSize={fs} fontWeight={700} className="gd-lbl gd-halo">{hi}</text></>}
      {D.lo.v < 0 && <><circle cx={X(D.lo.t)} cy={Y(D.lo.v)} r={4} className="gd-f-neg gd-ring2" /><text {...side(D.lo.t, 6.6 * lo.length, false)} y={Y(D.lo.v) + 3} fontSize={fs} fontWeight={700} className="gd-lbl gd-halo">{lo}</text></>}
      {G.lot && <g><text x={L} y={G.lot.t} fontSize={fs} className="gd-axis"><tspan fontWeight={700} className="gd-lbl">Lots open</tspan> · most {lots(D.most.lots)}{D.most.lots > 0 ? ` at ${hm(D.most.t)}` : ""}</text>
        {([["buy", G.lot.b], ["sell", G.lot.s]] as const).map(([c, d]) => d && <g key={c} className={`gd-dc-${c}`}><path d={`${d}V${G.lot!.y0}H${X(pts[0].t)}Z`} className="f" /><path d={d} className="l" /></g>)}
        <line x1={L} x2={W - R} y1={G.lot.y0} y2={G.lot.y0} className="gd-dc-zero" /><text x={L - 7} y={G.lot.y0 - 2} textAnchor="end" fontSize={fs} className="gd-axis">buy</text><text x={L - 7} y={G.lot.y0 + 11} textAnchor="end" fontSize={fs} className="gd-axis">sell</text></g>}
      {G.rsk && <g><text x={L} y={G.rsk.t} fontSize={fs} className="gd-axis"><tspan fontWeight={700} className="gd-lbl">Risk at the stops</tspan> · most {usd(D.risk.v)}{D.risk.v < 0 ? ` at ${hm(D.risk.t)}` : ""}</text>
        <g className="gd-dc-rsk"><path d={`${G.rsk.r}V${G.rsk.y0}H${X(pts[0].t)}Z`} className="f" /><path d={G.rsk.r} className="l" /></g><line x1={L} x2={W - R} y1={G.rsk.y0} y2={G.rsk.y0} className="gd-dc-zero" />
        {D.risk.v < 0 && <text x={L - 7} y={G.rsk.end} textAnchor="end" fontSize={fs} className="gd-axis">{kf(G.rsk.min)}</text>}</g>}
      {G.tk.map((t) => <text key={t} x={X(t)} y={G.H - 5} fontSize={fs} className="gd-axis" textAnchor={X(t) < L + 14 ? "start" : X(t) > W - R - 16 ? "end" : "middle"}>{hm(t)}</text>)}
      <line x1={X(at.t)} x2={X(at.t)} y1={G.a0 - 16} y2={G.bot} className="gd-dc-cur" /><circle cx={X(at.t)} cy={Y(at.whole)} r={4} className="gd-dc-dot" />
    </svg>
  </div>;
}
