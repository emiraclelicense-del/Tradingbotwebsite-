"use client";
// Golden Judge 5, the quarter-hour layer (team note, 30 Dec 2026): the strip on the live chart and the section. An indicator only: it opens,
// closes and skips no trade and is no switch. Only a login that the server lets in gets anything from /api/judge5; for every other visitor
// none of this is drawn, and version 4 stays as it is.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "../supabase";
import type { JudgeData } from "./types";
import { KEYS, VIEW_MAX, type Count, type Five, type Key, type News5, type Report, type Row5, type Shown5, type Sums } from "./types5";
import { WORDS, nowOf, p0, p2, pkt, usd, type M1 } from "./view";
import { NAMES, atOf, chance, dayEnd, dayPkt, dayStart, freshOf, hourBoxes, kindOf, nextQuarter, outline, outside, partName, reach, rightOf, said, sizesOf, span, surpriseOf, tone, when, wholeOf, whyOf, type At, type HourBox } from "./view5";
import "./judge5.css";

const token = async () => { try { return (await supabase.auth.getSession()).data.session?.access_token ?? ""; } catch { return ""; } };
const ask = async (q: string, body?: string) => { const t = await token(); return fetch(`/api/judge5${q}`, { cache: "no-store", headers: { ...(t ? { Authorization: `Bearer ${t}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { method: "POST", body } : {}) }); };
const send = async (body: object): Promise<{ ok?: boolean; version?: string; error?: string }> => { try { const r = await ask("", JSON.stringify(body)); return (await r.json().catch(() => ({ error: `error ${r.status}` }))) as { ok?: boolean; error?: string }; } catch { return { error: "It could not be sent." }; } };
const useClock = (n = 5000) => { const [ms, set] = useState(() => Date.now()); useEffect(() => { const id = setInterval(() => set(Date.now()), n); return () => clearInterval(id); }, [n]); return ms; };
const IDEA = "An idea, not an order: he opens and closes no trade.";

/** today's readings for a login that may see them, else null; asked every 15 s while the tab is shown, answered in full only when something is new */
export function useJudge5(): Five | null {
  const [j, setJ] = useState<Five | null>(null), last = useRef("");
  useEffect(() => {
    let stop = false, no = false, busy = false;
    const read = async () => {
      if (busy || no || document.visibilityState !== "visible") return; busy = true;
      try { const r = await ask(last.current ? `?stamp=${encodeURIComponent(last.current)}` : ""); if (stop) return; if (r.status === 404 || r.status === 401) { no = true; last.current = ""; setJ(null); }
        else if (r.ok) { const v = await r.json() as Five & { same?: boolean }; if (v.same) setJ((o) => (o ? { ...o, at: v.at, status: v.status, news: v.news } : o)); else { last.current = v.stamp; setJ(v); } } } catch { /* the next time */ } finally { busy = false; }
    };
    void read(); const id = setInterval(read, 15000), seen = () => { if (document.visibilityState === "visible") void read(); };
    document.addEventListener("visibilitychange", seen); const { data } = supabase.auth.onAuthStateChange((e) => { if (e === "SIGNED_IN" || e === "SIGNED_OUT") { no = false; last.current = ""; void read(); } });
    return () => { stop = true; clearInterval(id); document.removeEventListener("visibilitychange", seen); data.subscription.unsubscribe(); };
  }, []);
  return j;
}

const range = (a?: number | null, b?: number | null) => (a == null || b == null ? "—" : `${p0(a)} – ${p0(b)}`);
const half = (v?: number | null) => (v == null ? "" : `±$${Math.round(v)}`);
const hourOf = (j: Five, x: Row5) => j.hours.find((h) => h.t === x.hour);
function WordNote({ S, h }: { S: Shown5; h?: Five["hours"][number] }) {
  const v = rightOf(S, h); return v == null ? null : <>right at the day end in {v} of 100 at this time of day ({S.record.right_day_end.from}), the trend alone: {S.record.right_day_end.trend_alone}</>;
}
const Redrawn = ({ a }: { a: At }) => (a.redrawn ? <b className="gj5-re">redrawn {pkt(a.redrawn.t)}</b> : null);
const Release = ({ x }: { x: Row5 }) => (x.release_ahead && x.release_title && x.release_at ? <b className="gj5-rel">{x.release_title} at {pkt(x.release_at)}</b> : null);

/** why the 60-minute box is wider or narrower than usual (a box drawn again after a break is worked out without it) */
const Why = ({ a }: { a: At }) => (whyOf(a.x) && !a.redrawn ? <b className="gj5-rel">{whyOf(a.x)}</b> : null);

/** on top of the live chart, in full screen too: the word as version 5 shows it and the boxes of this quarter */
export function JudgeTop5(p: { j: Five; old: JudgeData | null; m1: M1[]; px: number | null; open: boolean }) {
  const [hide, setHide] = useState(() => { try { return localStorage.getItem("gj-hide") === "true"; } catch { return false; } }), flip = () => { try { localStorage.setItem("gj-hide", String(!hide)); } catch { /* */ } setHide(!hide); };
  const b = <button type="button" className="gj-hide" onClick={flip} aria-expanded={!hide}>{hide ? "Show the Golden Judge" : "Hide the Golden Judge"}</button>;
  return <div className="gj-top">{hide ? b : <Strip5 {...p} end={b} />}</div>;
}
function Strip5({ j, old, m1, px, open, end }: { j: Five; old: JudgeData | null; m1: M1[]; px: number | null; open: boolean; end?: ReactNode }) {
  const ms = useClock(), a = atOf(j.rows); if (!a) return null; const w = wholeOf(j.shown, a.b), h = hourOf(j, a.x), n = old ? nowOf(old, m1, px, ms, open) : null, c = n?.call, nx = nextQuarter(ms), T = tone(h);
  return <div className={`gj gj-${T}`} aria-live="polite"><div className="gj-cells">
    <div><small>He sees gold going</small><b className="gj-c">{h ? said(h.word, h.strength) : "—"}</b><small>{h && WORDS[h.word].dir && h.strength ? <WordNote S={j.shown} h={h} /> : h?.word === "RANGING" ? "a calm market" : h?.word === "NO JUDGMENT" ? "data is missing, the boxes stand" : "a coin"}</small></div>
    {(["1h", "4h"] as const).map((k) => <div key={k}><small>{k === "1h" ? "Next 60 minutes, 8 of 10" : "4 hours"}{a.b[`until_${k}`] ? `, until ${pkt(a.b[`until_${k}`]!)}` : ""}</small><b>{range(a.b[`low_${k}`], a.b[`high_${k}`])}</b><small>{a.b[`half_${k}`] == null ? "the market closes before" : <>{half(a.b[`half_${k}`])} <Redrawn a={a} /></>}</small>{k === "1h" && w && <small className="gj5-whole">9 of 10: <b>{range(w.low, w.high)}</b> <span>{half(w.half)}</span></small>}</div>)}
    <div><small>Market now</small><b>{n?.market ?? "—"}</b><small>{n ? `${usd(n.move)} in 6 hours` : ""}</small></div></div>
    <div className="gj-foot"><Release x={a.x} /><Why a={a} />{c && <span>Strong call <b className={c.dir > 0 ? "gj-good" : "gj-bad"}>{c.dir > 0 ? "Up" : "Down"}</b> since {pkt(c.from.t)} from {p2(c.from.price)}, {c.over ? "at the day end" : "now"} {usd(c.gone)} its way{c.lost ? ", lost" : c.hit2 ? ", target 2 reached" : c.hit1 ? ", target 1 reached" : ""}</span>}
      <span className="gj-next">Reading of {pkt(a.x.t)}{a.x.kind === "after" ? ", calculated afterwards" : ""} · next {pkt(nx)}, in {span(nx - ms / 1000)}</span>{end}</div></div>;
}

// ---- the chart of the day: one pale box for every finished hour as it was drawn at the full hour, and the boxes of the chosen reading
type See = { "2h": boolean; end: boolean; v4: boolean };
function DayChart5({ j, a, px, live, see, bars }: { j: Five; a: At; px: number | null; live: boolean; see: See; bars: number[][] }) {
  const out = useRef<HTMLDivElement>(null), sw = useRef<HTMLDivElement>(null), [W0, setW] = useState(900);
  useEffect(() => { const el = out.current; if (!el) return; const o = new ResizeObserver(() => setW(Math.max(260, el.clientWidth))); o.observe(el); return () => o.disconnect(); }, []);
  const E = dayEnd(j.day), t0 = dayStart(j.day) + 3600, lastBar = bars.length ? bars[bars.length - 1][0] + 300 : t0, b = a.b, tEnd = Math.min(E, Math.max(lastBar, b.until_4h ?? 0, see["2h"] ? b.until_2h ?? 0 : 0, see.end ? E : 0, t0 + 4 * 3600)), HH = (tEnd - t0) / 3600;
  const AX = 58, PH = Math.max(48, (W0 - AX) / HH), W = Math.round(PH * HH) + 6, H = 440, VH = 46, X = (t: number) => 3 + ((t - t0) / 3600) * PH, S = j.shown, full = hourBoxes(j.rows), W5 = new Map(full.map((x) => [x.t, wholeOf(S, x)!])), wb = wholeOf(S, b);
  const w4 = see.v4 ? j.hours.filter((h) => h.low_1h != null) : [], moving = KEYS.filter((k) => b[`low_${k}`] != null && (k === "1h" || k === "4h" || see[k]));
  const his = [...bars.map((z) => z[2]), ...full.map((x) => W5.get(x.t)!.high), ...w4.map((h) => h.high_1h!), ...moving.map((k) => b[`high_${k}`]!), ...(wb ? [wb.high] : [])], los = [...bars.map((z) => z[3]), ...full.map((x) => W5.get(x.t)!.low), ...w4.map((h) => h.low_1h!), ...moving.map((k) => b[`low_${k}`]!), ...(wb ? [wb.low] : [])];
  const at = Math.max(0, X(a.x.t) - (W0 - AX) * 0.62); useEffect(() => { if (sw.current) sw.current.scrollLeft = at; }, [j.day, W0, bars.length > 0]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!bars.length) return <div ref={out} className="gd-empty">No candles of this day yet.</div>;
  const mx = Math.max(...his), mn = Math.min(...los), hi = mx + (mx - mn) * 0.06, lo = mn - (mx - mn) * 0.02, Y = (p: number) => 14 + ((hi - p) / (hi - lo)) * (H - VH - 56), yb = H - 24, vm = Math.max(1, ...bars.map((z) => z[5])), stp = [2, 5, 10, 20, 25, 50, 100].find((v) => (hi - lo) / v <= 8) ?? 200, q = live ? px ?? bars[bars.length - 1][4] : bars[bars.length - 1][4];
  const ticks: number[] = []; for (let p = Math.ceil(lo / stp) * stp; p < hi; p += stp) ticks.push(p); const hrs: number[] = []; for (let t = t0 + 3600; t < tEnd; t += 7200) hrs.push(t);
  const col = (t: number) => `var(--gj-${tone(j.hours.find((h) => h.t === t))})`, news = [...new Map(j.news.filter((n) => n.at >= t0 && n.at < tEnd).map((n) => [n.at, n])).values()], bw = Math.max(1.5, (PH / 12) * 0.62);
  const rect = (x0: number, x1: number, l: number, h: number) => ({ x: X(x0) + 1, width: Math.max(1, X(Math.min(x1, tEnd)) - X(x0) - 2), y: Y(h), height: Math.max(1, Y(l) - Y(h)), rx: 3 });
  // the hour boxes: from the full hour to the next one, without a margin; their lines once, the red frames on top of them
  const hour = (x: Row5, l: number, h: number): HourBox => ({ x0: X(x.t), x1: X(Math.min(x.until_1h!, tEnd)), y0: Y(h), y1: Math.max(Y(h) + 1, Y(l)), c: col(x.t) }), flat = (z: HourBox) => ({ x: z.x0, y: z.y0, width: z.x1 - z.x0, height: z.y1 - z.y0 }), HB = full.map((x) => { const w = W5.get(x.t)!; return { x, w, no: outside(S, x, j.came[x.t]), z: hour(x, w.low, w.high), i: hour(x, x.low_1h!, x.high_1h!) }; }), lines = outline(HB.map((k) => k.z));
  return <div ref={out} className="gj5-chart"><div ref={sw} className="gj5-scroll" tabIndex={0} role="group" aria-label="Chart of the day, scrolls sideways"><svg width={W} height={H} className="gj-svg" role="img" aria-label="Gold candles with one box for every hour, the boxes of the reading and the volume below">
    {ticks.map((p) => <line key={p} x1="0" x2={W} y1={Y(p)} y2={Y(p)} stroke="var(--gd-grid)" />)}{hrs.map((t) => <g key={t}><line x1={X(t)} x2={X(t)} y1="8" y2={yb} stroke="var(--gd-grid)" /><text x={X(t)} y={H - 6} textAnchor="middle">{pkt(t)}</text></g>)}
    <g className="gj5-hours" shapeRendering="crispEdges">{HB.map(({ x, w, no, z, i }) => <g key={x.t}><rect {...flat(z)} fill={z.c} fillOpacity=".07" /><rect {...flat(i)} fill={z.c} fillOpacity=".15" /><title>{pkt(x.t)} 8 of 10: {range(x.low_1h, x.high_1h)}, 9 of 10: {range(w.low, w.high)}{whyOf(x) ? `, ${whyOf(x)}` : ""}{no ? ", gold closed outside the whole box" : ""}</title></g>)}
      {[...new Set(lines.map((l) => l.c))].map((c) => <path key={c} d={lines.filter((l) => l.c === c).map((l) => `M${l.x0} ${l.y0}L${l.x1} ${l.y1}`).join("")} fill="none" stroke={c} strokeOpacity=".55" pointerEvents="none" />)}
      {HB.filter((k) => k.no).map(({ x, z }) => <rect key={`r${x.t}`} {...flat(z)} fill="none" stroke="var(--gj-dn)" strokeWidth="3" pointerEvents="none" />)}</g>
    {w4.map((h) => <rect key={`v${h.t}`} {...rect(h.t, h.t + 3600, h.low_1h!, h.high_1h!)} fill="none" stroke="var(--gd-text)" strokeDasharray="3 3" strokeOpacity=".8" />)}
    {[...moving].reverse().map((k) => { const c = col(a.x.hour), u = b[`until_${k}`]!; return <g key={k}><rect {...rect(b.t, u, b[`low_${k}`]!, b[`high_${k}`]!)} fill={c} fillOpacity={k === "1h" ? 0.26 : 0.1} stroke={c} strokeOpacity={k === "1h" ? 1 : 0.6} strokeDasharray={k === "2h" ? "6 3" : k === "end" ? "2 3" : undefined} />{k === "4h" && b.low_4h_inner != null && <rect {...rect(b.t, u, b.low_4h_inner, b.high_4h_inner!)} fill={c} fillOpacity=".17" />}</g>; })}
    {wb && b.until_1h && <rect {...rect(b.t, b.until_1h, wb.low, wb.high)} fill="none" stroke={col(a.x.hour)} strokeDasharray="4 3" />}
    {bars.map((z) => { const f = z[4] >= z[1] ? "var(--gd-up)" : "var(--gd-dn)", c = X(z[0] + 150); return <g key={z[0]}><rect x={c - bw / 2} width={bw} y={yb - (z[5] / vm) * VH} height={(z[5] / vm) * VH} fill={f} opacity=".45" /><line x1={c} x2={c} y1={Y(z[2])} y2={Y(z[3])} stroke={f} /><rect x={c - bw / 2} width={bw} y={Y(Math.max(z[1], z[4]))} height={Math.max(1, Math.abs(Y(z[1]) - Y(z[4])))} fill={f} /></g>; })}
    {full.map((x) => { const z = sizesOf(S, x), y = Y(W5.get(x.t)!.high) - 4, why = whyOf(x), up = why ? 13 : 0, wide = PH > 74; return <text key={`h${x.t}`} x={X(x.t + 1800)} y={y} textAnchor="middle" className="gj5-n">{why && <tspan x={X(x.t + 1800)} y={y}>{why.length > 22 && PH < 130 ? `${why.slice(0, 13)}… ${why.slice(-5)}` : why}</tspan>}{wide ? <tspan x={X(x.t + 1800)} y={y - up}>{z[0]} / {z[1]}</tspan> : <><tspan x={X(x.t + 1800)} y={y - up - 12}>{z[0]} /</tspan><tspan x={X(x.t + 1800)} y={y - up}>{z[1]}</tspan></>}</text>; })}
    {a.redrawn && <text x={X(a.redrawn.t) + 4} y={Y(b.high_4h ?? b.high_1h ?? q) - 5} className="gj5-n">redrawn {pkt(a.redrawn.t)}</text>}
    {news.map((n) => <g key={n.at}><line x1={X(n.at)} x2={X(n.at)} y1="8" y2={yb} stroke="var(--gd-text)" strokeDasharray="2 3" /><text x={X(n.at) - 5} y="20" textAnchor="end" className="gj5-n">{n.title.length > 26 ? `${n.title.slice(0, 25)}…` : n.title} {pkt(n.at)}</text></g>)}
    {live && <line x1="0" x2={W} y1={Y(q)} y2={Y(q)} stroke="var(--gd-buy,#5CA8FF)" strokeDasharray="3 3" />}</svg></div>
    <svg width={AX} height={H} className="gj-svg" aria-hidden="true">{ticks.filter((p) => Math.abs(Y(p) - Y(q)) > 17).map((p) => <text key={p} x="6" y={Y(p) + 4}>{p.toLocaleString("en-US")}</text>)}<rect x="1" width={AX - 1} y={Y(q) - 10} height="20" rx="4" fill="var(--gd-buy,#3454B4)" /><text x="5" y={Y(q) + 4} className="gj-px">{q.toFixed(1)}</text></svg></div>;
}

const Bar = ({ t, v, c = "var(--gj-rg)" }: { t: ReactNode; v: number; c?: string }) => <div className="gj5-bar"><span>{t}</span><b>{chance(v)}</b><i><i style={{ width: `${Math.min(100, Math.max(0, v))}%`, background: c }} /></i></div>;
const Card = ({ h, children, wide }: { h: ReactNode; children: ReactNode; wide?: boolean }) => <section className={`gd-card gj-card ${wide ? "gj5-wide" : ""}`}><h3>{h}</h3>{children}</section>;

/** how likely does gold reach a price: moves with the live price */
function Reach({ S, a, px, live, ms, hi, lo }: { S: Shown5; a: At; px: number; live: boolean; ms: number; hi: number | null; lo: number | null }) {
  const [goal, setGoal] = useState<number | null>(null), [txt, setTxt] = useState<string | null>(null), g = goal ?? lo ?? Math.round(px) - 5, up = g > px, set = (v: number) => { setGoal(Math.round(v * 100) / 100); setTxt(null); }, x = a.x;
  const K = KEYS.filter((k) => a.b[`half_${k}`] != null && (!live || a.b[`until_${k}`]! > ms / 1000));
  return <Card wide h={<>How likely does gold reach a price? <small>from {p2(px)}{live ? " now" : ` at ${pkt(a.b.t)}`}</small></>}>
    <div className="gj5-ask"><button type="button" onClick={() => set(g - 5)} aria-label="5 dollars lower">−5</button><input type="number" inputMode="decimal" step="0.5" aria-label="Price to reach" value={txt ?? g} onChange={(e) => { setTxt(e.target.value); const v = Number(e.target.value); if (v > 100 && v < 100000) setGoal(v); }} onBlur={() => setTxt(null)} /><button type="button" onClick={() => set(g + 5)} aria-label="5 dollars higher">+5</button>
      <button type="button" disabled={hi == null} onClick={() => hi != null && set(hi)}>Day’s high</button><button type="button" disabled={lo == null} onClick={() => lo != null && set(lo)}>Day’s low</button></div>
    <div className="gj5-two" aria-live="polite">{K.map((k) => <Bar key={k} t={<>By {pkt(a.b[`until_${k}`]!)}{k === "end" ? <small> the end of the trading day</small> : null}</>} v={reach(S, Math.abs(g - px), a.b[`half_${k}`]!)} c={up ? "var(--gj-up)" : "var(--gj-dn)"} />)}</div>
    {x.day_high != null && x.day_high_stands != null ? <p>Today’s high {p2(x.day_high)} stands to the end of the day: <b>{hi != null && hi > x.day_high ? "passed since" : `${chance(x.day_high_stands)} in 100`}</b>. Today’s low {p2(x.day_low)} stands: <b>{lo != null && lo < x.day_low! ? "passed since" : `${chance(x.day_low_stands!)} in 100`}</b>.</p> : <p className="gd-sub">The day has just begun.</p>}
    <p className="gd-sub">The chance out of 100 that gold touches the price before that time. It says how far gold may go, not which way.</p></Card>;
}

function Turn({ a }: { a: At }) {
  const x = a.x, low = x.turn === "low", L = (["50", "35", "20"] as const).map((k) => [Number(k), x[`level_${k}`]] as const).filter((z): z is readonly [number, number] => z[1] != null);
  if (!x.turn || x.turn_price == null) return <Card h="Has it bottomed?"><p><b>No large move is running.</b></p></Card>;
  return <><Card h={<>{low ? "Has it bottomed?" : "Has it topped?"} <small>{low ? "low" : "high"} {p2(x.turn_price)} at {when(x.turn_at!, x.t * 1000)}</small></>}>
    <Bar t="Holds the next 4 hours" v={x.holds_4h!} c="var(--gj-up)" /><Bar t="Holds to the day end" v={x.holds_day!} c="var(--gj-up)" /><Bar t="Holds a full trading day" v={x.holds_23h!} c="var(--gj-up)" /><p className="gd-sub">Chance out of 100.</p></Card>
    <Card h="How far may gold come back?">{L.map(([k, v]) => <Bar key={k} t={<>{p2(v)} <small>${Math.round(Math.abs(v - x.turn_price!))} from the {x.turn}</small></>} v={k} c="var(--gd-buy,#5CA8FF)" />)}<p className="gd-sub">Chance out of 100 to get there before the {x.turn} breaks. The move was ${Math.round(x.move!)}; so far ${Math.round(x.back!)} came back, {Math.round((100 * x.back!) / x.move!)}%.</p></Card></>;
}

function Four({ a, S }: { a: At; S: Shown5 }) {
  const x = a.x, b = a.b, H = x.t % 3600 === 0, w = wholeOf(S, b);
  return <><Card h={<>The four boxes <small>{pkt(b.t)}</small> <Redrawn a={a} /></>}><table className="gj-t"><thead><tr><th>Until</th><th>From</th><th>To</th><th></th></tr></thead><tbody>{KEYS.map((k) => (b[`low_${k}`] == null ? <tr key={k}><td>{NAMES[k]}</td><td colSpan={3}>no box, the market closes before</td></tr> : <tr key={k}><td>{pkt(b[`until_${k}`]!)} <small>{NAMES[k].toLowerCase()}</small></td><td><b>{p2(b[`low_${k}`])}</b></td><td><b>{p2(b[`high_${k}`])}</b></td><td>{half(b[`half_${k}`])}</td></tr>))}{w && <tr><td>{pkt(b.until_1h!)} <small>60 minutes, 9 of 10</small></td><td><b>{p2(w.low)}</b></td><td><b>{p2(w.high)}</b></td><td>{half(w.half)}</td></tr>}</tbody></table><Release x={x} /><Why a={a} />
    <p className="gd-sub">Gold ends inside each one about {Object.values(S.record.box_1h)[0]} times in 100, inside the whole 60-minute box 9 times in 10. They move with the price every quarter of an hour, and at once when gold breaks out.</p></Card>
    <Card h={<>The candle of the hour <small>{pkt(x.hour)}</small></>}>{H ? (x.over_last_high != null ? <><Bar t={`Goes over the last high ${p2(x.last_high)}`} v={x.over_last_high} c="var(--gj-up)" /><Bar t={`Goes under the last low ${p2(x.last_low)}`} v={x.under_last_low!} c="var(--gj-dn)" /><p className="gd-sub">Both can happen. Its colour comes at a quarter past.</p></> : <p>Gold has just opened. Shown from the next hour.</p>)
      : x.green != null ? <><Bar t="It ends green" v={x.green} c="var(--gj-up)" /><Bar t="It ends red" v={100 - x.green} c="var(--gj-dn)" /><p className="gd-sub">Opened at {p2(x.hour_open)}. {Object.entries(S.record.colour).map(([m, v]) => `${m} minutes in he picks the right colour ${v} times in 100`).join(", ")}.</p></> : <p>—</p>}
      {x.next_high_from != null && <table className="gj-t"><thead><tr><th>The next 60 minutes</th><th>Between</th></tr></thead><tbody><tr><td>High</td><td>{range(x.next_high_from, x.next_high_to)}</td></tr><tr><td>Low</td><td>{range(x.next_low_to, x.next_low_from)}</td></tr><tr><td>Close</td><td>{range(x.next_close_from, x.next_close_to)}</td></tr></tbody></table>}</Card></>;
}

const TFS: [string, string][] = [["week", "Week"], ["day", "Day"], ["4h", "4 hours"], ["1h", "1 hour"], ["30m", "30 min"], ["15m", "15 min"], ["10m", "10 min"]], MARKETS: [string, string, number, boolean][] = [["DXY", "Dollar index", 3, false], ["US02Y", "US 2-year", 3, true], ["US10Y", "US 10-year", 3, true], ["VIX", "VIX (fear)", 2, false], ["SPX500USD", "S&P 500", 0, false], ["USOIL", "Oil", 2, false]];
function Market({ x }: { x: Row5 }) {
  const F = x.frames ?? {}, dn = TFS.filter(([k]) => F[k] < 0).length, up = TFS.filter(([k]) => F[k] > 0).length;
  return <><Card h="Seven timeframes"><div className="gj5-tf">{TFS.map(([k, n]) => <div key={k}><span>{n}</span><i className={F[k] < 0 ? "dn" : F[k] > 0 ? "up" : ""} /><b>{F[k] == null ? "—" : F[k] < 0 ? "Down" : F[k] > 0 ? "Up" : "Mixed"}</b></div>)}</div><p className="gd-sub">{dn} of 7 point down, {up} up. Down: price under its 20 average and the 20 under the 50. Up: the other way round.</p></Card>
    <Card h="Dollar, yields and the rest"><div className="gj-wide"><table className="gj-t"><thead><tr><th></th><th>Now</th><th>Today</th><th>For gold</th></tr></thead><tbody>{MARKETS.map(([k, n, d, y]) => { const q = x.board?.[k]; return <tr key={k}><td>{n}</td>{q ? <><td>{q.now.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}</td><td>{q.change > 0 ? "+" : q.change < 0 ? "−" : ""}{Math.abs(q.change).toFixed(1)}{y ? " bp" : "%"}</td><td className={q.gold === "helps" ? "gj-good" : q.gold === "against" ? "gj-bad" : ""}>{q.gold[0].toUpperCase() + q.gold.slice(1)}</td></> : <td colSpan={3}>too few days yet</td>}</tr>; })}</tbody></table></div><p className="gd-sub">Hourly candles, change since the last New York close. It tells why gold moves; it forecasts nothing.</p></Card></>;
}

function News({ S, news, ms, usual, past }: { S: Shown5; news: News5[]; ms: number; usual: number | null; past: boolean }) {
  const s = ms / 1000, nx = past ? undefined : news.find((n) => n.at > s), next = nx ? news.filter((n) => n.at === nx.at) : [], done = news.filter((n) => n.at <= s), figs = (n: News5) => [n.actual && `figure ${n.actual}`, n.forecast && `expected ${n.forecast}`, n.previous && `last time ${n.previous}`].filter(Boolean).join(", ");
  const rule = (n: News5) => { const k = kindOf(S, n.title); return k ? <small> Stronger than expected: gold fell in {k.gold_falls_when_stronger} of 100 cases in the first 15 minutes.{usual ? ` Usual size of the first hour: $${Math.round(k.first_hour * usual)}.` : ""}</small> : null; };
  return <Card h={past ? "News of this day" : "Next news"}>{!past && (nx ? <><p className="gj5-big">{next[0].title}{next.length > 1 ? ` and ${next.length - 1} more` : ""}, {when(nx.at, ms)}</p><p>In {span(nx.at - s)}.</p><ul className="gj5-list">{next.map((n) => <li key={n.title}><b>{n.title}</b>{figs(n) ? `: ${figs(n)}` : ""}.{rule(n)}</li>)}</ul></> : <p>No US release of high impact stands on the calendar yet.</p>)}
    {done.length > 0 && <>{!past && <h4>Out today</h4>}<ul className="gj5-list">{done.map((n) => { const w = surpriseOf(n); return <li key={`${n.at}${n.title}`}>{pkt(n.at)} <b>{n.title}</b>{figs(n) ? `: ${figs(n)}` : ""}{w ? <>, <b>{w === "as expected" ? w : `${w} than expected`}</b></> : ""}.{w && w !== "as expected" ? rule(n) : null}</li>; })}</ul></>}{past && !done.length && <p>No US release of high impact.</p>}
    <p className="gd-sub">US releases of high impact, times in PKT.</p></Card>;
}

function Views({ j, past, again }: { j: Five; past: boolean; again: () => void }) {
  const [t, setT] = useState(""), [ask2, setAsk] = useState(false), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), save = async () => { setBusy(true); const r = await send({ view: t }); setBusy(false); setAsk(false); setMsg(r.ok ? "Saved." : r.error ?? "It could not be stored."); if (r.ok) { setT(""); again(); } };
  if (!j.views.length && (past || !j.upload)) return <Card wide h="Market view of the day"><p className="gd-sub">None was entered{past ? " on this day" : " yet"}.</p></Card>;
  return <Card wide h="Market view of the day">{j.views.map((v) => <div key={v.at} className="gj5-view"><small>Entered {when(v.at, 0)} PKT</small><p>{v.text}</p></div>)}
    {j.upload && !past && <div className="gj5-enter"><textarea value={t} maxLength={VIEW_MAX} rows={5} placeholder="Paste the text here" aria-label="Market view of the day" onChange={(e) => { setT(e.target.value); setMsg(""); setAsk(false); }} />{ask2 ? <p><b>It gets the time of now and cannot be changed afterwards. Save it?</b> <button type="button" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button> <button type="button" disabled={busy} onClick={() => setAsk(false)}>Back</button></p> : <p><button type="button" disabled={!t.trim()} onClick={() => setAsk(true)}>Enter</button> {msg && <span role="status">{msg}</span>}</p>}</div>}</Card>;
}

// ---- his daily report
const cnt = (z?: Count) => (z?.[0] ? <>{z[1]} of {z[0]} <small>{Math.round((100 * z[1]) / z[0])}%</small></> : "—");
const Tot = ({ n, s }: { n: ReactNode; s: Sums }) => <tr><td>{n}</td>{KEYS.flatMap((k) => [<td key={`4${k}`}>{cnt(s.v4?.[k])}</td>, <td key={`5${k}`}><b>{cnt(s.v5?.[k])}</b></td>])}</tr>;
const two = KEYS.flatMap((k) => [<th key={`4${k}`}>v4</th>, <th key={`5${k}`}>v5</th>]);
const CH: [string, string][] = [["holds_4h", "The low or high holds 4 hours"], ["holds_day", "It holds to the day end"], ["holds_23h", "It holds a full trading day"], ["day_high_stands", "Today’s high stands"], ["day_low_stands", "Today’s low stands"], ["over_last_high", "Goes over the last high"], ["under_last_low", "Goes under the last low"], ["green", "The hour ends green"]];
function Chances({ s }: { s: Sums }) {
  return <div className="gj-wide"><table className="gj-t"><thead><tr><th>Said, and came (out of 100)</th>{["0–20", "20–40", "40–60", "60–80", "80–100"].map((x) => <th key={x}>{x}</th>)}</tr></thead><tbody>{CH.map(([k, n]) => <tr key={k}><td>{n}</td>{[0, 1, 2, 3, 4].map((i) => { const z = s.chance?.[k]?.[i]; return <td key={i}>{z?.[0] ? <>{Math.round(z[1] / z[0])} → <b>{Math.round((100 * z[2]) / z[0])}</b> <small>{z[0]}</small></> : "—"}</td>; })}</tr>)}</tbody></table></div>;
}
function Words({ s, S }: { s: Sums; S: Shown5 }) {
  const P = Object.keys(S.record.right_day_end.strong), N = ["No side", "Leaning 1", "Leaning 2", "Strong"];
  return <div className="gj-wide"><table className="gj-t"><thead><tr><th>Word right</th>{P.map((p) => <th key={p} colSpan={2} className="gj-mid">{partName(p)}</th>)}</tr><tr><th></th>{P.flatMap((p) => [<th key={`a${p}`}>4 hours</th>, <th key={`b${p}`}>day end</th>])}</tr></thead><tbody>{N.map((n, k) => <tr key={n}><td>{n}</td>{P.flatMap((p) => ["4h", "end"].map((w) => <td key={`${w}${p}`}>{cnt(s.word?.[`${w}|${k}|${p}`])}</td>))}</tr>)}</tbody></table></div>;
}
function ReportCard({ r, S }: { r: Report | null | undefined; S: Shown5 }) {
  if (!r) return <Card wide h="His daily report"><p>It is written after the first full hour of the day.</p></Card>;
  const live = r.kind === "live", since = dayPkt(dayStart(r.first) + 43200), mark = (b?: boolean) => (b == null ? "" : b ? <span className="gj-good"> in</span> : <b className="gj-bad"> out</b>);
  return <Card wide h={<>His daily report <small>{r.over ? "" : "so far · "}{live ? "live" : "calculated afterwards"}</small></>}>
    <div className="gj-wide"><table className="gj-t gj5-rep"><thead><tr><th>Gold closed inside</th>{KEYS.map((k) => <th key={k} colSpan={2} className="gj-mid">{NAMES[k]}</th>)}</tr><tr><th></th>{two}</tr></thead><tbody><Tot n="This day" s={r.day_total} /><Tot n={`Last ${r.days_20} ${live ? "live " : ""}day${r.days_20 === 1 ? "" : "s"}`} s={r.last_20} /><Tot n={live ? `Since the first live day, ${since}` : `Since ${since}`} s={r.since} /></tbody></table></div>
    <h4>The largest misses of the day</h4>{r.misses.length ? <ul className="gj5-list">{r.misses.map((m) => <li key={m.t}><b>{pkt(m.t)}</b>: gold closed the hour at {p2(m.close)}, ${m.by.toFixed(1)} outside {range(m.low, m.high)}. {m.release.length ? `On the calendar in that hour: ${[...new Set(m.release.map((x) => x[1]))].join(", ")}.` : "No release of high impact stood on the calendar in that hour."}</li>)}</ul> : <p>No hour closed outside its 60-minute box.</p>}
    <details><summary>Hour by hour ({r.hours.length})</summary><div className="gj-wide"><table className="gj-t gj5-rep"><thead><tr><th>PKT</th><th className="gj-l">He said</th><th>Closed</th><th>60 min, version 4</th><th>60 min, version 5</th>{(["2h", "4h", "end"] as Key[]).map((k) => <th key={k}>{NAMES[k]}, v4 · v5</th>)}</tr></thead><tbody>{r.hours.map((h) => <tr key={h.t}><td>{pkt(h.t)}{h.kind === "after" ? "*" : ""}</td><td className={`gj-l gj-${tone(h)}`}><b className="gj-c">{said(h.word, h.strength)}</b></td><td>{p2(h.close["1h"])}</td><td>{h.v4["1h"] ? <>{range(...h.v4["1h"])}{mark(h.in4["1h"])}</> : "—"}</td><td>{h.v5["1h"] ? <>{range(...h.v5["1h"])}{mark(h.in5["1h"])}</> : "—"}</td>{(["2h", "4h", "end"] as Key[]).map((k) => <td key={k} title={`version 4 ${h.v4[k] ? range(...h.v4[k]!) : "—"}, version 5 ${h.v5[k] ? range(...h.v5[k]!) : "—"}, closed ${p2(h.close[k])}`}>{h.in4[k] == null ? "—" : mark(h.in4[k])} ·{h.in5[k] == null ? " —" : mark(h.in5[k])}</td>)}</tr>)}</tbody></table></div><p className="gd-sub">* calculated afterwards. The boxes of both versions at the full hour.</p></details>
    <details><summary>What he said against what came, and his word</summary><h4>Chances, {live ? "since the first live day" : `since ${since}, calculated afterwards`}</h4><Chances s={r.since} /><p className="gd-sub">He said → it came; the small number is how many readings.</p><h4>The word</h4><Words s={r.since} S={S} /></details></Card>;
}

const pct = (z?: Count) => (z?.[0] ? <>{Math.round((100 * z[1]) / z[0])} <small>{z[1]}/{z[0]}</small></> : "—");
function Trust5({ j }: { j: Five }) {
  const R = j.shown.record, L = j.record?.live ?? {}, A = j.record?.after ?? {}, P = Object.keys(R.box_1h), D = R.right_day_end, sum = (s: Sums, ks: number[], p: string): Count => ks.reduce<Count>((o, k) => { const z = s.word?.[`end|${k}|${p}`]; return z ? [o[0] + z[0], o[1] + z[1]] : o; }, [0, 0]);
  const rows: [string, (number | undefined)[], Count?, Count?][] = [["60-minute box", P.map((p) => R.box_1h[p]), L.v5?.["1h"], A.v5?.["1h"]], ["60-minute box with payrolls, CPI or a Fed decision ahead", [R.box_1h_release_ahead]], ["60-minute box redrawn after a break", [R.box_1h_after_break], L.redrawn?.["1h"], A.redrawn?.["1h"]], ["2-hour box", P.map((p) => R.box_2h[p]), L.v5?.["2h"], A.v5?.["2h"]], ["4-hour box", [], L.v5?.["4h"], A.v5?.["4h"]], ["Box to the day end", P.map((p) => R.box_end[p]), L.v5?.end, A.v5?.end], ...Object.entries(R.colour).map(([m, v]): [string, (number | undefined)[]] => [`Colour of the hour, ${m} minutes in`, [v]]), ["Last high or last low", [R.last_high_low]]];
  return <Card wide h="How far to trust each part"><div className="gj-wide"><table className="gj-t gj-trust"><thead><tr><th>Right, out of 100</th>{P.map((p) => <th key={p}>Test, {p}</th>)}<th>Live{j.record?.first_live ? ` since ${dayPkt(j.record.first_live)}` : ""}</th><th>Calculated afterwards</th></tr></thead><tbody>{rows.map(([n, v, l, a]) => <tr key={n}><td>{n}</td>{v.length === 1 ? <td colSpan={P.length} className="gj-mid">{v[0]}</td> : P.map((p, i) => <td key={p}>{v[i] ?? "—"}</td>)}<td>{pct(l)}</td><td>{pct(a)}</td></tr>)}</tbody></table></div>
    <div className="gj5-two"><div><h4>A low holds 4 hours</h4><table className="gj-t"><thead><tr><th>He said</th><th>It came</th></tr></thead><tbody>{R.low_holds_4h.map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table></div>
      <div><h4>The word, right at the day end</h4><div className="gj-wide"><table className="gj-t"><thead><tr><th>{D.from}</th><th>Strong</th><th>Leaning</th><th>Live, strong</th><th>Live, leaning</th></tr></thead><tbody>{Object.keys(D.strong).map((p) => <tr key={p}><td>{partName(p)}</td><td>{D.strong[p]}</td><td>{D.leaning[p]}</td><td>{pct(sum(L, [3], p))}</td><td>{pct(sum(L, [1, 2], p))}</td></tr>)}<tr><td>The trend alone</td><td colSpan={2} className="gj-mid">{D.trend_alone}</td><td></td><td></td></tr></tbody></table></div></div></div>
    <p className="gd-sub">These are odds. They say how far gold may go, not which way, and they make no money by themselves.</p></Card>;
}

function Upload5({ j }: { j: Five }) {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [busy, setBusy] = useState(false);
  const take = async (f?: File) => { if (!f) return; setBusy(true); setMsg(null); let n: { box_1h?: unknown } | null = null; try { n = JSON.parse(await f.text()); } catch { /* said below */ }
    const r = !n ? { error: "Refused: this is no json file." } : n.box_1h === undefined ? { error: "This is no file of Golden Judge 5. A file of version 4 goes in at the foot of the version 4 part below." } : await send({ numbers: n }); setBusy(false); setMsg(r.error ? { ok: false, t: r.error } : { ok: true, t: `Taken: “${(r as { version?: string }).version}” counts from the next full hour.` }); };
  return <Card wide h="New numbers"><p className="gd-sub">In use: <b>{j.shown.version}</b>{j.waiting ? <>. Waiting for the next full hour: <b>{j.waiting}</b></> : null}. A golden_judge_v5_quarter json file with a new version name counts from the next full hour; old readings keep their version.</p>
    <label className="gj-file">{busy ? "Sending…" : "Choose the file"}<input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} /></label>{msg && <p className={msg.ok ? "gj-good" : "gj-bad"} role="status">{msg.t}</p>}</Card>;
}

/** the section "Golden Judge" for a login that may see version 5; old = the section of version 4, kept below */
export function JudgeSection5({ today, m1, px, open, old }: { today: Five; m1: M1[]; px: number | null; open: boolean; old: ReactNode }) {
  const ms = useClock(1000), [day, setDay] = useState(""), [d, setD] = useState<Five | null>(null), [err, setErr] = useState(""), [pick, setPick] = useState<number | null>(null), [see, setSee] = useState<See>({ "2h": false, end: false, v4: false }), [show4, setShow4] = useState(false), turn = useRef(0), past = !!day && day !== today.day;
  const load = useCallback(async (k: string) => { const me = ++turn.current; try { const r = await ask(`?all=1${k ? `&day=${k}` : ""}`); if (!r.ok) throw new Error(); const v = await r.json() as Five; if (me === turn.current) { setD(v); setErr(""); } } catch { if (me === turn.current) setErr("The day could not be read."); } }, []);
  useEffect(() => { void load(past ? day : ""); }, [day, past, load, past ? "" : today.stamp]);   // eslint-disable-line react-hooks/exhaustive-deps
  const j = d && d.day === (past ? day : today.day) ? d : null, D = today.days, i = D.indexOf(day || today.day), go = (k: string) => { setDay(k === today.day ? "" : k); setPick(null); };
  // the candles since the day was read come from the page's own 1-minute candles
  const bars = useMemo(() => { const B = (j?.bars ?? []).map((z) => [...z]); if (!B.length || past) return B; const from = B[B.length - 1][0]; let k = B.length - 1, first = true; for (const c of m1) { const s = c.m * 60, m = Math.floor(s / 300) * 300; if (m < from || s >= dayEnd(today.day)) continue; if (first || m !== B[k][0]) { if (m === from) B[k] = [m, c.o, c.h, c.l, c.c, B[k][5]]; else { B.push([m, c.o, c.h, c.l, c.c, 0]); k = B.length - 1; } first = false; } else { B[k][2] = Math.max(B[k][2], c.h); B[k][3] = Math.min(B[k][3], c.l); B[k][4] = c.c; } } return B; }, [j, m1, past, today.day]);
  const nav = <div className="gj-nav"><button type="button" disabled={i <= 0} onClick={() => go(D[i - 1])} aria-label="The day before">‹</button><select value={day || today.day} onChange={(e) => go(e.target.value)} aria-label="Trading day">{[...D].reverse().map((k) => <option key={k} value={k}>{new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}{k === today.day ? " (newest)" : ""}</option>)}</select><button type="button" disabled={i < 0 || i >= D.length - 1} onClick={() => go(D[i + 1])} aria-label="The next day">›</button></div>;
  const four = <details className="gj5-old" onToggle={(e) => setShow4((e.target as HTMLDetailsElement).open)}><summary>Version 4, every full hour: his reasons, the strong call, the day hour by hour, sounds and notices</summary>{show4 && old}</details>;
  if (!j) return <div className="gd-sec gj-sec">{nav}<p className="gj5-idea">{IDEA}</p><p className="gd-empty">{err || "Reading the day…"}</p>{four}</div>;
  const Q = j.rows.filter((x) => x.type === "quarter"), live = !past && pick == null, a = atOf(j.rows, pick ?? undefined); if (!a) return <div className="gd-sec gj-sec">{nav}<p className="gd-empty">No reading of this day.</p>{four}</div>;
  const x = a.x, h = hourOf(j, x), F = freshOf(today, ms, open), S = j.shown, idx = Q.indexOf(x), since = live ? m1.filter((c) => c.m * 60 >= x.t && c.m * 60 < dayEnd(j.day)) : [], now = live && px != null && open, P = now ? px : a.b.price;
  const hi = x.day_high == null ? null : Math.max(x.day_high, ...since.map((c) => c.h)), lo = x.day_low == null ? null : Math.min(x.day_low, ...since.map((c) => c.l)), full = Q.filter((y) => y.t % 3600 === 0 && j.came[y.t]?.in_1h != null), sizes = Q.filter((y) => y.t % 3600 === 0 && y.half_1h != null).sort((y, z) => y.half_1h! - z.half_1h!), o4 = j.hours.filter((y) => y.in_1h != null && full.some((f) => f.t === y.t)), tg = (k: keyof See, n: string) => <button type="button" aria-pressed={see[k]} onClick={() => setSee({ ...see, [k]: !see[k] })}>{n}</button>;
  return <div className="gd-sec gj-sec gj5">{nav}<p className="gj5-idea">{IDEA}</p>{err && <p className="gj-bad">{err}</p>}
    <section className="gd-card gj-card gj5-wide"><div className={`gj5-head gj-${tone(h)}`}><b className="gj5-word gj-c">{h ? said(h.word, h.strength) : "—"}</b><span>{pkt(x.t)}, gold {p2(x.price)}{x.kind === "after" ? " · calculated afterwards" : ""}</span><Redrawn a={a} /><Release x={x} />{!past && F.late && <b className="gj-bad">No new reading{F.since ? ` since ${pkt(F.since)}` : ""}{today.status?.problem ? `: ${today.status.problem}` : ""}</b>}</div>
      {rightOf(S, h) != null && <p className="gd-sub">Such a word was <WordNote S={S} h={h} />.</p>}
      <DayChart5 j={j} a={a} px={px} live={live && open} see={see} bars={bars} />
      <div className="gj5-row">{tg("2h", "2 hours")}{tg("end", "Day end")}{tg("v4", "Compare with version 4")}</div>
      {sizes.length > 0 && <p>Smallest box: ±${Math.round(sizes[0].half_1h!)} at {pkt(sizes[0].t)}. Largest: ±${Math.round(sizes[sizes.length - 1].half_1h!)} at {pkt(sizes[sizes.length - 1].t)}. Gold closed inside the dark part {full.filter((y) => j.came[y.t].in_1h).length} of {full.length}, inside the whole box {full.filter((y) => !outside(S, y, j.came[y.t])).length} of {full.length}{see.v4 ? `, version 4 (dashed outline) ${o4.filter((y) => y.in_1h).length} of ${o4.length}` : ""}.</p>}
      <label className="gd-sub gj5-slide">{live ? "The newest reading. Move to an earlier one:" : `The reading of ${pkt(x.t)}`}<input type="range" min={0} max={Q.length - 1} value={idx} onChange={(e) => { const k = Number(e.target.value); setPick(!past && k === Q.length - 1 ? null : Q[k].t); }} aria-valuetext={pkt(x.t)} /></label>{!live && !past && <p><button type="button" className="gj5-btn" onClick={() => setPick(null)}>Back to the newest</button></p>}
      <p className="gd-sub">One box for each hour, drawn at its start and kept: the darker part holds 8 of 10 hours, the whole box 9 of 10; the numbers are plus and minus in dollars, the darker part first. Red: he said bearish. Green: bullish. Gold: ranging, or no side. A thick red frame: gold closed outside the whole box. The strong box: the next 60 minutes, its whole box a dashed line; the pale one with a darker middle: to the end of the 4 hours.</p></section>
    <Reach key={`${j.day}${pick ?? ""}`} S={S} a={a} px={P} live={now} ms={ms} hi={hi} lo={lo} />
    <Turn a={a} /><Four a={a} S={S} /><Market x={x} />
    <News S={S} news={past ? j.news : today.news} ms={past ? dayEnd(j.day) * 1000 : ms} usual={h?.usual_day ?? null} past={past} />
    <Views j={j} past={past} again={() => void load("")} /><ReportCard r={j.report} S={S} /><Trust5 j={j} />{today.upload && <Upload5 j={today} />}
    {four}<p className="gj-idea">{IDEA} <small>Version {x.version}</small></p></div>;
}
