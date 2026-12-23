"use client";
// Golden Dashboard, section A: the price of gold today with our trades (Kaiser 18 Dec design). Timeframes M1 .. H4; the EMA 50 of
// the 5-minute chart on every timeframe (the line the runner follows); colour = the play, shape = the state (triangle = open,
// pointing down for a sell / up for a buy; dot = closed, white ring won, red ring lost); trades of the same candle at about the
// same price bundled into one marker with a number; the dot hour by hour in a strip under the candles; tap a trade for its entry,
// stop and first target on the price scale. Drawn for the width it has (phone: the last 4 hours, dragged for earlier candles).
import { useEffect, useMemo, useRef, useState } from "react";
import { PKT } from "../golden-demos/engine";
import { PLAY_COL, SHORT } from "./model";
import { useWidth } from "./ui";
import { tradingDayOf, tradingDayStart } from "../trading-day";
// the chart marks (Kaiser 21 Dec, Today design): an entry in the side colour (buy blue ▲, sell orange ▼), never green or red;
// a closed trade ● at its exit in the result colour (profit green, stopped out red, zero grey) with a white ring; the half closed
// at the first target a half-filled green circle; the open trades' entry, stop and first target lines dashed
const MARK_BUY = "var(--gd-buy)", MARK_SELL = "var(--gd-sell)", X_POS = "var(--gd-pos)", X_NEG = "var(--gd-neg)", X_ZERO = "#8A9692";

export type Candle = { m: number; o: number; h: number; l: number; c: number; v?: number };   // m = UTC minute (ms / 60000)
export type Mark = { id: string; play: number; tf: string; dir: number; t0: number; e: number; open: boolean; won: boolean | null; stop: number | null; t1: number | null; lot: number; v: number | null; tier?: string;
  x?: number | null; xpx?: number | null; half?: { t: number; px: number } | null; before?: boolean; sw?: string[] };   // sw = the switches that changed it; x / xpx = the exit time and price; half = the part closed at the first target; before = entered before today
const TFS: [string, number][] = [["M1", 1], ["M3", 3], ["M5", 5], ["M15", 15], ["H1", 60], ["H4", 240]];
const hmP = (ms: number) => new Date(ms + PKT).toISOString().slice(11, 16);
const hmU = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const money = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const tfName = (tf: string) => (/^\d+$/.test(tf) ? (Number(tf) % 60 === 0 ? `H${Number(tf) / 60}` : `M${tf}`) : tf);

function agg(c1: Candle[], tf: number): Candle[] {
  if (tf === 1) return c1;
  const out: Candle[] = [];
  for (const c of c1) {
    const b = Math.floor(c.m / tf) * tf, l = out[out.length - 1];
    if (l && l.m === b) { l.h = Math.max(l.h, c.h); l.l = Math.min(l.l, c.l); l.c = c.c; } else out.push({ m: b, o: c.o, h: c.h, l: c.l, c: c.c });
  }
  return out;
}
// the EMA 50 of the 5-minute closes: [close minute of the M5 candle, value]
function ema5(c1: Candle[]): [number, number][] {
  const m5 = agg(c1, 5), k = 2 / 51, out: [number, number][] = [];
  let e: number | null = null;
  for (const c of m5) { e = e == null ? c.c : c.c * k + e * (1 - k); out.push([c.m + 5, e]); }
  return out;
}
const lastLE = (a: [number, number][], x: number) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m][0] <= x) lo = m + 1; else hi = m; } return lo > 0 ? a[lo - 1][1] : null; };
// about 6 round price steps
const ticksOf = (lo: number, hi: number) => { const raw = (hi - lo) / 6, p = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw) ?? raw;
  const out: number[] = []; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) out.push(Math.round(v * 100) / 100); return out; };
const DOT_FILL: Record<string, string> = { Bull: "var(--gd-dot-bull)", Bear: "var(--gd-dot-bear)", Range: "var(--gd-dot-range)" };

export default function GoldChart({ candles, marks, dots, px, startMs }: { candles: Candle[]; marks: Mark[]; dots: { e: number; dot: string }[]; px: number | null; startMs: number }) {
  const [wrap, W] = useWidth<HTMLDivElement>(320);
  const [tf, setTf] = useState(5);
  const [show, setShow] = useState({ ema: true, open: true, closed: true, lines: true, strip: true });
  const [off, setOff] = useState(0);       // candles hidden on the right (dragged back)
  const [sel, setSel] = useState<string | null>(null);
  const [hov, setHov] = useState<{ x: number; y: number; ids: string[] } | null>(null);
  const [cur, setCur] = useState<number | null>(null);
  const drag = useRef<{ x: number; off: number; moved: boolean } | null>(null);
  // Kaiser 21 Dec (item 8): two-finger zoom (candles in view), the price axis stretched by dragging it, full screen
  const [zoomN, setZoomN] = useState<number | null>(null);   // candles in view (null = as drawn for the width)
  const [ys, setYs] = useState(1);                            // price range x ys (under 1 = stretched, over 1 = squeezed)
  const [fs, setFs] = useState(false);
  const [vh, setVh] = useState(800), [topH, setTopH] = useState(120);
  const chipsEl = useRef<HTMLDivElement | null>(null);
  const boxEl = useRef<HTMLDivElement | null>(null), nRef = useRef(10), allN = useRef(0);
  const touches = useRef(new Map<number, number>()), pinch = useRef<{ d: number; n: number } | null>(null), axis = useRef<{ y: number; ys: number } | null>(null);
  useEffect(() => { setOff(0); setZoomN(null); }, [tf]);
  // ctrl + wheel (a trackpad pinch, or ctrl + mouse wheel): zoom; the plain wheel still scrolls the page
  useEffect(() => { const el = boxEl.current; if (!el) return;
    const h = (e: WheelEvent) => { if (!e.ctrlKey) return; e.preventDefault(); setZoomN(Math.max(10, Math.min(allN.current, Math.round(nRef.current * (e.deltaY > 0 ? 1.12 : 0.89))))); };
    el.addEventListener("wheel", h, { passive: false }); return () => el.removeEventListener("wheel", h); }, []);
  useEffect(() => {
    if (!fs) return;
    const r = () => { setVh(window.innerHeight); setTopH((chipsEl.current?.offsetHeight ?? 100) + 24); }; r(); window.addEventListener("resize", r);
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setFs(false); }; window.addEventListener("keydown", k);
    const x = () => { if (!document.fullscreenElement) setFs(false); }; document.addEventListener("fullscreenchange", x);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("resize", r); window.removeEventListener("keydown", k); document.removeEventListener("fullscreenchange", x); document.body.style.overflow = ""; };
  }, [fs]);
  const toggleFs = () => { const on = !fs; setFs(on); try { if (on) boxEl.current?.requestFullscreen?.()?.catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); } catch { /* the page's own full view is used */ } };

  const phone = W <= 640, H = fs ? Math.max(240, vh - topH - 8) : W > 1100 ? 430 : phone ? 300 : 370, R = 66, B = 22, S = show.strip ? 18 : 0, T = 8, plotH = H - B - S - T - 4;
  const all = useMemo(() => agg(candles, tf), [candles, tf]);
  const ema = useMemo(() => ema5(candles), [candles]);
  // phone: the last 4 hours (at least 24 candles); larger screens: 7 px a candle
  const nDef = phone ? Math.max(24, Math.ceil(240 / tf)) : Math.floor((W - R - 8) / 7);
  const n = Math.max(10, Math.min(all.length, zoomN ?? nDef));
  const maxOff = Math.max(0, all.length - n), o = Math.min(off, maxOff);
  const vis = all.slice(Math.max(0, all.length - n - o), all.length - o);
  const sp = (W - R - 8) / Math.max(1, n), X = (i: number) => 4 + (i + 0.5) * sp;
  const selM = marks.find((m) => m.id === sel) ?? null;
  const emaV = vis.map((c) => lastLE(ema, c.m + tf));
  let lo = Infinity, hi = -Infinity;
  for (const c of vis) { lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); }
  if (show.ema) for (const v of emaV) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (selM && show.lines) for (const v of [selM.e, selM.stop, selM.t1]) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (show.lines) for (const m of marks) if (m.open) { lo = Math.min(lo, m.e); hi = Math.max(hi, m.e); }
  if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
  const pad = (hi - lo) * 0.05 || 1; lo -= pad; hi += pad;
  if (ys !== 1) { const mid = (lo + hi) / 2, half = ((hi - lo) / 2) * ys; lo = mid - half; hi = mid + half; }
  const Y = (v: number) => T + ((hi - v) / (hi - lo)) * plotH;
  const v0 = vis[0]?.m ?? 0, vEnd = vis.length ? vis[vis.length - 1].m + tf : 0;
  const idxOf = (ms: number) => { const m = Math.floor(ms / 60000); let a = 0, b = vis.length; while (a < b) { const k = (a + b) >> 1; if (vis[k].m <= m) a = k + 1; else b = k; } return a - 1; };
  const xOfMs = (ms: number) => { const i = idxOf(ms); if (i < 0) return 4; const fr = Math.min(1, (ms / 60000 - vis[i].m) / tf); return 4 + (i + fr) * sp; };

  // markers in view, bundled: the same candle and within 1.5 % of the price range, one kind each
  // (e = the entry, x = the exit of a closed trade, h = the half closed at the first target)
  const closeAt = (ms: number) => { const i = idxOf(ms); return i >= 0 ? vis[i].c : null; };
  const bundles = useMemo(() => {
    const out: { i: number; y: number; k: "e" | "x" | "h"; ms: Mark[] }[] = [];
    const put = (m: Mark, k: "e" | "x" | "h", t: number, y: number | null) => {
      if (y == null) return;
      const mm = Math.floor(t / 60000); if (mm < v0 || mm >= vEnd) return;
      const i = idxOf(t); if (i < 0) return;
      const b = out.find((q) => q.k === k && q.i === i && Math.abs(q.y - y) <= (hi - lo) * 0.015 && (k === "e" ? q.ms[0].dir === m.dir : k === "x" ? Math.sign(q.ms[0].v ?? 0) === Math.sign(m.v ?? 0) : true));
      if (b) b.ms.push(m); else out.push({ i, y, k, ms: [m] });
    };
    for (const m of marks) {
      if (m.open ? !show.open : !show.closed) continue;
      if (!m.before) put(m, "e", m.t0, m.e);
      if (!m.open && m.x != null) put(m, "x", m.x, m.xpx ?? closeAt(m.x));
      if (m.half) put(m, "h", m.half.t, m.half.px);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, show.open, show.closed, v0, vEnd, hi, lo, tf, vis.length]);
  // yesterday's high, low and close (the last trading day before today, from the candles loaded)
  const yest = useMemo(() => {
    const before = candles.filter((c) => c.m * 60000 < startMs); if (!before.length) return null;
    const s0 = tradingDayStart(tradingDayOf(before[before.length - 1].m * 60000)), ys = before.filter((c) => c.m * 60000 >= s0);
    if (!ys.length) return null;
    return { h: Math.max(...ys.map((c) => c.h)), l: Math.min(...ys.map((c) => c.l)), c: ys[ys.length - 1].c };
  }, [candles, startMs]);
  // the Community hours, 09:00-17:59 PKT (04:00-13:00 UTC), each day in view
  const comm: [number, number][] = [];
  if (vis.length) for (let d = Math.floor((v0 * 60000) / 86400000) * 86400000; d < vEnd * 60000; d += 86400000) {
    const a = Math.max(d + 4 * 3600000, v0 * 60000), b = Math.min(d + 13 * 3600000, vEnd * 60000); if (b > a) comm.push([xOfMs(a), xOfMs(b)]); }

  // the tags on the price scale (price now, the chosen trade's entry / stop / first target); the price labels keep clear of them
  const tags: { v: number; t: string; cls: string }[] = [];
  if (px != null) tags.push({ v: px, t: px.toFixed(2), cls: "gd-tag-now" });
  if (selM && show.lines) { tags.push({ v: selM.e, t: `E ${selM.e.toFixed(2)}`, cls: "gd-tag-e" }); if (selM.stop != null) tags.push({ v: selM.stop, t: `S ${selM.stop.toFixed(2)}`, cls: "gd-tag-s" }); if (selM.t1 != null) tags.push({ v: selM.t1, t: `T ${selM.t1.toFixed(2)}`, cls: "gd-tag-t" }); }
  // spread the tags so they never overlap (16 px apart)
  const tagY = tags.map((t) => ({ ...t, y: Math.max(T + 8, Math.min(T + plotH - 8, Y(t.v))) })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < tagY.length; k++) if (tagY[k].y - tagY[k - 1].y < 16) tagY[k].y = tagY[k - 1].y + 16;
  const ticks = ticksOf(lo, hi).filter((v) => tagY.every((t) => Math.abs(Y(v) - t.y) > 13));
  // time labels: about every 90 px
  const every = Math.max(1, Math.round(90 / sp));
  const stripY = T + plotH + 4;
  const segs = show.strip ? dots.filter((d) => d.e + 3600000 > v0 * 60000 && d.e < vEnd * 60000).map((d) => ({ x1: xOfMs(Math.max(d.e, v0 * 60000)), x2: xOfMs(Math.min(d.e + 3600000, vEnd * 60000)), dot: d.dot, e: d.e })) : [];
  const hovMarks = hov ? marks.filter((m) => hov.ids.includes(m.id)) : [];
  const curC = cur != null ? vis[cur] : null;

  const dist = () => { const xs = [...touches.current.values()]; return xs.length >= 2 ? Math.abs(xs[0] - xs[1]) : 0; };
  const onDown = (e: React.PointerEvent) => {
    touches.current.set(e.pointerId, e.clientX);
    if (touches.current.size === 2) { pinch.current = { d: Math.max(20, dist()), n }; drag.current = null; return; }
    drag.current = { x: e.clientX, off: o, moved: false };
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), x = e.clientX - b.left;
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, e.clientX);
    if (pinch.current && touches.current.size >= 2) { const nn = Math.round((pinch.current.n * pinch.current.d) / Math.max(20, dist())); setZoomN(Math.max(10, Math.min(all.length, nn))); return; }
    if (drag.current && e.buttons) { const dx = e.clientX - drag.current.x; if (Math.abs(dx) > 4) drag.current.moved = true; setOff(Math.max(0, Math.min(maxOff, Math.round(drag.current.off + dx / sp)))); return; }
    const i = Math.floor((x - 4) / sp); setCur(i >= 0 && i < vis.length ? i : null);
  };
  const onUp = (e?: React.PointerEvent) => { if (e) touches.current.delete(e.pointerId); if (touches.current.size < 2) pinch.current = null; setTimeout(() => { drag.current = null; }, 0); };
  nRef.current = n; allN.current = all.length;
  // the price axis: drag up to stretch, down to squeeze; double tap to fit again
  const axDown = (e: React.PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); axis.current = { y: e.clientY, ys }; };
  const axMove = (e: React.PointerEvent<HTMLDivElement>) => { if (!axis.current) return; setYs(Math.max(0.1, Math.min(8, axis.current.ys * Math.exp((e.clientY - axis.current.y) / 160)))); };
  const axUp = () => { axis.current = null; };
  const zoomed = zoomN != null || ys !== 1;

  return <div className={`gd-chart ${fs ? "gd-chart-fs" : ""}`} ref={(el) => { wrap(el); boxEl.current = el; }}>
    <div className="gd-chips" role="group" aria-label="Timeframe" ref={chipsEl}>
      {TFS.map(([l, v]) => <button key={l} type="button" className={tf === v ? "on" : ""} aria-pressed={tf === v} onClick={() => setTf(v)}>{l}</button>)}
      <span className="gd-chip-gap" />
      {([["ema", "EMA 50 (M5)"], ["open", "Open"], ["closed", "Closed"], ["lines", "Open trade lines"], ["strip", "Dot strip"]] as const).map(([k, l]) =>
        <button key={k} type="button" className={show[k] ? "on" : ""} aria-pressed={show[k]} onClick={() => setShow((s) => ({ ...s, [k]: !s[k] }))}>{show[k] ? "✓ " : ""}{l}</button>)}
      {o > 0 && <button type="button" onClick={() => setOff(0)}>Latest ›</button>}
      {zoomed && <button type="button" onClick={() => { setZoomN(null); setYs(1); }}>Fit</button>}
      <button type="button" className="gd-fs-btn" onClick={toggleFs} aria-pressed={fs} title={fs ? "Close full screen" : "Full screen"}>{fs ? "✕ Close" : "⛶ Full screen"}</button>
    </div>
    {!fs && <p className="gd-caption">{curC ? <>{hmP(curC.m * 60000)} PKT · {hmU(curC.m * 60000)} UTC · O {curC.o.toFixed(2)} H {curC.h.toFixed(2)} L {curC.l.toFixed(2)} C {curC.c.toFixed(2)}{show.ema && emaV[cur!] != null ? ` · EMA 50 (M5) ${emaV[cur!]!.toFixed(2)}` : ""}</>
      : <>Gold, {TFS.find((x) => x[1] === tf)?.[0]} candles · {bundles.reduce((a, b) => a + b.ms.length, 0)} trades in view · drag for earlier candles, two fingers to zoom, drag the price scale to stretch it, tap a trade for its lines</>}</p>}
    <div className="gd-chart-box">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Gold price today with the trades" style={{ touchAction: fs ? "none" : "pan-y" }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={(e) => { setCur(null); drag.current = null; onUp(e); }}>
        <defs><pattern id="gd-hatch" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="transparent" /><line x1="0" y1="0" x2="0" y2="6" stroke="var(--gd-text)" strokeOpacity="0.28" strokeWidth="2" /></pattern></defs>
        <clipPath id="gd-plot"><rect x={4} y={T} width={Math.max(0, W - R - 4)} height={plotH} /></clipPath>
        {comm.map(([a, b], k) => <rect key={k} x={a} y={T} width={b - a} height={plotH} className="gd-comm" />)}
        {ticks.filter((v) => Y(v) >= T && Y(v) <= T + plotH).map((v) => <g key={v}><line x1={4} x2={W - R} y1={Y(v)} y2={Y(v)} className="gd-grid" /><text x={W - R + 6} y={Y(v) + 4} className="gd-axis">{v.toFixed(v >= 1000 ? 0 : 2)}</text></g>)}
        {vis.map((c, i) => i % every === 0 && X(i) < W - R - 20 ? <text key={c.m} x={X(i)} y={H - 6} className="gd-axis" textAnchor={X(i) < 24 ? "start" : "middle"}>{hmP(c.m * 60000)}</text> : null)}
        {startMs >= v0 * 60000 && startMs < vEnd * 60000 && <g><line x1={xOfMs(startMs)} x2={xOfMs(startMs)} y1={T} y2={T + plotH} className="gd-daystart" /><text x={xOfMs(startMs) + 4} y={T + 11} className="gd-axis">trading day</text></g>}
        <g clipPath="url(#gd-plot)">{vis.map((c, i) => { const up = c.c >= c.o, x = X(i), w = Math.max(1, sp * 0.62);
          return <g key={c.m} className={up ? "gd-up" : "gd-dn"}><line x1={x} x2={x} y1={Y(c.h)} y2={Y(c.l)} />{sp >= 3 && <rect x={x - w / 2} y={Math.min(Y(c.o), Y(c.c))} width={w} height={Math.max(1, Math.abs(Y(c.o) - Y(c.c)))} />}</g>; })}</g>
        {yest && <g clipPath="url(#gd-plot)">{([["h", yest.h, "yesterday's high"], ["l", yest.l, "yesterday's low"], ["c", yest.c, "yesterday's close"]] as const).map(([k, v, t]) => v > lo && v < hi
          ? <g key={k}><line x1={4} x2={W - R} y1={Y(v)} y2={Y(v)} className="gd-yest" /><text x={8} y={Y(v) - 3} className="gd-axis gd-yest-t">{t} {v.toFixed(2)}</text></g> : null)}</g>}
        {show.ema && <polyline clipPath="url(#gd-plot)" className="gd-ema" points={emaV.map((v, i) => (v == null ? "" : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).filter(Boolean).join(" ")} />}
        {px != null && <line x1={4} x2={W - R} y1={Y(px)} y2={Y(px)} className="gd-now" />}
        {show.lines && <g clipPath="url(#gd-plot)">{marks.filter((m) => m.open || m.id === sel).map((m) => { const x1 = Math.floor(m.t0 / 60000) < v0 ? 4 : xOfMs(m.t0), on = m.id === sel;
          return <g key={m.id} opacity={sel && !on ? 0.35 : 1}>{([[m.e, "gd-l-e", m.dir === 1 ? MARK_BUY : MARK_SELL], [m.stop, "gd-l-s", ""], [m.t1, "gd-l-t", ""]] as const).map(([v, c, col]) => v == null ? null
            : <line key={c} x1={x1} x2={W - R} y1={Y(v)} y2={Y(v)} className={c} style={col ? { stroke: col } : undefined} strokeWidth={on ? 2 : 1.25} />)}</g>; })}</g>}
        {segs.map((s, k) => { const base = s.dot.split("→").pop() ?? "", w = s.x2 - s.x1;
          return <g key={k}><rect x={s.x1} y={stripY} width={Math.max(0, w - 1)} height={S - 3} fill={DOT_FILL[base] ?? "var(--gd-dot-range)"} rx="2" />{s.dot.includes("→") && <rect x={s.x1} y={stripY} width={Math.max(0, w - 1)} height={S - 3} fill="url(#gd-hatch)" rx="2" />}
            {w > s.dot.length * 6.3 + 6 && <text x={s.x1 + 4} y={stripY + 11} className="gd-strip-t">{s.dot}</text>}<title>{`${hmP(s.e)}-${hmP(s.e + 3600000)} PKT · dot ${s.dot || "not known"}`}</title></g>; })}
        <g clipPath="url(#gd-plot)">{bundles.map((b) => { const m = b.ms[0], x = X(b.i), y = Y(b.y), isSel = b.ms.some((q) => q.id === sel);
          const ids = b.ms.map((q) => q.id);
          const act = () => { if (drag.current?.moved) return; setSel(isSel ? null : m.id); };
          const xc = (m.v ?? 0) > 0.5 ? X_POS : (m.v ?? 0) < -0.5 ? X_NEG : X_ZERO;
          return <g key={`${b.k}|${b.i}|${m.id}`} className="gd-mark" onPointerEnter={() => setHov({ x, y, ids })} onPointerLeave={() => setHov(null)} onClick={act}>
            <circle cx={x} cy={y} r={14} fill="transparent" />
            {b.k === "e" ? <polygon points={m.dir === 1 ? `${x},${y - 7} ${x - 7},${y + 6} ${x + 7},${y + 6}` : `${x},${y + 7} ${x - 7},${y - 6} ${x + 7},${y - 6}`} fill={m.dir === 1 ? MARK_BUY : MARK_SELL} stroke="var(--gd-card)" strokeWidth="1.5" />
              : b.k === "x" ? <circle cx={x} cy={y} r={5.5} fill={xc} stroke="#ffffff" strokeWidth="2.5" />
              : <g><circle cx={x} cy={y} r={5.5} fill="#ffffff" stroke={X_POS} strokeWidth="2" /><path d={`M${x},${y - 5.5} A5.5,5.5 0 0 0 ${x},${y + 5.5} Z`} fill={X_POS} /></g>}
            {isSel && <circle cx={x} cy={y} r={11} fill="none" stroke="var(--gd-text)" strokeWidth="1.5" />}
            {b.ms.length > 1 && <text x={x + 9} y={y - 7} className="gd-count">{b.ms.length}</text>}
          </g>; })}</g>
        {tagY.map((t) => <g key={t.cls + t.t} className={`gd-tag ${t.cls}`}><rect x={W - R + 1} y={t.y - 8} width={R - 2} height={16} rx="3" /><text x={W - R + 5} y={t.y + 4}>{t.t}</text></g>)}
      </svg>
      <div className="gd-axis-grab" style={{ width: R, height: plotH, top: T }} onPointerDown={axDown} onPointerMove={axMove} onPointerUp={axUp} onPointerCancel={axUp} onDoubleClick={() => setYs(1)} title="Drag up to stretch the prices, down to squeeze; double tap to fit" aria-hidden />
      {hov && hovMarks.length > 0 && <div className="gd-tip" style={{ left: Math.min(W - 250, Math.max(0, hov.x + 12)), top: Math.max(0, hov.y - 10) }} role="tooltip">
        {hovMarks.slice(0, 6).map((m) => <div key={m.id}><i className="gd-sq" style={{ background: PLAY_COL[m.play] }} /><b>{SHORT[m.play]} {tfName(m.tf)} {m.dir === 1 ? "buy" : "sell"}</b>{m.tier ? ` · ${m.tier}` : ""} · lot {m.lot.toFixed(2)}<br />
          {hmP(m.t0)} PKT ({hmU(m.t0)} UTC) · entry {m.e.toFixed(2)} · stop {m.stop?.toFixed(2) ?? "—"} · target {m.t1?.toFixed(2) ?? "—"}<br />
          {m.open ? <>open{m.half ? ` · half closed at the first target ${hmP(m.half.t)} PKT` : ""}</> : <>closed {m.x != null ? `${hmP(m.x)} PKT` : ""}{m.xpx != null ? ` at ${m.xpx.toFixed(2)}` : ""} · {(m.v ?? 0) > 0.5 ? "profit" : (m.v ?? 0) < -0.5 ? "loss" : "zero"}</>}{m.v != null ? ` ${money(m.v)}` : ""}{m.sw?.length ? <><br />switch: {m.sw.join(", ")}</> : null}</div>)}
        {hovMarks.length > 6 && <div>+ {hovMarks.length - 6} more</div>}
      </div>}
    </div>
  </div>;
}
