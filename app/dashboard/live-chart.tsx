"use client";
// Golden Dashboard, Today: the live chart with live trade monitoring (22 Dec, items 10 and 11). Lightweight Charts, moved
// and scaled like TradingView (drag, pinch / wheel, drag the price or time scale, double-click the price scale for the automatic
// fit, "Back to now"); M1 / M5 / M15 / H1; tick volume and the Dukascopy ticks as a second volume; the M5 EMA 50; the trading
// day's open (18:05 New York); the Asian morning (05:00-09:00 PKT) shaded; each open trade's entry, stop, emergency stop and first
// target, green or red by its open result; today's closed trades as win / loss marks and the trades a switch released or skipped
// with the switch's name; the volume profile of the day so far (POC, VAH, VAL, value area 70 %) and the day before dotted; the
// ZigZag; tools (crosshair with price and PKT time, $ ruler, horizontal lines, the countdown to the next M5 close, a switch per
// layer); the RSI 14 and ATR 14 of the chart's timeframe under the candles (29 Dec); the H1 market condition strip at the foot; the open trades list, the panel, the alerts and their log. Times on the chart
// are PKT. The price moves every second from the MT5 tick feed (/api/live-tick), else at each 1-minute close.
import { useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { LotsCtx } from "../golden-demos/lots-bar";
import { axisMarks, comingBars, hmOf, inTime, nextSessions, spanOf, type NextSess } from "./sessions";
import { createPortal } from "react-dom";
import * as LC from "lightweight-charts";
import { COST, SESSION_LABELS, emergencyOf, sessionOf, usedOf, type OpenBook, type Session } from "../golden-demos/engine";
import { mtPart, qLotOf } from "../golden-demos/quarter";
import { targetOf } from "./demo-feed";
import { partsNow, type DemoLive } from "../demo-accounts/demo-live";
import { supabase } from "../supabase";
import { JudgeStrip } from "../judge/judge";
import { WORDS, endOf, pkt as pktOf } from "../judge/view";
import { JudgeTop5 } from "../judge/judge5";
import type { Five } from "../judge/types5";
import { atOf, freshOf, hourBoxes, outline, outside, sizesOf, tone as tone5, wholeOf, whyOf, type HourBox } from "../judge/view5";
import type { JudgeData } from "../judge/types";
import { marketOpen, nyMinuteOfDay } from "../trading-day";
import { ALERTS, addLog, beep, check, clearLog, loadLog, loadSet, newMemory, notify, saveSet, type AlertSet, type LogRow, type Snap } from "./live-alerts";
import { atrOf, bars, bucket, ema5At, indOf, indStep, joinBars, liveTail, profile, rsiOf, zigzag, zzDefault, type Bar, type C1, type EmaSeed, type Ind, type Profile } from "./live-ind";
import { BUY_COL, PLAY_COL, SELL_COL, SHORT, type CT, type Product } from "./model";
import type { Mark } from "./gold-chart";
import { csvDownload, lots, sg0, tfName, tone } from "./ui";

// every timeframe from M1 to H4 (user 23 Dec), the plays' charts among them
const PKT = 300, TFS: [string, number][] = [["M1", 1], ["M2", 2], ["M3", 3], ["M4", 4], ["M5", 5], ["M6", 6], ["M10", 10], ["M12", 12], ["M15", 15], ["M30", 30], ["H1", 60], ["H4", 240]];
const T = (m: number) => ((m + PKT) * 60) as LC.UTCTimestamp;   // a UTC minute -> the chart's time (PKT on the axis)
const hmP = (ms: number) => new Date(ms + PKT * 60000).toISOString().slice(11, 16);
const dayP = (ms: number) => new Date(ms + PKT * 60000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const money = (v: number) => (Math.round(v) === 0 ? "$0" : sg0(v));
const bare = (v: number) => { const r = Math.round(v); return r ? `${r < 0 ? "−" : "+"}$${Math.abs(r).toLocaleString("en-US")}` : "$0"; };   // without the share of the account
const cents = (v: number) => { const r = Math.round(v * 100) / 100; return `${r < 0 ? "−" : r > 0 ? "+" : ""}$${Math.abs(r).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
const leadNum = (s: string) => { const m = /^-?\d+(\.\d+)?/.exec((s ?? "").trim()); return m ? Number(m[0]) : null; };
type Layer = "judge" | "judge2" | "judgeE" | "judge4" | "judgeW" | "sess" | "vol" | "duka" | "ema" | "open" | "asia" | "lines" | "marks" | "vp" | "vpPrev" | "zz" | "strip" | "rsi" | "atr";
const LAYERS: [Layer, string][] = [["judge", "Judge zones"], ["judge2", "Judge box, 2 hours"], ["judgeE", "Judge box, day end"], ["judge4", "Judge version 4 beside it"], ["judgeW", "Judge words"], ["sess", "Sessions"], ["vol", "Tick volume"], ["duka", "Dukascopy ticks"], ["ema", "M5 EMA 50"], ["open", "Day open"], ["asia", "Asian morning"], ["lines", "Trade lines"], ["marks", "Trade marks"], ["vp", "Volume profile"], ["vpPrev", "Day before (POC / VAH / VAL)"], ["zz", "ZigZag"], ["strip", "Market condition (H1)"], ["rsi", "RSI 14"], ["atr", "ATR 14"]];
const LAYER0: Record<Layer, boolean> = { judge: true, judge2: false, judgeE: false, judge4: false, judgeW: true, sess: true, vol: true, duka: false, ema: true, open: true, asia: true, lines: true, marks: true, vp: false, vpPrev: false, zz: false, strip: true, rsi: true, atr: true };
const mem = <V,>(k: string, v0: V): V => { try { const x = localStorage.getItem(k); return x ? { ...v0, ...JSON.parse(x) } : v0; } catch { return v0; } };
const memSet = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
// one open trade as the chart, the list and the alerts read it
export type LiveRow = { key: string; play: number; tf: string; dir: number; lot: number; openLot: number; tide: number | null; exit: string; e: number; t0: number;
  stop: number | null; emg: number | null; m5Stop: number | null; t1: number | null; hit: boolean; pl: number | null; part: number; sc: boolean;
  t1Lot: number; plStop: number | null };
// 24 Dec (user): pl = the part still running only (the rows add up to Open now); part = the part closed at the first target
// (already in Closed today), shown beside it as banked
// 29 Dec: t1Lot = the lots that leave at the first target (without the quarter it keeps while that switch holds one), plStop = the open part at its stop
export function liveRows(bk: OpenBook, adj: number, keepQ = false): LiveRow[] {
  const c = COST - adj;
  return bk.rows.filter((b) => b.e != null).map((b) => { const r = b.r, e = b.e!, dir = b.dir;
    // 28 Dec: a stop the exit has moved (to the entry, or the runner's after the first target) is the only stop left
    const moved = r.ls != null || b.f > 0 || (b.hit && targetOf(r, b.t1)[0] < 1) || !!b.q, m5Stop = b.m5 ? e - dir * 10 : null, zone = moved ? b.stop : leadNum(r.stop), used = usedOf(r);
    const emg = moved ? null : emergencyOf(b);   // 29 Dec: also a trade without the second close (an M5 close $10 against, $20 on touch)
    const share = targetOf(r, b.t1)[0] || 1, whole = b.whole ?? b.lot, t1Lot = Math.min(b.openLot, Math.max(0, Math.round((mtPart(whole, share) - (keepQ && !b.q && !b.hit && r.play !== 2 && r.play !== 4 ? qLotOf(whole, share) : 0)) * 1e4) / 1e4));
    const open = b.pl == null ? null : b.pl + adj * b.lot + c * (b.lot - b.openLot), part = b.banked - c * (b.lot - b.openLot);
    return { key: `${r.tk ?? r.key}${b.q ? "|q" : ""}`, play: r.play, tf: r.tf, dir, lot: b.lot, openLot: b.openLot, tide: r.f4?.tide?.n ?? null, exit: b.q ? "quarter" : used === "Rebound 3-zone target" ? "3-zone" : used, e, t0: Date.parse(r.rl!.t0),
      stop: m5Stop ?? zone ?? b.stop, emg, m5Stop: !moved && (r.es != null || r.rtc?.on) ? (m5Stop ?? zone) : null, t1: b.t1, hit: b.hit, pl: open, part: b.lot > b.openLot ? part : 0, sc: !moved && (r.es != null || !!r.rtc?.on),
      t1Lot, plStop: b.stop == null || b.stopMin == null ? null : (b.stopMin - e) * dir * b.openLot * 100 - c * b.openLot };
  });
}
const label = (x: { play: number; tf: string; dir: number; lot?: number }) => `${SHORT[x.play]} ${tfName(x.tf)} ${x.dir === 1 ? "buy" : "sell"}${x.lot != null ? ` ${lots(x.lot)}` : ""}`;

const short = (x: string) => (x.length > 12 ? `${x.slice(0, 11)}…` : x);
// the market condition strip (23 Dec): each H1 candle's dot (Bull, Bear, Range, or X→Y when it changed in the 6 H1 candles before)
// as a band at the foot of the chart, the same as under "Gold today with our trades"; i0 / i1 = the first bar of the hour and of the next one
type Seg = { t0: LC.UTCTimestamp; t1: LC.UTCTimestamp | null; tl: LC.UTCTimestamp; dot: string };
const STRIP_H = 16;
// 29 Dec (user): RSI 14 and ATR 14 of the chart's timeframe, each in its own box under the candles (above the strip). Their heights in
// pixels in a pane of height P (the chart is made taller by them, so the candles keep their room; in full screen at most 40 % of it, 30 % on a phone turned sideways)
const RSI_H = 88, ATR_H = 66, RSI_COL = "#8E6BE0", ATR_COL = "#C8741F";
function boxes(P: number, L: { rsi: boolean; atr: boolean; strip: boolean }) {
  const want = (L.rsi ? RSI_H : 0) + (L.atr ? ATR_H : 0), k = want ? Math.min(1, (P * (P < 320 ? 0.3 : 0.4)) / want) : 0, foot = L.strip ? STRIP_H + 4 : 0;
  const a = L.atr ? ATR_H * k : 0, r = L.rsi ? RSI_H * k : 0, y2 = P - foot, y1 = y2 - a, y0 = y1 - r;
  return { foot, ind: a + r, y0, rsi: L.rsi ? [y0, y1] : null, atr: L.atr ? [y1, y2] : null } as { foot: number; ind: number; y0: number; rsi: [number, number] | null; atr: [number, number] | null };
}
type IndNow = { m: number; atr: number | null; rsi: number | null };
// 29 Dec (user): the candles before the page's own 3 days (/api/live-history): 3 weeks and more at once, older ones when the chart is
// moved to its left end, back to 1 September 2026. They end before the minute `before`; from there on the page's own candles count
type Hist = { before: number; end: number; more: boolean; ind: Ind; ema: EmaSeed; b: Bar[] };
async function readHist(tf: number, before: number): Promise<Hist> {
  const r = await fetch(`/api/live-history?tf=${tf}&before=${before}`), j = await r.json() as Omit<Hist, "b"> & { b?: number[][]; error?: string }; if (!r.ok || !j.b) throw new Error(j.error ?? `error ${r.status}`);
  return { ...j, b: j.b.map(([m, o, h, l, c, v, e]) => ({ m, o, h, l, c, v, e, last: m + tf - 1 })) };
}
/** older candles put before the ones there are */
const older = (o: Hist, n: Hist): Hist => { const m0 = n.b.length ? n.b[0].m : n.before, b = o.b.filter((x) => x.m < m0); return b.length ? { ...n, b: [...b, ...n.b], ind: o.ind, more: o.more } : n; };
const firstAt = (B: Bar[], m: number) => { let lo = 0, hi = B.length; while (lo < hi) { const k = (lo + hi) >> 1; if (B[k].m < m) lo = k + 1; else hi = k; } return lo; };

// topAt / top (29 Dec): the place of the boxes at the top of the page and the function that draws them from the figures of every
// second (openNow, total, hi): one row of boxes for the page, none a second time under the chart (full screen keeps its own panel)
// 29 Dec: and the trades that have just reached their target or stop, before their minute is over: n, buy, sell = what is still open,
// closed, full, part, stops, tgt = the figures of the boxes with them taken off
export type LiveNow = { openNow: number; total: number; hi: number; n: number; buy: number; sell: number; closed: number; full: number; part: number; stops: number; tgt: number };
export default function LiveChart({ product, candles, readAt, bk, adj, keepQ = false, closed, marks, skipped, whole, tiles, high, under, topAt = null, top, dots = [], judge = null, five = null, notOn, view = "" }: {
  view?: string;   // the filters as one text: when it changes the alerts learn the new trades first
  notOn?: Map<string, string>;   // why a trade of the product is not among the open ones (key as the demo record has it): closed, hidden (a filter), or the page's reason
  judge?: JudgeData | null;   // the Golden Judge, only for a login that may see it
  five?: Five | null;   // Golden Judge 5, the quarter-hour layer: its boxes take the place of the two moving zones, for a login of its own list
  product: Product; keepQ?: boolean; topAt?: HTMLElement | null; top?: (x: LiveNow) => ReactNode;
  candles: C1[]; readAt: number; bk: OpenBook; adj: number; closed: CT[]; marks: Mark[]; skipped: { t0: number; dir: number; e: number; text: string }[]; dots?: { e: number; dot: string }[];
  whole: { t: number; whole: number }[]; tiles: { closed: number; open: number; stops: number; tgt: number }; high: number | null; under?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), el = useRef<HTMLDivElement>(null);
  const [day, setDay] = useState(false);   // the whole trading day on the screen, from the market's open to its close
  const [tf, setTf] = useState(5), [L, setL] = useState<Record<Layer, boolean>>(LAYER0), [zzDev, setZzDev] = useState<number | "">("");
  const [fs, setFs] = useState(false), [fsMore, setFsMore] = useState(false), [sel, setSel] = useState<string | null>(null), [tool, setTool] = useState<"" | "ruler" | "hline">("");
  const [hl, setHl] = useState<number[]>([]), [ruler, setRuler] = useState<{ a: { t: number; p: number }; b: { t: number; p: number } | null } | null>(null);
  const [hover, setHover] = useState<{ t: number; o: number; h: number; l: number; c: number; v: number; p: number | null } | null>(null);
  const [sec, setSec] = useState(0), [duka, setDuka] = useState<Map<number, number>>(new Map());
  const [aset, setAset] = useState<AlertSet>(loadSet), [log, setLog] = useState<LogRow[]>([]), [showA, setShowA] = useState(false), [showL, setShowL] = useState(false), [showLog, setShowLog] = useState(false);
  const [toast, setToast] = useState<string[]>([]);
  // the price every second (user 23 Dec): /api/live-tick (the MT5 tick feed on the VPS), read while the tab is shown and the market
  // is open; a price older than 15 s counts as none (the chart then stays on the 1-minute candles). raw = the broker's mid, mins =
  // its mid at the close of the last minutes (to measure its distance to the TradingView closes)
  const [tick, setTick] = useState<{ px: number; t: number; raw: number; bid: number; ask: number; sym: string; mins: [number, number][]; hl: [number, number, number][] } | null>(null), [tickErr, setTickErr] = useState("");
  useEffect(() => {
    let busy = false;
    const read = async () => {
      if (busy || document.visibilityState !== "visible" || !marketOpen(Date.now())) return; busy = true;
      try { const j = await (await fetch("/api/live-tick", { cache: "no-store" })).json() as { px: number | null; bid?: number | null; ask?: number | null; t: number | null; age: number | null; sym: string | null; mins?: [number, number][]; hl?: [number, number, number][]; err: string | null };
        if (j.px != null && j.t != null && j.age != null && j.age < 15000) { setTick({ px: j.px, raw: j.px, bid: j.bid ?? j.px, ask: j.ask ?? j.px, t: j.t, sym: j.sym ?? "MT5", mins: j.mins ?? [], hl: j.hl ?? [] }); setTickErr(""); } else { setTick(null); setTickErr(j.err ?? "no new price"); }
      } catch { setTick(null); setTickErr("not reachable"); } finally { busy = false; }
    };
    void read(); const id = setInterval(read, 1000); return () => clearInterval(id);
  }, []);
  // the product's demo account (user 29 Dec): its trades as the EA booked them, read every 5 s while the tab is shown (every minute
  // while the market is shut); the result of every second is worked out from the broker's bid and ask
  const [demo, setDemo] = useState<DemoLive | null>(null), [demoErr, setDemoErr] = useState("");
  useEffect(() => {
    let stop = false, busy = false, at = 0; setDemo(null); setDemoErr("");
    const read = async () => {
      if (busy || document.visibilityState !== "visible" || Date.now() - at < (marketOpen(Date.now()) ? 4500 : 60000)) return; busy = true; at = Date.now();
      try { const r = await fetch(`/api/demo-live?p=${product}`, { cache: "no-store" }), j = await r.json(); if (!r.ok) throw new Error(j.error ?? `error ${r.status}`); if (!stop) { setDemo(j as DemoLive); setDemoErr(""); } }
      catch (e) { if (!stop) setDemoErr(e instanceof Error ? e.message : "not reachable"); } finally { busy = false; }
    };
    void read(); const id = setInterval(read, 1000); return () => { stop = true; clearInterval(id); };
  }, [product]);
  useEffect(() => { const s = mem("gd-live", { tf: 5, L: LAYER0, hl: [] as number[], day: false }); setTf(s.tf); setDay(!!s.day); setL({ ...LAYER0, ...s.L }); setHl(s.hl ?? []); setLog(loadLog()); }, []);
  useEffect(() => { memSet("gd-live", { tf, L, hl, day }); }, [tf, L, hl, day]);
  useEffect(() => { const id = setInterval(() => setSec(Date.now()), 1000); return () => clearInterval(id); }, []);
  const rows = useMemo(() => liveRows(bk, adj, keepQ), [bk, adj, keepQ]);

  // the candles of the timeframe, the M5 EMA at each one, the profiles and the ZigZag
  const [hists, setHists] = useState<Record<number, Hist>>({}), [histErr, setHistErr] = useState("");
  const firstM = candles.length ? candles[0].m : 0, lastM = candles.length ? candles[candles.length - 1].m : 0;
  // where the server's candles end and the page's begin: a midnight (UTC) the page has candles from, the same one for a day or two
  const histTo = useMemo(() => { if (!firstM) return 0; const d = Math.floor(lastM / 1440) * 1440;
    return d - 1440 >= firstM ? d - 1440 : d >= firstM ? d : lastM - firstM > 120 ? Math.ceil(firstM / 60) * 60 + 60 : firstM; }, [firstM, lastM]);
  const H = hists[tf], hRef = useRef(hists); hRef.current = hists;
  useEffect(() => {
    if (!histTo || hRef.current[tf]?.before === histTo) { setHistErr(""); return; } let stop = false, id: ReturnType<typeof setTimeout> | undefined; setHistErr("");
    const read = async () => {
      try { const n = await readHist(tf, histTo); if (!stop) { setHists((x) => ({ ...x, [tf]: x[tf] ? older(x[tf], n) : n })); setHistErr(""); } }
      catch (e) { if (!stop) { setHistErr(e instanceof Error ? e.message : "not reachable"); id = setTimeout(() => { void read(); }, 20000); } }
    };
    void read(); return () => { stop = true; clearTimeout(id); };
  }, [tf, histTo]);
  // used only when they reach the page's own candles without a hole (a wrong ATR would look like a right one)
  const hOk = !!H && !!firstM && firstM <= H.before && lastM >= H.before && (firstM === H.before || H.end >= firstM);
  const B = useMemo(() => (hOk && H ? joinBars(H.b, bars(candles.filter((c) => c.m >= H.before), tf)) : bars(candles, tf)), [candles, tf, hOk, H]);
  const E5 = useMemo(() => (hOk && H ? ema5At(candles.filter((c) => c.m >= H.before), H.ema) : ema5At(candles)), [candles, hOk, H]);
  const I = useMemo(() => (hOk && H && B.length ? indOf(H.ind, B) : null), [hOk, H, B]);
  const indBad = histErr || (H && firstM && !hOk && H.before === histTo ? "they end before the page's own candles" : "");
  const day0 = useMemo(() => { // the trading day's start (17:00 New York) of the last candle, in minutes; its open = the first candle at or after 18:05
    if (!lastM) return 0; const ny = nyMinuteOfDay(lastM * 60000), back = (ny - 17 * 60 + 1440) % 1440; return lastM - back; }, [lastM]);
  const VP = useMemo<Profile | null>(() => (L.vp && day0 ? profile(candles, day0, lastM) : null), [L.vp, candles, day0, lastM]);
  const VPp = useMemo<Profile | null>(() => (L.vpPrev && day0 ? profile(candles, day0 - 1440, day0 - 1) : null), [L.vpPrev, candles, day0]);
  const dev = zzDev === "" ? zzDefault(B.length ? B[B.length - 1].c : 4000, tf) : Number(zzDev);
  const ZZ = useMemo(() => (L.zz ? zigzag(B, dev) : []), [L.zz, B, dev]);
  const dayOpen = useMemo(() => candles.find((c) => c.m >= day0 + 65) ?? null, [candles, day0]);
  // the last completed M5 candle (for "second close 1 of 2" and its alert)
  const m5Close = useMemo(() => { const b5 = bars(candles, 5); for (let i = b5.length - 1; i >= 0; i--) if (b5[i].last >= b5[i].m + 4) return { m: b5[i].m, c: b5[i].c }; return null; }, [candles]);
  const status = (r: LiveRow) => r.sc && r.m5Stop != null && m5Close && m5Close.m * 60000 >= r.t0 && (m5Close.c - r.m5Stop) * r.dir < 0 ? "second close 1 of 2"
    : r.hit ? (r.exit === "Run" || r.exit === "Split" || r.exit === "Guard" ? "runner" : "first target hit") : "waiting";
  // 29 Dec (user): a trade ends on the page once the minute is over, while the demo account's order at the broker closes it in that second.
  // Until then the table says that the price is there: from the live price of the running minute, then from that minute's own candle (which
  // decides: not reached there = waiting again). The entry minute does not count, a stop that needs an M5 close is not one on touch
  const reached = (r: LiveRow): "target" | "stop" | null => {
    const st = r.emg ?? (r.sc ? null : r.stop), m0 = Math.floor(r.t0 / 60000), at = (b: { m: number; h: number; l: number }) => {
      if (b.m <= m0) return null;
      if (st != null && (r.dir === 1 ? b.l <= st : b.h >= st)) return "stop" as const;
      return !r.hit && r.t1 != null && (r.dir === 1 ? b.h >= r.t1 : b.l <= r.t1) ? "target" as const : null; };
    const c = candles[candles.length - 1], got = c ? at(c) : null; if (got) return got;
    for (const b of secs.current) if (b.m > lastM) { const x = at(b); if (x) return x; }
    return null;
  };

  // the Dukascopy ticks per minute (tick_summary XAUUSD_DUKA), read when that layer is on, for the days on the chart
  useEffect(() => {
    if (!L.duka || !candles.length) return; let stop = false;
    (async () => { const from = new Date(candles[0].m * 60000).toISOString(), out = new Map<number, number>();
      for (let k = 0; k < 10; k++) { const { data, error } = await supabase.from("tick_summary").select("m,ticks").eq("symbol", "XAUUSD_DUKA").gte("m", from).order("m").range(k * 1000, k * 1000 + 999);
        if (error || !data) break; for (const x of data as { m: string; ticks: number }[]) out.set(Math.floor(Date.parse(x.m) / 60000), Number(x.ticks)); if (data.length < 1000) break; }
      if (!stop) setDuka(out); })();
    return () => { stop = true; };
  }, [L.duka, candles.length ? candles[0].m : 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // what the RSI / ATR boxes draw: the values of the closed candles (I) and of the ones the live price is in (N); cur = the crosshair
  const ib = useRef<{ B: Bar[]; tf: number; I: ReturnType<typeof indOf> | null; N: IndNow[] } | null>(null), ibL = useRef(L), cur = useRef<{ x: number; m: number } | null>(null); ibL.current = L;
  const paneH = () => (el.current?.clientHeight ?? 500) - (api.current?.chart.timeScale().height() ?? 26);
  const inBox = (y: number) => { const P = paneH(), Q = boxes(P, ibL.current); return Q.ind > 0 && y >= Q.y0 && y < Q.y0 + Q.ind; };
  // the room of the candles and of the volume above the boxes (the same pixels as without them)
  const hasDuka = useRef(false); hasDuka.current = L.duka && duka.size > 0;
  const room = () => {
    const A = api.current; if (!A) return; const P = Math.max(160, paneH()), Q = boxes(P, ibL.current), P0 = P - Q.ind, d = hasDuka.current, f = (px: number) => Math.min(0.9, Math.max(0, px / P));
    A.chart.priceScale("right").applyOptions({ scaleMargins: { top: f(0.08 * P0), bottom: f(0.2 * P0 + Q.ind) } });
    A.chart.priceScale("v").applyOptions({ scaleMargins: { top: 1 - f((d ? 0.24 : 0.16) * P0 + Q.ind), bottom: f((d ? 0.08 * P0 : 0) + Q.foot + Q.ind) } });
    A.chart.priceScale("d").applyOptions({ scaleMargins: { top: 1 - f(0.16 * P0 + Q.ind), bottom: f(Q.foot + Q.ind) } });
  };
  const jr = useRef<JudgeData | null>(null); jr.current = judge;
  // version 5 only while its reading is the newest one that should be there: without it version 4 stands alone, as before
  const five5 = five && freshOf(five, sec || Date.now(), marketOpen(sec || Date.now())).fresh ? five : null, j5r = useRef<Five | null>(null); j5r.current = five5;
  // room for the Judge's zones to the right of the price: the whole 4 hours where the width allows it, at most 30% of it (none without the Judge)
  const jWant = judge && L.judge ? Math.ceil(240 / tf) + 2 : 8, jWantR = useRef(8); jWantR.current = jWant;
  const jRoom = () => Math.max(8, Math.min(jWantR.current, Math.floor((el.current?.clientWidth ?? 0) * 0.3 / 7)));
  useEffect(() => { const A = api.current; if (!A) return; A.chart.timeScale().applyOptions({ rightOffset: jRoom() }); if (follow.current) A.chart.timeScale().scrollToRealTime(); }, [jWant, tf]);
  useEffect(() => { try { api.current?.chart.applyOptions({}); } catch { /* removed */ } }, [judge, five5, L.judge, L.judge2, L.judgeE, L.judge4, L.judgeW]);
  // ---- the chart (made once) ----
  const api = useRef<{ chart: LC.IChartApi; cs: LC.ISeriesApi<"Candlestick">; vs: LC.ISeriesApi<"Histogram">; ds: LC.ISeriesApi<"Histogram">; es: LC.ISeriesApi<"Line">; as: LC.ISeriesApi<"Histogram">; zs: LC.ISeriesApi<"Line">; rs: LC.ISeriesApi<"Line">; lines: LC.IPriceLine[]; vp: { P: Profile | null; on: boolean; t0: number }; st: { segs: Seg[]; on: boolean }; ss: { segs: { t0: LC.UTCTimestamp; t1: LC.UTCTimestamp | null; tl: LC.UTCTimestamp; s: Session; lab: string }[]; on: boolean; next: NextSess[]; last: number; o0: number; tf: number }; fs: { s: LC.ISeriesApi<"Line">; key: string; day: number; t: number[] } } | null>(null);
  useEffect(() => {
    if (!el.current) return;
    const css = (n: string, d: string) => { const v = getComputedStyle(el.current!).getPropertyValue(n).trim(); return v || d; };
    const chart = LC.createChart(el.current, { autoSize: true, layout: { background: { color: "transparent" }, textColor: css("--gd-muted", "#9aa"), fontFamily: "inherit", fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: css("--gd-grid", "#223") } }, rightPriceScale: { borderColor: css("--gd-border", "#334"), scaleMargins: { top: 0.08, bottom: 0.2 } },
      timeScale: { borderColor: css("--gd-border", "#334"), timeVisible: true, secondsVisible: false, tickMarkFormatter: () => "", rightOffset: jRoom(), barSpacing: 7, minBarSpacing: 0.5, allowShiftVisibleRangeOnWhitespaceReplacement: true },
      crosshair: { mode: LC.CrosshairMode.Normal }, handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: true },
      handleScale: { axisPressedMouseMove: { time: true, price: true }, axisDoubleClickReset: { time: true, price: true }, mouseWheel: true, pinch: true },
      localization: { priceFormatter: (p: number) => p.toFixed(2), timeFormatter: (t: LC.Time) => spanOf(Number(t) / 60 - PKT, ib.current?.tf ?? 1) } });
    const as = chart.addHistogramSeries({ priceScaleId: "asia", lastValueVisible: false, priceLineVisible: false, color: "rgba(212,167,44,0.10)" });
    chart.priceScale("asia").applyOptions({ scaleMargins: { top: 0, bottom: 0 }, visible: false });
    const cs = chart.addCandlestickSeries({ upColor: css("--gd-up", "#4CCB8B"), downColor: css("--gd-dn", "#FF6B6B"), wickUpColor: css("--gd-up", "#4CCB8B"), wickDownColor: css("--gd-dn", "#FF6B6B"), borderVisible: false, priceFormat: { type: "price", precision: 2, minMove: 0.01 } });
    const vs = chart.addHistogramSeries({ priceScaleId: "v", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false, color: "rgba(150,160,170,0.35)" });
    chart.priceScale("v").applyOptions({ scaleMargins: { top: 0.84, bottom: 0 }, visible: false });
    const ds = chart.addHistogramSeries({ priceScaleId: "d", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false, color: "rgba(92,168,255,0.45)" });
    chart.priceScale("d").applyOptions({ scaleMargins: { top: 0.84, bottom: 0 }, visible: false });
    const es = chart.addLineSeries({ color: "#2962FF", lineWidth: 1, priceLineVisible: false, lastValueVisible: true, title: "M5 EMA 50", crosshairMarkerVisible: false });
    const zs = chart.addLineSeries({ color: css("--gd-buy", "#5CA8FF"), lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    const rs = chart.addLineSeries({ color: css("--gd-gold", "#D4A72C"), lineWidth: 2, lineStyle: LC.LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    // the volume profile in TradingView's Up/Down colours (up candles cyan, down candles pink), drawn from the trading day's
    // start to the right as TradingView's session profile; the value area stronger, the rest faded
    const vp = { P: null as Profile | null, on: false, t0: 0 as number };
    // 31 Dec (user): the times at the foot and their lines stand where a candle begins, not in its middle: so the line of 18:00 is the edge of the
    // hour boxes and of the sessions in every timeframe
    const marks = () => { const X = ib.current, n = X ? X.B.length - 1 : -1, ts = chart.timeScale(), x1 = n >= 0 ? ts.timeToCoordinate(T(X!.B[n].m)) : null, r = ts.getVisibleLogicalRange(); if (!X || x1 == null || !r) return [];
      const sp = ts.options().barSpacing, F = api.current?.fs.t ?? []; return axisMarks((i) => (i <= n ? X.B[i]?.m : F[i - n - 1]), Math.floor(r.from), Math.ceil(r.to) + 1, X.tf, sp, dayRef.current ? 44 : 64).map((k) => ({ x: x1 - (n - k.i) * sp - sp / 2, txt: k.txt })); };
    const none = "rgba(0,0,0,0)"; cs.attachPrimitive({ attached() {}, detached() {}, updateAllViews() {},
      timeAxisViews: () => marks().map((k) => ({ coordinate: () => k.x, text: () => k.txt, textColor: () => css("--gd-muted", "#9aa"), backColor: () => none, visible: () => k.x > 12 && k.x < chart.timeScale().width() - 12, tickVisible: () => false })),
      paneViews: () => [{ zOrder: () => "bottom" as const, renderer: () => ({ draw: (tg: { useMediaCoordinateSpace: (f: (s: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => void) => void }) => {
        tg.useMediaCoordinateSpace(({ context: c, mediaSize: Z }) => { c.fillStyle = css("--gd-grid", "#223"); for (const k of marks()) c.fillRect(edge(k.x), 0, 1, Z.height); }); } }) }] } as unknown as LC.ISeriesPrimitive<LC.Time>);
    cs.attachPrimitive({ attached() {}, detached() {}, updateAllViews() {}, paneViews: () => [{ zOrder: () => "bottom" as const, renderer: () => ({ draw: (tg: { useBitmapCoordinateSpace: (f: (s: { context: CanvasRenderingContext2D; bitmapSize: { width: number; height: number }; horizontalPixelRatio: number; verticalPixelRatio: number }) => void) => void }) => {
      const P = vp.P; if (!vp.on || !P) return;
      tg.useBitmapCoordinateSpace(({ context: c, bitmapSize: Z, horizontalPixelRatio: hr, verticalPixelRatio: r }) => { const Wd = Z.width * 0.3; c.save(); c.beginPath(); c.rect(0, headY() * r, Z.width, Z.height); c.clip();   // never behind the sessions
        const xs = chart.timeScale().timeToCoordinate(vp.t0 as LC.Time), x0 = xs == null ? 0 : Math.max(0, xs * hr);
        for (let b = 0; b < P.v.length; b++) { if (!P.v[b]) continue; const y1 = cs.priceToCoordinate(P.lo + (b + 1) * P.step), y0 = cs.priceToCoordinate(P.lo + b * P.step); if (y1 == null || y0 == null) continue;
          const len = (P.v[b] / P.mx) * Wd, lu = (P.vu[b] / P.mx) * Wd, inV = b >= P.dn && b <= P.up, y = Math.min(y0, y1) * r, h = Math.max(1, Math.abs(y0 - y1) * r - 1);
          c.globalAlpha = inV ? 0.75 : 0.3; c.fillStyle = "#26C6DA"; c.fillRect(x0, y, lu, h); c.fillStyle = "#F06292"; c.fillRect(x0 + lu, y, len - lu, h); }
        c.restore(); }); } }) }] } as unknown as LC.ISeriesPrimitive<LC.Time>);
    // the Golden Judge (only for a login that may see it): the zone of every hour, the newest one's 1 and 4 hours to the right of the price,
    // a red ring where an hour closed outside its zone, and the word of every hour as a line under the candles
    const jx = () => { const X = ib.current, n = X ? X.B.length - 1 : -1, x1 = n >= 0 ? chart.timeScale().timeToCoordinate(T(X!.B[n].m)) : null; if (!X || x1 == null) return null; const sp = chart.timeScale().options().barSpacing, B = X.B;
      return (m: number) => { const i = m >= B[n].m ? n + (m - B[n].m) / X.tf : (() => { const k = firstAt(B, m); return k > 0 && B[k].m > m ? k - 1 + Math.min(1, (m - B[k - 1].m) / X.tf) : k; })(); return x1 - (n - i) * sp - sp / 2; }; };
    const jZ = (y: JudgeData["rows"][number]) => WORDS[y.word].dir || y.word === "RANGING" ? css(`--gj-${WORDS[y.word].tone}`, "#888") : css("--gj-no", "#888");
    // 31 Dec (user): the boxes and their words stand under the row of the sessions, never behind it
    const headY = () => (ss.on && ss.segs.length ? STRIP_H + 2 : 0);
    // the edge of an hour on a whole pixel of the screen, and the thin lines of the hour boxes (outline: one line where two touch)
    const edge = (x: number) => { const r = window.devicePixelRatio || 1; return Math.round((x - 0.5) * r) / r; };
    const lines = (c: CanvasRenderingContext2D, B: HourBox[]) => { for (const l of outline(B)) { c.fillStyle = l.c; if (l.x0 === l.x1) c.fillRect(l.x0, l.y0, 1, l.y1 + 1 - l.y0); else c.fillRect(l.x0 + 1, l.y0, l.x1 - l.x0 - 1, 1); } };
    // version 5: a pale box for every hour as it was drawn at the full hour, with its size, a thick red frame where gold closed
    // outside, and the boxes of this quarter (or those redrawn after a break) from their own time on
    const boxes5 = (j: Five, c: CanvasRenderingContext2D, width: number, X: (m: number) => number) => {
      const a = atOf(j.rows); if (!a) return; const S = ibL.current, col = (t: number) => css(`--gj-${tone5(j.hours.find((h) => h.t === t))}`, "#888"), text = css("--gd-text", "#ddd");
      const box = (t: number, e: number, l: number | null | undefined, h: number | null | undefined, o: { c: string; fill?: number; line?: number; w?: number; dash?: number[] }) => { if (l == null || h == null) return null; const x0 = X(t / 60), x1 = X(e / 60); if (x1 < 0 || x0 > width) return null; const u = cs.priceToCoordinate(h), d = cs.priceToCoordinate(l); if (u == null || d == null) return null;
        if (o.fill) { c.globalAlpha = o.fill; c.fillStyle = o.c; c.fillRect(x0 + 1, u, x1 - x0 - 2, d - u); } if (o.line) { c.globalAlpha = o.line; c.strokeStyle = o.c; c.lineWidth = o.w ?? 1; c.setLineDash(o.dash ?? []); c.strokeRect(x0 + 1.5, u + 0.5, x1 - x0 - 3, d - u - 1); c.setLineDash([]); } c.globalAlpha = 1; return { x0, x1, u }; };
      const label = (s: string, x: number, y: number, mid = false) => { c.globalAlpha = 1; c.fillStyle = text; c.font = "600 11px sans-serif"; c.textAlign = mid ? "center" : "left"; c.fillText(s, x, y); };
      // 5.1 (31 Dec): the pale whole box (9 of 10) with the darker part (8 of 10) inside, from its reading on to the end of its hour, the hour that
      // runs too; the thick red frame only where the hour closed outside the whole box; both sizes, and why a box is wider or narrower
      const low = (y: number, rows: number) => Math.max(y, headY() + 12 + (rows - 1) * 13);   // a box that reaches above the pane: its words stay under the sessions
      const short = (w: string, px: number) => (w.length * 6 > px * 1.6 && w.length > 16 ? `${w.slice(0, 10).trimEnd()}… ${w.slice(-5)}` : w);
      // (31 Dec, team note) an hour ends where the next one begins, in the middle between two candles, on whole pixels of the screen: no gap, one
      // line where two touch (outline), the red frames on top of the thin lines
      const yc = (p: number) => { const v = cs.priceToCoordinate(p); return v == null ? null : Math.round(v); };
      const H5 = hourBoxes(j.rows).flatMap((y) => { const w = wholeOf(j.shown, y)!, a0 = X(y.t / 60), a1 = X(y.until_1h! / 60); if (a1 < 0 || a0 > width) return []; const u = yc(w.high), d = yc(w.low), iu = yc(y.high_1h!), id = yc(y.low_1h!); if (u == null || d == null || iu == null || id == null) return [];
        return [{ y, no: outside(j.shown, y, j.came[y.t]), q: { x0: a0, x1: a1, u: cs.priceToCoordinate(w.high)! }, z: { x0: edge(a0), x1: edge(a1), y0: u, y1: Math.max(u + 1, d - 1), c: col(y.t) }, iu, id }]; });
      for (const { z, iu, id } of H5) { c.fillStyle = z.c; c.globalAlpha = 0.05; c.fillRect(z.x0, z.y0, z.x1 - z.x0, z.y1 + 1 - z.y0); c.globalAlpha = 0.11; c.fillRect(z.x0, iu, z.x1 - z.x0, id - iu); }
      c.globalAlpha = 0.35; lines(c, H5.map((k) => k.z));
      c.globalAlpha = 1; c.strokeStyle = css("--gj-dn", "#F08A74"); c.lineWidth = 3; for (const { z, no } of H5) if (no) c.strokeRect(z.x0 + 0.5, z.y0 + 0.5, z.x1 - z.x0, z.y1 - z.y0);
      for (const { y, q } of H5) { if (q.x1 - q.x0 <= 24) continue;
        const z = sizesOf(j.shown, y), m = (q.x0 + q.x1) / 2, why = whyOf(y); let u = low(q.u - 4, (why ? 1 : 0) + (q.x1 - q.x0 > 60 ? 1 : 2)); if (why) { label(short(why, q.x1 - q.x0), m, u, true); u -= 13; } if (q.x1 - q.x0 > 60) label(`${z[0]} / ${z[1]}`, m, u, true); else { label(z[1], m, u, true); label(`${z[0]} /`, m, u - 12, true); } }
      if (S.judge4) { const w = j.hours[j.hours.length - 1]; for (const h of j.hours) box(h.t, h.t + 3600, h.low_1h, h.high_1h, { c: text, line: 0.7, dash: [3, 3] }); if (w) box(w.t, endOf(w.t, 4), w.low_4h, w.high_4h, { c: text, line: 0.5, dash: [3, 3] }); }
      const b = a.b, k = col(a.x.hour); if (S.judgeE && b.until_end) box(b.t, b.until_end, b.low_end, b.high_end, { c: k, line: 0.7, dash: [2, 4] }); if (S.judge2 && b.until_2h) box(b.t, b.until_2h, b.low_2h, b.high_2h, { c: k, fill: 0.05, line: 0.7, dash: [6, 3] });
      const f = b.until_4h ? box(b.t, b.until_4h, b.low_4h, b.high_4h, { c: k, fill: 0.09, line: 0.5 }) : null; if (b.until_4h) box(b.t, b.until_4h, b.low_4h_inner, b.high_4h_inner, { c: k, fill: 0.13 });
      const n = b.until_1h ? box(b.t, b.until_1h, b.low_1h, b.high_1h, { c: k, fill: 0.2, line: 1 }) : null, q = f ?? n; if (q) { let y = low(q.u - 5, (a.x.release_ahead && a.x.release_title && a.x.release_at ? 1 : 0) + (a.redrawn || (whyOf(a.x) && a.x.t % 3600) ? 1 : 0) || 1); if (a.x.release_ahead && a.x.release_title && a.x.release_at) { label(`${a.x.release_title} ${pktOf(a.x.release_at)}`, q.x0 + 3, y); y -= 13; } if (a.redrawn) { label(`redrawn ${pktOf(a.redrawn.t)}`, q.x0 + 3, y); y -= 13; } const why = whyOf(a.x); if (why && !a.redrawn && a.x.t % 3600) label(why, q.x0 + 3, y); }
      const wb = wholeOf(j.shown, b); if (wb && b.until_1h) box(b.t, b.until_1h, wb.low, wb.high, { c: k, line: 1, dash: [4, 3] }); };
    cs.attachPrimitive({ attached() {}, detached() {}, updateAllViews() {}, paneViews: () => [{ zOrder: () => "bottom" as const, renderer: () => ({ draw: (tg: { useMediaCoordinateSpace: (f: (s: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => void) => void }) => {
      const j = jr.current, j5 = j5r.current; if ((!j && !j5) || !ibL.current.judge) return;
      tg.useMediaCoordinateSpace(({ context: c, mediaSize: Z }) => { const X = jx(); if (!X) return; c.save(); c.beginPath(); c.rect(0, headY(), Z.width, Z.height); c.clip();
        if (j5) { boxes5(j5, c, Z.width, X); c.restore(); return; } if (!j) { c.restore(); return; }
        const zone = (y: JudgeData["rows"][number], e: number, l: number | null, h: number | null, op: number, st: number) => { if (l == null || h == null) return; const a = X(y.t / 60), b = X(e / 60); if (b < 0 || a > Z.width) return; const u = cs.priceToCoordinate(h), d = cs.priceToCoordinate(l); if (u == null || d == null) return;
          c.fillStyle = c.strokeStyle = jZ(y); c.globalAlpha = op; c.fillRect(a + 1, u, b - a - 2, d - u); c.globalAlpha = st; c.lineWidth = 1; c.strokeRect(a + 1.5, u + 0.5, b - a - 3, d - u - 1); };
        // the closed hours touch each other here too, with one line between them; the newest reading as before
        const past = j.rows.slice(0, -1).flatMap((y) => { const x0 = edge(X(y.t / 60)), x1 = edge(X(endOf(y.t, 1) / 60)), u = y.high_1h == null ? null : cs.priceToCoordinate(y.high_1h), d = y.low_1h == null ? null : cs.priceToCoordinate(y.low_1h); return u == null || d == null || x1 < 0 || x0 > Z.width ? [] : [{ x0, x1, y0: Math.round(u), y1: Math.max(Math.round(u) + 1, Math.round(d) - 1), c: jZ(y) }]; });
        c.globalAlpha = 0.08; for (const z of past) { c.fillStyle = z.c; c.fillRect(z.x0, z.y0, z.x1 - z.x0, z.y1 + 1 - z.y0); } c.globalAlpha = 0.35; lines(c, past);
        const y = j.rows[j.rows.length - 1]; if (y) { zone(y, endOf(y.t, 4), y.low_4h, y.high_4h, 0.1, 0.5); zone(y, endOf(y.t, 1), y.low_1h, y.high_1h, 0.24, 1); }
        c.restore(); }); } }) }] } as unknown as LC.ISeriesPrimitive<LC.Time>);
    cs.attachPrimitive({ attached() {}, detached() {}, updateAllViews() {}, paneViews: () => [{ zOrder: () => "top" as const, renderer: () => ({ draw: (tg: { useMediaCoordinateSpace: (f: (s: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => void) => void }) => {
      const j = jr.current, j5 = j5r.current; if (!j || (!ibL.current.judge && !ibL.current.judgeW)) return;
      tg.useMediaCoordinateSpace(({ context: c, mediaSize: Z }) => { const X = jx(); if (!X) return; const foot = boxes(Z.height, ibL.current).y0; c.save();
        for (const y of j.rows) { const e = endOf(y.t, 1), a = X(y.t / 60), b = X(e / 60); if (b < 0 || a > Z.width) continue;
          if (!j5 && ibL.current.judge && y.r.in_1h === false && y.r.close_1h != null) { const q = cs.priceToCoordinate(y.r.close_1h); if (q != null) { c.strokeStyle = css("--gj-dn", "#F08A74"); c.lineWidth = 2; c.beginPath(); c.arc(b - 2, q, 5, 0, 7); c.stroke(); } }
          if (ibL.current.judgeW) { c.fillStyle = j5 ? css(`--gj-${tone5(y)}`, "#888") : jZ(y); c.globalAlpha = j5 ? 1 : WORDS[y.word].dir ? [0.35, 0.55, 0.8, 1][y.strength] : 1; c.fillRect(a + 1, foot - 9, Math.max(1, b - a - 2), 6); c.globalAlpha = 1; } }
        c.restore(); }); } }) }] } as unknown as LC.ISeriesPrimitive<LC.Time>);
    // the RSI and ATR boxes, drawn over the foot of the pane and of the price scale (so no price line, name or price of the candles shows
    // there); moved and zoomed with the candles, each scaled to what is on the screen
    type Ctx = { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }; type Tg = { useMediaCoordinateSpace: (f: (s: Ctx) => void) => void };
    const seen = () => { const X = ib.current, r = chart.timeScale().getVisibleRange(); if (!X || !r || !X.B.length) return null;
      const n = X.B.length - 1, at = (i: number) => (i < n ? { m: X.B[i].m, rsi: X.I?.rsi[i] ?? null, atr: X.I?.atr[i] ?? null } : X.N[i - n]), all = n + X.N.length;
      const m0 = Number(r.from) / 60 - PKT, m1 = Number(r.to) / 60 - PKT, out: IndNow[] = [];
      for (let i = Math.max(0, firstAt(X.B, m0) - 1); i < all; i++) { const v = at(i); if (!v) break; out.push(v); if (v.m > m1) break; }
      return { v: out, now: X.N[X.N.length - 1] ?? null }; };
    const scale = (v: IndNow[], k: "rsi" | "atr") => { let lo = Infinity, hi = -Infinity; for (const x of v) { const y = x[k]; if (y == null) continue; if (y < lo) lo = y; if (y > hi) hi = y; }
      if (k === "rsi") { lo = Math.min(lo, 27); hi = Math.max(hi, 73); } if (!(hi >= lo)) return null; const pad = (hi - lo || hi || 1) * 0.08; return { lo: lo - pad, hi: hi + pad }; };
    const yOf = (v: number, z: { lo: number; hi: number }, [a, b]: [number, number]) => b - 3 - ((v - z.lo) / (z.hi - z.lo)) * (b - a - 6);
    const KS: ["rsi" | "atr", string, string][] = [["rsi", "RSI 14", RSI_COL], ["atr", "ATR 14", ATR_COL]];
    cs.attachPrimitive({ attached() {}, detached() {}, updateAllViews() {},
      paneViews: () => [{ zOrder: () => "top" as const, renderer: () => ({ draw: (tg: Tg) => tg.useMediaCoordinateSpace(({ context: c, mediaSize: Z }) => {
        const Q = boxes(Z.height, ibL.current); if (!Q.ind) return; const S = seen(), ts = chart.timeScale(), ink = css("--gd-text", "#e6edeb"), mute = css("--gd-muted", "#9aa"), edge = css("--gd-border", "#334");
        c.save(); c.fillStyle = css("--gd-card", "#121d22"); c.fillRect(0, Q.y0, Z.width, Z.height - Q.y0); c.font = "11px sans-serif"; c.textBaseline = "top";
        for (const [k, name, col] of KS) { const q = Q[k]; if (!q) continue;
          c.strokeStyle = edge; c.lineWidth = 1; c.setLineDash([]); c.beginPath(); c.moveTo(0, Math.round(q[0]) + 0.5); c.lineTo(Z.width, Math.round(q[0]) + 0.5); c.stroke();
          const z = S ? scale(S.v, k) : null;
          if (S && z) { c.save(); c.beginPath(); c.rect(0, q[0] + 1, Z.width, q[1] - q[0] - 1); c.clip();
            if (k === "rsi") { const a = yOf(70, z, q), b = yOf(30, z, q); c.fillStyle = "rgba(142,107,224,0.10)"; c.fillRect(0, a, Z.width, b - a);
              c.strokeStyle = mute; c.globalAlpha = 0.55; c.setLineDash([3, 4]); for (const g of [70, 50, 30]) { const y = Math.round(yOf(g, z, q)) + 0.5; c.beginPath(); c.moveTo(0, y); c.lineTo(Z.width, y); c.stroke(); } c.globalAlpha = 1; c.setLineDash([]); }
            c.strokeStyle = col; c.lineWidth = 1.5; c.lineJoin = "round"; c.beginPath(); let on = false;
            for (const v of S.v) { const w = v[k], x = w == null ? null : ts.timeToCoordinate(T(v.m)); if (w == null || x == null) { on = false; continue; } const y = yOf(w, z, q); if (on) c.lineTo(x, y); else c.moveTo(x, y); on = true; }
            c.stroke(); c.restore(); }
          const X = cur.current, h = X && S ? S.v.find((v) => v.m === X.m) : null, val = (h ?? S?.now)?.[k] ?? null, txt = `${name} · ${TFS.find((t) => t[1] === ib.current?.tf)?.[0] ?? ""}  `, w = c.measureText(txt).width, num = val == null ? "…" : k === "atr" ? `$${val.toFixed(2)}` : val.toFixed(2);
          c.fillStyle = css("--gd-card", "#121d22"); c.globalAlpha = 0.8; c.fillRect(3, q[0] + 3, w + c.measureText(num).width + 8, 15); c.globalAlpha = 1;
          c.fillStyle = mute; c.fillText(txt, 6, q[0] + 5); c.fillStyle = ink; c.fillText(num, 6 + w, q[0] + 5); }
        if (cur.current) { c.strokeStyle = mute; c.lineWidth = 1; c.setLineDash([4, 4]); c.beginPath(); const x = Math.round(cur.current.x) + 0.5; c.moveTo(x, Q.y0); c.lineTo(x, Z.height); c.stroke(); }
        c.restore(); }) }) }],
      priceAxisPaneViews: () => [{ zOrder: () => "top" as const, renderer: () => ({ draw: (tg: Tg) => tg.useMediaCoordinateSpace(({ context: c, mediaSize: Z }) => {
        const Q = boxes(Z.height, ibL.current); if (!Q.ind) return; const S = seen(), mute = css("--gd-muted", "#9aa"), edge = css("--gd-border", "#334");
        c.save(); c.fillStyle = css("--gd-card", "#121d22"); c.fillRect(1, Q.y0, Z.width - 1, Z.height - Q.y0); c.font = "11px sans-serif"; c.textBaseline = "middle"; c.textAlign = "center";
        for (const [k, , col] of KS) { const q = Q[k]; if (!q) continue; c.strokeStyle = edge; c.lineWidth = 1; c.beginPath(); c.moveTo(0, Math.round(q[0]) + 0.5); c.lineTo(Z.width, Math.round(q[0]) + 0.5); c.stroke();
          const z = S ? scale(S.v, k) : null; if (!S || !z) continue; const now = S.now?.[k] ?? null, yN = now == null ? null : Math.min(q[1] - 9, Math.max(q[0] + 9, yOf(now, z, q)));
          for (const g of k === "rsi" ? [70, 50, 30] : [z.hi - (z.hi - z.lo) * 0.15, z.lo + (z.hi - z.lo) * 0.15]) { const y = yOf(g, z, q); if (yN != null && Math.abs(y - yN) < 14) continue; c.fillStyle = mute; c.fillText(k === "rsi" ? String(g) : g.toFixed(2), Z.width / 2, y); }
          if (now != null && yN != null) { c.fillStyle = col; c.fillRect(1, yN - 8, Z.width - 1, 16); c.fillStyle = "#fff"; c.fillText(now.toFixed(2), Z.width / 2, yN + 0.5); } }
        c.restore(); }) }) }] } as unknown as LC.ISeriesPrimitive<LC.Time>);
    // the market condition strip at the foot of the pane, moved and zoomed with the candles (the colours follow the light / dark theme)
    const st = { segs: [] as Seg[], on: false };
    cs.attachPrimitive({ attached() {}, detached() {}, updateAllViews() {}, paneViews: () => [{ zOrder: () => "top" as const, renderer: () => ({ draw: (tg: { useMediaCoordinateSpace: (f: (s: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => void) => void }) => {
      if (!st.on || !st.segs.length || !el.current) return;
      const fill: Record<string, string> = { Bull: css("--gd-dot-bull", "#24476a"), Bear: css("--gd-dot-bear", "#5b2c38"), Range: css("--gd-dot-range", "#384349") }, ink = css("--gd-text", "#e6edeb"), ts = chart.timeScale();
      tg.useMediaCoordinateSpace(({ context: c, mediaSize: Z }) => { const y = Z.height - STRIP_H - 1;
        c.font = "10.5px sans-serif"; c.textBaseline = "middle";
        const half = ts.options().barSpacing / 2;
        for (const s of st.segs) { const a0 = ts.timeToCoordinate(s.t0), b0 = s.t1 != null ? ts.timeToCoordinate(s.t1) : null, bl = ts.timeToCoordinate(s.tl);
          if (a0 == null) continue; const a = a0 - half, b = b0 != null ? b0 - half : bl != null ? bl + half : null;
          if (b == null || b < 0 || a > Z.width) continue; const x = Math.max(0, a), w = Math.min(Z.width, b) - x - 1; if (w <= 0) continue;
          const now = s.dot.split("→").pop() ?? "";
          c.globalAlpha = 1; c.fillStyle = fill[now] ?? fill.Range; c.beginPath(); c.roundRect(x, y, w, STRIP_H, 2); c.fill();
          if (s.dot.includes("→")) { c.save(); c.clip(); c.strokeStyle = ink; c.globalAlpha = 0.28; c.lineWidth = 2; c.beginPath();
            for (let h = x - STRIP_H; h < x + w; h += 6) { c.moveTo(h, y + STRIP_H); c.lineTo(h + STRIP_H, y); } c.stroke(); c.restore(); }
          if (w > c.measureText(s.dot).width + 8) { c.globalAlpha = 1; c.fillStyle = ink; c.fillText(s.dot, x + 4, y + STRIP_H / 2 + 0.5); } }
        c.globalAlpha = 1; }); } }) }] } as unknown as LC.ISeriesPrimitive<LC.Time>);
    // 23 Dec: the sessions at the top of the pane (Asian / London / New York as the page counts them), each from its first candle
    // to the next session's, with its PKT times
    const ss = { segs: [] as { t0: LC.UTCTimestamp; t1: LC.UTCTimestamp | null; tl: LC.UTCTimestamp; s: Session; lab: string }[], on: false, next: [] as NextSess[], last: 0, o0: 0, tf: 1 };
    cs.attachPrimitive({ attached() {}, detached() {}, updateAllViews() {}, paneViews: () => [{ zOrder: () => "top" as const, renderer: () => ({ draw: (tg: { useMediaCoordinateSpace: (f: (s: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => void) => void }) => {
      if (!ss.on || !ss.segs.length) return;
      const fill: Record<Session, string> = { asian: "rgba(212,167,44,0.30)", london: "rgba(41,98,255,0.26)", newyork: "rgba(171,71,188,0.26)" }, ink = css("--gd-text", "#e6edeb"), ts = chart.timeScale();
      tg.useMediaCoordinateSpace(({ context: c, mediaSize: Z }) => { const y = 1, half = ts.options().barSpacing / 2;
        c.font = "10.5px sans-serif"; c.textBaseline = "middle";
        // 30 Dec: right of the last candle by the minutes the market is open: the session now to its end, then the next two
        const xl = ss.next.length ? ts.timeToCoordinate(T(ss.last)) : null, X = (o: number) => xl! - half + ((o + ss.o0) / ss.tf) * half * 2;
        for (const g of ss.segs) { const a0 = ts.timeToCoordinate(g.t0), b0 = g.t1 != null ? ts.timeToCoordinate(g.t1) : null, bl = ts.timeToCoordinate(g.tl);
          if (a0 == null) continue; const a = a0 - half, b = b0 != null ? b0 - half : g.t1 == null && xl != null && ss.next[0].s === g.s ? X(ss.next[0].ob) : bl != null ? bl + half : null;
          if (b == null || b < 0 || a > Z.width) continue; const x = Math.max(0, a), w = Math.min(Z.width, b) - x - 1; if (w <= 0) continue;
          c.fillStyle = fill[g.s]; c.beginPath(); c.roundRect(x, y, w, STRIP_H, 2); c.fill();
          const t = w > c.measureText(g.lab).width + 8 ? g.lab : SESSION_LABELS[g.s];
          if (w > c.measureText(t).width + 8) { c.fillStyle = ink; c.fillText(t, x + 4, y + STRIP_H / 2 + 0.5); } }
        if (xl == null || xl > Z.width) return;
        // 31 Dec (user): each session only where it runs; the next one's name and time stand over the chart, beside the candle's clock
        for (const g of ss.next.slice(1)) { const x = Math.max(0, X(g.oa)), w = Math.min(Z.width, X(g.ob)) - x - 1;
          if (w > 0) { c.globalAlpha = 0.6; c.fillStyle = fill[g.s]; c.beginPath(); c.roundRect(x, y, w, STRIP_H, 2); c.fill(); c.globalAlpha = 1; }
          const t = [g.lab, g.short, SESSION_LABELS[g.s]].find((v) => w > c.measureText(v).width + 8); if (t) { c.fillStyle = ink; c.fillText(t, x + 4, y + STRIP_H / 2 + 0.5); } } }); } }) }] } as unknown as LC.ISeriesPrimitive<LC.Time>);
    // 31 Dec (user): the hours still to come as empty places after the last candle, so the foot of the chart carries their times
    const fs = { s: chart.addLineSeries({ priceScaleId: "asia", priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }), key: "", day: 0, t: [] as number[] };
    api.current = { chart, cs, vs, ds, es, as, zs, rs, lines: [], vp, st, ss, fs };
    chart.subscribeCrosshairMove((p) => {
      cur.current = p.time && p.point ? { x: chart.timeScale().timeToCoordinate(p.time) ?? p.point.x, m: Number(p.time) / 60 - PKT } : null;
      if (!p.time || !p.point) { setHover(null); return; }
      const d = p.seriesData.get(cs) as LC.CandlestickData | undefined, pr = inBox(p.point.y) ? null : cs.coordinateToPrice(p.point.y) ?? d?.close ?? null;
      if (!d) setHover(null); else setHover({ t: (Number(p.time) - PKT * 60) * 1000, o: d.open, h: d.high, l: d.low, c: d.close, v: 0, p: pr });
    });
    // 24 Dec (user: the live chart was gone at times): the browser can clear a canvas while the tab is in the background or short of
    // memory (its drawing context is lost); the chart only draws again on a change, so it is drawn again when the tab comes back,
    // the window gets the focus or a canvas gets its context back
    const redraw = () => { if (document.visibilityState === "visible") { try { chart.applyOptions({}); } catch { /* removed */ } } };
    document.addEventListener("visibilitychange", redraw); window.addEventListener("focus", redraw); window.addEventListener("pageshow", redraw);
    const ro = new ResizeObserver(() => { room(); setTimeout(() => dayFit.current(), 60); }); ro.observe(el.current);   // the boxes keep their pixels when the chart's height changes (full screen)
    const cvs = [...(el.current?.querySelectorAll("canvas") ?? [])]; for (const c of cvs) c.addEventListener("contextrestored", redraw);
    return () => { document.removeEventListener("visibilitychange", redraw); window.removeEventListener("focus", redraw); window.removeEventListener("pageshow", redraw);
      for (const c of cvs) c.removeEventListener("contextrestored", redraw); ro.disconnect(); chart.remove(); api.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the tools: a click places the ruler's points or a horizontal line
  const toolRef = useRef(tool); toolRef.current = tool;
  useEffect(() => {
    const A = api.current; if (!A) return;
    const h = (p: LC.MouseEventParams) => {
      if (!p.point || !p.time || inBox(p.point.y)) return; const pr = A.cs.coordinateToPrice(p.point.y); if (pr == null) return; const t = Number(p.time);
      if (toolRef.current === "hline") { setHl((x) => [...x, Math.round(pr * 100) / 100]); setTool(""); }
      else if (toolRef.current === "ruler") setRuler((r) => (!r || r.b ? { a: { t, p: pr }, b: null } : { a: r.a, b: { t, p: pr } }));
    };
    A.chart.subscribeClick(h); return () => A.chart.unsubscribeClick(h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the data ----
  const q15 = Math.floor(lastM / 15), NS = useMemo(() => (q15 ? nextSessions(q15 * 15) : []), [q15]);
  const follow = useRef(true), shown = useRef<{ tf: number; B: Bar[] } | null>(null);
  // the whole trading day on the screen: the places of its first and its last candle; put again at every new candle and at a new width, until the
  // chart is moved or zoomed by hand (touch = the last time a hand was on it) or "Now" is pressed
  const dayR = useRef<{ from: number; to: number } | null>(null), touch = useRef(0), dayBack = useRef(false), dayFit = useRef(() => {}), dayRef = useRef(false);
  dayFit.current = () => { const A = api.current, R = dayR.current; if (A && R) A.chart.timeScale().setVisibleLogicalRange(R); };
  const dayOn = day && tf <= 60, dayZoom = useRef(false); dayRef.current = dayOn;   // dayZoom = the candles still have the width of the whole day: "Now" gives them their own back
  useEffect(() => { if (dayOn) dayZoom.current = true; api.current?.chart.timeScale().applyOptions({ ...(dayBack.current ? { barSpacing: 7, rightOffset: jRoom() } : {}), minBarSpacing: dayOn ? 0.15 : 0.5, tickMarkMaxCharacterLength: dayOn ? 5 : 8, allowShiftVisibleRangeOnWhitespaceReplacement: !dayOn }); dayBack.current = false; }, [dayOn]);
  useEffect(() => { const e = el.current; if (!e) return; const h = (v: Event) => { if (v.type !== "pointermove" || (v as PointerEvent).buttons) touch.current = Date.now(); }, K = ["wheel", "pointermove", "touchmove"]; for (const k of K) e.addEventListener(k, h, { capture: true, passive: true }); return () => { for (const k of K) e.removeEventListener(k, h, { capture: true }); }; }, []);
  // the session of a candle's start, worked out once per half hour (three weeks of M1 are 20,000 candles)
  const sessMem = useRef(new Map<number, Session>()), sessAt = (m: number) => { const k = Math.floor(m / 30), x = sessMem.current; let s = x.get(k); if (!s) { s = sessionOf(new Date(m * 60000).toISOString()); x.set(k, s); } return s; };
  useEffect(() => {
    const A = api.current; if (!A || !B.length) return;
    const ts = A.chart.timeScale(), keep = ts.getVisibleLogicalRange(), atEnd = ts.scrollPosition() > -2;
    if (!hOk) ts.applyOptions({ fixLeftEdge: false });
    const lm = B[B.length - 1].m, NE = tf <= 60 && NS.length ? NS[NS.length - 1].b : 0, fk = `${tf}|${lm}|${NE}`;
    if (A.fs.key !== fk) { const F = NE ? comingBars(lm, NE, (m) => bucket(m, tf)) : { t: [], day: 0 }; A.fs.s.setData(F.t.map((m) => ({ time: T(m) }))); A.fs.key = fk; A.fs.day = F.day; A.fs.t = F.t; }
    A.cs.setData(B.map((b) => ({ time: T(b.m), open: b.o, high: b.h, low: b.l, close: b.c })));
    A.vs.setData(L.vol ? B.map((b) => ({ time: T(b.m), value: b.v, color: b.c >= b.o ? "rgba(76,203,139,0.35)" : "rgba(255,107,107,0.35)" })) : []);
    A.ds.setData(L.duka && duka.size ? B.map((b) => { let s = 0; for (let m = b.m; m < b.m + tf; m++) s += duka.get(m) ?? 0; return { time: T(b.m), value: s }; }) : []);
    room();   // the volume stands on the strip (and the RSI / ATR boxes) when they are on
    A.es.setData(L.ema ? B.map((b) => ({ time: T(b.m), value: E5.get(b.last) ?? b.e ?? b.c })) : []);
    A.as.setData(L.asia ? B.map((b) => { const hm = ((b.m + PKT) % 1440 + 1440) % 1440; return { time: T(b.m), value: hm >= 300 && hm < 540 ? 1 : 0 }; }) : []);
    A.zs.setData(ZZ.map(([i, v]) => ({ time: T(B[i].m), value: v })));
    A.vp.P = VP; A.vp.on = L.vp; A.vp.t0 = T(B.find((b) => b.m >= day0)?.m ?? day0);
    const dotAt = new Map(dots.map((d) => [Math.floor(d.e / 3600000), d.dot]));
    // the sessions: a new one where the session of a candle's start changes
    A.ss.on = L.sess; A.ss.segs = []; A.ss.next = L.sess && tf <= 60 ? NS : []; A.ss.last = B[B.length - 1].m; A.ss.o0 = q15 * 15 - A.ss.last; A.ss.tf = tf;   // o0 = from the last candle's start to the quarter of an hour the next sessions count from
    if (L.sess && tf <= 60) { const hmP = (m: number) => { const q = (((m + PKT) % 1440) + 1440) % 1440; return `${String(Math.floor(q / 60)).padStart(2, "0")}:${String(q % 60).padStart(2, "0")}`; };
      let i0 = 0;
      for (let i = 1; i <= B.length; i++) { const s0 = sessAt(B[i0].m);
        if (i < B.length && sessAt(B[i].m) === s0 && B[i].m - B[i - 1].m < 1440) continue;
        const end = i < B.length ? hmP(B[i - 1].m + tf) : NS[0]?.s === s0 ? hmOf(NS[0].b) : "now";   // the end of its last candle; now = the session's own end
        A.ss.segs.push({ t0: T(B[i0].m), t1: i < B.length ? T(B[i].m) : null, tl: T(B[i - 1].m), s: s0, lab: `${SESSION_LABELS[s0]} ${hmP(B[i0].m)}–${end} PKT` }); i0 = i; } }
    A.st.on = L.strip; A.st.segs = !L.strip ? [] : tf > 60 ? B.flatMap((b, i) => { const dot = dotAt.get(Math.floor(b.last / 60)); return dot ? [{ t0: T(b.m), t1: i + 1 < B.length ? T(B[i + 1].m) : null, tl: T(b.m), dot }] : []; })
      : dots.flatMap((d) => { const i0 = firstAt(B, d.e / 60000), i1 = firstAt(B, d.e / 60000 + 60);
      return d.dot && i1 > i0 ? [{ t0: T(B[i0].m), t1: i1 < B.length ? T(B[i1].m) : null, tl: T(B[i1 - 1].m), dot: d.dot }] : []; });
    // a new timeframe starts at the newest candle; else the same candles stay on the screen, also when older ones were put before them
    const was = shown.current, k = was && was.tf === tf && was.B.length ? was.B[was.B.length - 1].m : null, sh = was && k != null ? firstAt(B, k) - (was.B.length - 1) : 0; shown.current = { tf, B };
    // 31 Dec (user): another timeframe starts at its own size: a zoom made for the one before leaves two or three candles on the screen
    if (was && was.tf !== tf) { if (!dayOn) { ts.applyOptions({ barSpacing: 7 }); dayZoom.current = false; } A.chart.priceScale("right").applyOptions({ autoScale: true }); }
    dayR.current = day && tf <= 60 ? { from: firstAt(B, day0) - 0.5, to: B.length - 0.5 + A.fs.day } : null;
    if (dayR.current) { dayFit.current(); }
    else if (k == null) { follow.current = true; ts.scrollToRealTime(); }
    else if (keep && !atEnd && !follow.current) ts.setVisibleLogicalRange({ from: keep.from + sh, to: keep.to + sh }); else if (follow.current) ts.scrollToRealTime();
    if (hOk) ts.applyOptions({ fixLeftEdge: true });   // not past the first candle into empty space (without the older ones the few there are would be stretched)
  }, [B, E5, L, duka, tf, ZZ, VP, dots, day0, hOk, NS, day]);

  // the price lines: open trades, the day's open, the profiles, the lines placed by hand
  useEffect(() => {
    const A = api.current; if (!A) return;
    for (const l of A.lines) A.cs.removePriceLine(l); A.lines = [];
    const add = (price: number, color: string, style: LC.LineStyle, title: string, label = true, w: LC.LineWidth = 1) => A.lines.push(A.cs.createPriceLine({ price, color, lineWidth: w, lineStyle: style, axisLabelVisible: label, title }));
    const G = "#4CCB8B", R = "#FF6B6B";
    if (L.lines) for (const r of rows) { const c = (r.pl ?? 0) + r.part >= 0 ? G : R, on = !sel || sel === r.key, tag = `${SHORT[r.play]} ${tfName(r.tf)}`;
      if (!on) continue;
      add(r.e, c, LC.LineStyle.Solid, `${tag} entry`, sel === r.key);
      if (r.stop != null) add(r.stop, c, LC.LineStyle.Dashed, r.emg != null ? "M5-close stop" : "stop", sel === r.key);
      if (r.emg != null) add(r.emg, c, LC.LineStyle.SparseDotted, "emergency", sel === r.key);
      if (r.t1 != null && !r.hit) add(r.t1, c, LC.LineStyle.LargeDashed, "first target", sel === r.key); }
    if (L.open && dayOpen) add(dayOpen.o, "#8A9692", LC.LineStyle.Dotted, "day open 18:05 NY");
    if (L.vp && VP) { add(VP.poc, "#FF9800", LC.LineStyle.Solid, "dPOC", true, 2); add(VP.vah, "#FF9800", LC.LineStyle.Solid, "dVAH", true, 2); add(VP.val, "#FF9800", LC.LineStyle.Solid, "dVAL", true, 2); }
    if (L.vpPrev && VPp) { add(VPp.poc, "#D4A72C", LC.LineStyle.Dotted, "prev POC"); add(VPp.vah, "#8A9692", LC.LineStyle.Dotted, "prev VAH"); add(VPp.val, "#8A9692", LC.LineStyle.Dotted, "prev VAL"); }
    for (const p of hl) add(p, "#5CA8FF", LC.LineStyle.Solid, "line", true, 1);
  }, [rows, sel, L, dayOpen, VP, VPp, hl]);

  // the marks: entries in the side colour, closed trades green / red at their exit, switch-released and skipped trades named
  useEffect(() => {
    const A = api.current; if (!A) return;
    if (!L.marks) { A.cs.setMarkers([]); return; }
    const bt = (ms: number) => T(bucket(Math.floor(ms / 60000), tf)), first = B.length ? B[0].m * 60000 : Infinity;
    const out: LC.SeriesMarker<LC.Time>[] = [];
    for (const k of marks) {
      if (k.t0 >= first) out.push({ time: bt(k.t0), position: k.dir === 1 ? "belowBar" : "aboveBar", shape: k.dir === 1 ? "arrowUp" : "arrowDown", color: k.dir === 1 ? "#5CA8FF" : "#FF9A5C", text: k.sw?.length ? k.sw.map(short).join(", ") : "" });
      if (!k.open && k.x != null && k.x >= first) out.push({ time: bt(k.x), position: k.dir === 1 ? "aboveBar" : "belowBar", shape: "circle", color: k.v == null ? "#8A9692" : k.v > 0 ? "#4CCB8B" : k.v < 0 ? "#FF6B6B" : "#8A9692", text: k.v == null ? "" : money(k.v) });
    }
    for (const s of skipped) if (s.t0 >= first) out.push({ time: bt(s.t0), position: s.dir === 1 ? "belowBar" : "aboveBar", shape: "square", color: "#8A9692", text: `skip ${short(s.text)}` });
    // the same mark on the same candle once, with a count, so the names do not pile up
    const one = new Map<string, LC.SeriesMarker<LC.Time> & { n: number }>();
    for (const m of out) { const k = `${m.time}|${m.position}|${m.shape}|${m.color}|${m.text}`, o = one.get(k); if (o) o.n++; else one.set(k, { ...m, n: 1 }); }
    const merged = [...one.values()].map(({ n, ...m }) => (n > 1 ? { ...m, text: m.text ? `${m.text} ×${n}` : `×${n}` } : m));
    merged.sort((a, b) => Number(a.time) - Number(b.time));
    A.cs.setMarkers(merged);
  }, [marks, skipped, L.marks, tf, B]);

  // the ruler as a dashed line between its two points
  useEffect(() => { const A = api.current; if (!A) return; if (!ruler?.b) { A.rs.setData([]); return; }
    const [p, q] = ruler.a.t <= ruler.b.t ? [ruler.a, ruler.b] : [ruler.b, ruler.a]; A.rs.setData(p.t === q.t ? [] : [{ time: p.t as LC.UTCTimestamp, value: p.p }, { time: q.t as LC.UTCTimestamp, value: q.p }]); }, [ruler]);

  // ---- alerts at each new 1-minute close ----
  const { lots: lotsMode } = useContext(LotsCtx), viewKey = `${product}|${lotsMode}|${view}`;
  // 30 Dec: another product, lot mode or filter shows other trades: their state is learnt first, as when the page opens
  const M = useRef(newMemory()), viewRef = useRef(viewKey);
  useEffect(() => {
    if (viewRef.current !== viewKey) { viewRef.current = viewKey; M.current = newMemory(); setToast([]); }
    if (!candles.length) return;
    // (29 Dec: the gap as the last read of the candles found it, not as the clock says now: a tab that was hidden had read nothing)
    const now = Date.now(), gap = Math.floor(readAt / 60000) - lastM;
    const S: Snap = { now, px: bk.px, pxMin: lastM,
      open: rows.map((r) => ({ key: r.key, label: label(r), dir: r.dir, e: r.e, hit: r.hit, stop: r.stop, emg: r.emg, m5Stop: r.m5Stop, old: now - r.t0 > 1800000 })),
      closed: closed.map((t) => ({ key: `${t.r.tk ?? t.r.key}${t.q ? "|q" : ""}`, label: `${label({ play: t.play, tf: t.tf, dir: t.dir, lot: t.lot })}${t.q ? " (quarter)" : ""}`, v: t.v, old: now - t.x > 1800000 })),
      whole: whole.map((x) => ({ t: x.t, v: x.whole })), m5Close,
      feedGap: gap > 3 && marketOpen(now) && marketOpen((lastM + 1) * 60000) ? { from: lastM + 1, to: Math.floor(readAt / 60000) } : null, demo: null };
    const got = check(S, M.current, aset);
    if (!got.length) return;
    setLog(addLog(got.map((a) => ({ t: now, k: a.k, text: a.text }))));
    setToast((x) => [...got.map((a) => a.text), ...x].slice(0, 4));
    if (aset.sound) beep(got.some((a) => a.tone === "bad") ? "bad" : got.some((a) => a.tone === "good") ? "good" : "info");
    if (aset.notify) for (const a of got) notify(a.text);
  }, [candles, readAt, rows, closed, whole, m5Close, bk.px, lastM, aset, viewKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // the broker's distance to the TradingView (OANDA) closes: TradingView close - MT5 mid at the close of the newest minute both have;
  // until one is known the price is shown but the figures stay on the last 1-minute close
  const offRef = useRef<{ m: number; d: number } | null>(null);
  if (tick) { const cm = new Map(candles.slice(-15).map((c) => [c.m, c.c])), pm = Date.parse(bk.pxT);
    if (bk.px != null && Number.isFinite(pm)) cm.set(Math.floor(pm / 60000), bk.px);   // the figures' own price at their minute
    for (let i = tick.mins.length - 1; i >= 0; i--) { const [m, v] = tick.mins[i], c = cm.get(m); if (c != null) { if (!offRef.current || offRef.current.m < m) offRef.current = { m, d: Math.round((c - v) * 1000) / 1000 }; break; } }
    if (offRef.current) tick.px = Math.round((tick.raw + offRef.current.d) * 1000) / 1000; }
  const offset = offRef.current;
  // the price's own 1-minute candles: they stand in for the minutes the page has not read yet
  const secs = useRef<C1[]>([]);
  if (tick && offset) { const m = Math.floor(tick.t / 60000), q = secs.current, l = q[q.length - 1];
    if (l && l.m === m) { l.h = Math.max(l.h, tick.px); l.l = Math.min(l.l, tick.px); l.c = tick.px; } else if (!l || m > l.m) { q.push({ m, o: tick.px, h: tick.px, l: tick.px, c: tick.px }); if (q.length > 240) q.shift(); }
    // 29 Dec: and the minute's high and low of every MT5 tick: the page reads one price a second, a jump inside a second is in none of them
    for (const [k, h, lo] of tick.hl) { const b = q.find((x) => x.m === k); if (b) { b.h = Math.max(b.h, h + offset.d); b.l = Math.min(b.l, lo + offset.d); } } }
  // the forming candle, and its ATR and RSI, move with the price every second (the 1-minute candles redraw it when the next one arrives)
  const tail = useMemo(() => (B.length ? liveTail(B, tick ? secs.current : [], tf) : []), [tick, B, tf]);
  const N = useMemo<IndNow[]>(() => { let s = I?.before; return tail.map((b) => { if (!s) return { m: b.m, atr: null, rsi: null }; s = indStep(s, b); return { m: b.m, atr: atrOf(s), rsi: rsiOf(s) }; }); }, [I, tail]);
  const drawn = useRef<{ key: Bar[]; m: number } | null>(null);
  useEffect(() => {
    const A = api.current; if (!A || !B.length) return; ib.current = { B, tf, I, N };
    if (drawn.current?.key !== B) drawn.current = { key: B, m: B[B.length - 1].m };
    try { for (const b of tail) if (b.m >= drawn.current.m) { A.cs.update({ time: T(b.m), open: b.o, high: b.h, low: b.l, close: b.c }); drawn.current.m = b.m; } } catch { /* an older bar: the next minute redraws */ }
  }, [B, tf, I, N, tail]);
  // "within $2 of a stop" every second as well (only once the minute check has learned the state, so nothing old fires)
  useEffect(() => {
    if (!tick || !offRef.current || !M.current.seeded || !aset.near) return;
    const S: Snap = { now: tick.t, px: tick.px, pxMin: Math.floor(tick.t / 60000), open: rows.filter((r) => M.current.open.has(r.key)).map((r) => ({ key: r.key, label: label(r), dir: r.dir, e: r.e, hit: false, stop: r.stop, emg: r.emg, m5Stop: null })),
      closed: [], whole: [], m5Close: null, feedGap: null, demo: null };
    const got = check(S, M.current, { ...aset, open: false, t1: false }).filter((a) => a.k === "near");
    if (!got.length) return;
    setLog(addLog(got.map((a) => ({ t: tick.t, k: a.k, text: a.text }))));
    setToast((x) => [...got.map((a) => a.text), ...x].slice(0, 4));
    if (aset.sound) beep("bad");
    if (aset.notify) for (const a of got) notify(a.text);
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!toast.length) return; const id = setTimeout(() => setToast([]), 12000); return () => clearTimeout(id); }, [toast]);
  const setA = (p: Partial<AlertSet>) => setAset((x) => { const n = { ...x, ...p }; saveSet(n); return n; });

  // ---- fullscreen (the phone turns sideways) ----
  useEffect(() => { const x = () => { if (!document.fullscreenElement) setFs(false); }; document.addEventListener("fullscreenchange", x); return () => document.removeEventListener("fullscreenchange", x); }, []);
  const toggleFs = async () => {
    const on = !fs; setFs(on);
    try { if (on) { await box.current?.requestFullscreen?.(); await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.("landscape").catch(() => {}); }
      else if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* the box fills the window instead */ }
  };
  const toDay = () => { if (!dayOn) { setDay(true); return; } backNow(); };
  const backNow = () => { follow.current = true; if (dayZoom.current) { dayZoom.current = false; dayR.current = null; if (dayOn) { dayBack.current = true; setDay(false); } else api.current?.chart.timeScale().applyOptions({ barSpacing: 7, rightOffset: jRoom() });
    setTimeout(() => { follow.current = true; api.current?.chart.timeScale().scrollToPosition(jRoom(), false); }, 120); } else api.current?.chart.timeScale().scrollToRealTime(); api.current?.chart.priceScale("right").applyOptions({ autoScale: true }); };
  // older candles when the left end comes on the screen
  const moreId = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), moreBusy = useRef(false), moreRef = useRef<() => Promise<void>>(async () => {}), [olderOn, setOlderOn] = useState(false);
  moreRef.current = async () => {
    const r = api.current?.chart.timeScale().getVisibleLogicalRange(); if (!r || r.from > 40 || moreBusy.current || !hOk || !H?.more || !H.b.length || shown.current?.tf !== tf) return;
    moreBusy.current = true; setOlderOn(true);
    try { const o = await readHist(tf, H.b[0].m); setHists((x) => (x[tf] ? { ...x, [tf]: o.b.length ? older(o, x[tf]) : { ...x[tf], more: false } } : x)); } catch { /* the next move asks again */ } finally { moreBusy.current = false; setOlderOn(false); }
  };
  useEffect(() => { const A = api.current; if (!A) return; const ts = A.chart.timeScale(), h = () => { const x = ts.scrollPosition(), R = dayR.current, r = R && Date.now() - touch.current < 400 ? ts.getVisibleLogicalRange() : null; follow.current = x > -2 && x < jRoom() + 3;
    if (R && r && (Math.abs(r.from - R.from) > 1 || Math.abs(r.to - R.to) > 1)) { dayR.current = null; setDay(false); } clearTimeout(moreId.current); moreId.current = setTimeout(() => { void moreRef.current(); }, 120); }; ts.subscribeVisibleLogicalRangeChange(h); return () => ts.unsubscribeVisibleLogicalRangeChange(h); }, []);
  const pick = (k: string) => { setSel((s) => (s === k ? null : k)); const r = rows.find((x) => x.key === k), A = api.current; if (!r || !A) return;
    follow.current = false; if (dayOn) { dayR.current = null; setDay(false); } const from = T(bucket(Math.floor(r.t0 / 60000), tf) - tf * 30), to = T(lastM + tf * 4); A.chart.timeScale().setVisibleRange({ from, to }); };

  // ---- the panel ----
  // the live price moves the open part of each trade: (price now - price at the last 1-minute close) x side x open lots x 100
  const live = tick && offset ? tick : null, pxNow = live?.px ?? bk.px, dPx = live && bk.px != null ? live.px - bk.px : 0;
  // 30 Dec: the demo account's results without the price of every second (the server just started, a pause of the feed): at the last 1-minute close,
  // moved to the broker's price by the last distance and spread known, in place of no figure
  const broker = useRef({ d: 0, s: 0.12 }); if (tick && offset) broker.current = { d: offset.d, s: Math.max(0, tick.ask - tick.bid) };
  const px1 = pxNow ?? candles[candles.length - 1]?.c ?? null, tickD = tick ?? (px1 != null ? { bid: px1 - broker.current.d - broker.current.s / 2, ask: px1 - broker.current.d + broker.current.s / 2 } : null);
  const plNow = (r: LiveRow) => (r.pl == null ? null : r.pl + dPx * r.dir * r.openLot * 100);
  // 29 Dec (user): the page closes a trade in the second its target or its stop on touch is reached, as the account in MT5 does, and not when the
  // minute is over: from that second it (or the part that leaves at the first target) is in Closed today at that price and no longer open. The
  // minute's own candle still decides: when it did not get there, the trade is open again
  const outRef = useRef(new Map<string, number>());
  const outs = new Map<string, { t: number; why: "target" | "stop"; px: number; lot: number; v: number; left: number }>();
  for (const r of rows) {
    const why = reached(r), px = why === "target" ? r.t1 : why === "stop" ? r.emg ?? r.stop : null; if (!why || px == null || r.pl == null || bk.px == null || !(r.openLot > 0) || (why === "target" && !(r.t1Lot > 0))) { outRef.current.delete(r.key); continue; }
    const t = outRef.current.get(r.key) ?? live?.t ?? Date.now(), lot = why === "stop" ? r.openLot : Math.min(r.openLot, r.t1Lot); outRef.current.set(r.key, t);
    outs.set(r.key, { t, why, px, lot, v: ((r.pl + (px - bk.px) * r.dir * r.openLot * 100) * lot) / r.openLot, left: r.openLot - lot });
  }
  const whole1 = (k: string) => { const o = outs.get(k); return !!o && o.left < 0.005; };
  const now1 = (() => {
    const x = { n: bk.n, buy: bk.lots.buy, sell: bk.lots.sell, closed: tiles.closed, full: 0, part: 0, stops: bk.n ? tiles.stops : 0, tgt: bk.n ? tiles.tgt : 0,
      openNow: (bk.n ? tiles.open : 0) + rows.reduce((a, r) => a + (r.pl == null ? 0 : dPx * r.dir * r.openLot * 100), 0) };
    for (const r of rows) { const o = outs.get(r.key); if (!o) continue; const k = o.lot / r.openLot;
      if (o.left < 0.005) { x.n--; x.full++; } else x.part++;
      if (r.dir === 1) x.buy -= o.lot; else x.sell -= o.lot;
      x.closed += o.v; x.openNow -= (plNow(r) ?? 0) * k; x.stops -= (r.plStop ?? 0) * k;
      x.tgt -= ((r.t1 == null || r.hit ? r.pl! : r.pl! + (r.t1 - bk.px!) * r.dir * r.openLot * 100)) * k; }
    if (!x.n) x.openNow = x.stops = x.tgt = 0;
    return x; })();
  const openNow = now1.openNow, total = now1.closed + openNow, hi = Math.max(high ?? total, total), lotsB = now1.buy, lotsS = now1.sell;
  const m5Left = 300 - Math.floor((sec / 1000) % 300), cd = `${Math.floor(m5Left / 60)}:${String(m5Left % 60).padStart(2, "0")}`;
  const rl = ruler?.b ? { usd: ruler.b.p - ruler.a.p, min: Math.round(Math.abs(ruler.b.t - ruler.a.t) / 60) } : null;
  const sorted = [...rows].sort((a, b) => b.t0 - a.t0);
  const nowMin = Math.floor(sec / 60000) || lastM;
  const tfN = TFS.find((x) => x[1] === tf)?.[0] ?? "", indN = N[N.length - 1] ?? null;
  const indAt = (m: number): IndNow | null => { const i = firstAt(B, m); return N.find((x) => x.m === m) ?? (I && B[i]?.m === m ? { m, atr: I.atr[i], rsi: I.rsi[i] } : null); };
  // the demo account beside each trade: the open parts at the broker's price now (as MT5 shows them), else closed or not taken
  const demoAt = (r: LiveRow) => {
    if (!demo) return <span className="gd-dim" title={demoErr ? `the demo record: ${demoErr}` : "reading the demo account"}>{demoErr ? "—" : "…"}</span>;
    const q = r.key.endsWith("|q"), x = demo.t[(q ? r.key.slice(0, -2) : r.key).replace(/\|/g, " ")];
    if (!x) return r.t0 < demo.from ? <span className="gd-dim">—</span> : (sec || Date.now()) - r.t0 < 90000 ? <span className="gd-dim" title="just entered on the page; the demo account follows within seconds">waiting</span>
      : <span className="gd-dim" title="this trade is on the page but not in the demo account">not taken</span>;
    // the quarter is a position of its own in MT5; until the page shows it in its own row it belongs to this one, as in the page's lot
    const own = q || rows.some((y) => y.key === `${r.key}|q`), parts = q ? (x.q ? [x.q] : []) : x.q && !own ? [...x.o, x.q] : x.o, lot = parts.reduce((a, p) => a + p[0], 0);
    if (!parts.length) return <span className="gd-dim" title="no open position of this trade in the demo account now; its result is under Status">—</span>;
    const v = tickD ? partsNow(parts, x.d, tickD.bid, tickD.ask) : null;
    return <><b className={v == null ? "" : tone(Math.round(v * 100))}>{v == null ? "—" : cents(v)}</b><small className="gd-sub"> · {lots(lot)} at {(parts.reduce((a, p) => a + p[0] * p[1], 0) / lot).toFixed(2)}{!q && x.v ? ` (${cents(x.v)} banked)` : ""}</small></>;
  };
  // 31 Dec (user): a trade the account has left while the page still holds it: its result stands under Status, not as "closed" among the open ones
  const demoDone = (r: LiveRow) => {
    const x = r.key.endsWith("|q") ? null : demo?.t[r.key.replace(/\|/g, " ")]; if (!x || x.o.length || x.q || !(x.x || x.v)) return null;
    return <small className="gd-sub" title={`the demo account left this trade${x.x ? ` at ${hmP(x.x)} PKT` : ""} with this result; the page still holds it`}> · MT5 result <b className={tone(Math.round(x.v * 100))}>{cents(x.v)}</b>{x.x ? ` · ${hmP(x.x)}` : ""}</small>;
  };
  // 30 Dec (user): a trade open in the demo account and not on the page: a row of its own with what MT5 has, and the reason. An order that waited
  // at the level is filled in that second, while the page takes the trade when the minute of its entry is over
  const only = (() => { if (!demo) return []; const on = new Set(rows.map((r) => r.key.replace(/\|q$/, "").replace(/\|/g, " "))), now = sec || Date.now();
    return Object.entries(demo.t).filter(([k, x]) => !on.has(k) && notOn?.get(k) !== "hidden" && (x.o.length || x.q)).map(([k, x]) => { const w = k.split(" "), P = x.q ? [...x.o, x.q] : x.o, lot = P.reduce((a, p) => a + p[0], 0), no = notOn?.get(k), t0 = x.i ?? 0;
      return { k, x, play: ({ BGXI: 0, GBRK: 1, GRB: 2, GRC: 3, GBO: 4 } as Record<string, number>)[w[0]] ?? 0, tf: w[0] === "GBO" ? "" : w[2] ?? "", t0, lot, e: P.reduce((a, p) => a + p[0] * p[1], 0) / lot, v: tickD ? partsNow(P, x.d, tickD.bid, tickD.ask) : null,
        why: no === "closed" ? ["closed on the page", "the page has closed this trade; the demo account closes it within seconds"] : no ? [`page: ${no}`, "the page does not take this trade today for this reason; the demo account had taken it"]
          : now - t0 < 180000 ? ["just filled", "the demo account's order was filled at the level; the page takes the trade when the minute of its entry is over"] : ["only in MT5", "this trade is in the demo account and not on the page"] }; }).sort((a, b) => b.t0 - a.t0); })();
  const demoSum = (() => { if (!demo) return null; let n = 0, lot = 0, v = 0, off = 0; const on = new Set(rows.map((r) => r.key.replace(/\|q$/, "").replace(/\|/g, " ")));
    for (const [k, x] of Object.entries(demo.t)) { const P = x.q ? [...x.o, x.q] : x.o; if (!P.length) continue; n++; if (!on.has(k)) off++; for (const p of P) lot += p[0]; if (tickD) v += partsNow(P, x.d, tickD.bid, tickD.ask); }
    return { n, lot, v: tickD ? v : null, off }; })();
  // 23 Dec (user): the time left in the forming candle of the chart's timeframe, under the last price on the price scale, as on
  // TradingView; moves every second while the market is open
  const cdTag = (() => {
    const A = api.current, now = sec || Date.now(); if (!A || !B.length || !marketOpen(now)) return null;
    const last = B[B.length - 1], p = live?.px ?? last.c, y = A.cs.priceToCoordinate(p), w = A.chart.priceScale("right").width(); if (y == null || !(w > 0) || inBox(y + 10)) return null;
    const left = Math.max(0, Math.floor(((bucket(Math.floor(now / 60000), tf) + tf) * 60000 - now) / 1000)), h = Math.floor(left / 3600), mm = Math.floor((left % 3600) / 60), ss = left % 60;
    const txt = `${h ? `${h}:${String(mm).padStart(2, "0")}` : String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
    return <span className={`gd-live-left ${p >= last.o ? "up" : "dn"}`} style={{ top: Math.round(y + 10), width: w }} title={`${TFS.find((x) => x[1] === tf)?.[0]} candle closes in`}>{txt}</span>;
  })();

  return <div ref={box} className={`gd-live ${fs ? `gd-live-fs${fsMore ? "" : " gd-live-fs-min"}` : ""}`}>
    {five5 ? <JudgeTop5 j={five5} old={judge} m1={candles} px={pxNow} open={marketOpen(sec || Date.now())} /> : judge && <JudgeStrip j={judge} m1={candles} px={pxNow} open={marketOpen(sec || Date.now())} />}
    <div className="gd-live-bar">
      <div className="gd-live-tfs">{TFS.map(([n, m]) => <button key={n} type="button" className={tf === m ? "on" : ""} aria-pressed={tf === m} onClick={() => setTf(m)}>{n}</button>)}</div>
      <span className="gd-live-cd" title="The next M5 candle closes in">M5 close in <b>{cd}</b></span>
      {L.sess && NS[1] && <span className="gd-live-cd gd-live-next" title="The next session and when it starts">Next: <b>{SESSION_LABELS[NS[1].s]}</b> {NS[1].lab.slice(SESSION_LABELS[NS[1].s].length + 1)}, {inTime(Math.max(0, Math.ceil(NS[1].a - (sec || Date.now()) / 60000)))}</span>}
      <span className="gd-live-ind" title={`ATR 14 and RSI 14 of the ${tfN} chart, as TradingView works them out (Wilder), the candle still forming included at the price now${indBad && !I ? `; not ready: the older candles could not be read (${indBad})` : ""}`}>{tfN} · ATR 14 <b>{indN?.atr == null ? (indBad ? "—" : "…") : `$${indN.atr.toFixed(2)}`}</b> · RSI 14 <b>{indN?.rsi == null ? (indBad ? "—" : "…") : indN.rsi.toFixed(2)}</b></span>
      <div className="gd-live-tools">
        <button type="button" className={tool === "ruler" ? "on" : ""} onClick={() => { setTool(tool === "ruler" ? "" : "ruler"); setRuler(null); }} title="$ ruler: click two points on the chart">📏 Ruler</button>
        <button type="button" className={tool === "hline" ? "on" : ""} onClick={() => setTool(tool === "hline" ? "" : "hline")} title="Click on the chart to place a horizontal line">― Line</button>
        {hl.length > 0 && <button type="button" onClick={() => setHl([])} title="Remove the lines placed by hand">Clear lines ({hl.length})</button>}
        <button type="button" onClick={backNow} title="Back to the newest candle, price scale on automatic">⇥ Now</button>
        <button type="button" className={dayOn ? "on" : ""} aria-pressed={dayOn} disabled={tf > 60} onClick={toDay} title="The whole trading day, from the market's open to its close, with the hours still to come; press again for the newest candles">↔ Whole day</button>
        <button type="button" className={showL ? "on" : ""} aria-expanded={showL} onClick={() => setShowL(!showL)} title="What the chart shows: zones, sessions, volume, lines, marks, RSI, ATR">⚙ Settings {showL ? "▴" : "▾"}</button>
        <button type="button" className={showA ? "on" : ""} onClick={() => setShowA(!showA)}>🔔 Alerts</button>
        {fs && <button type="button" className={fsMore ? "on" : ""} aria-expanded={fsMore} onClick={() => setFsMore(!fsMore)} title="The open trades and the whole-day line under the chart">{fsMore ? "▴ Hide trades" : "▾ Show trades"}</button>}
        <button type="button" onClick={toggleFs}>{fs ? "✕ Close" : "⛶ Full screen"}</button>
      </div>
    </div>
    {showL && <div className="gd-live-layers">{LAYERS.filter(([k]) => (judge || five || !k.startsWith("judge")) && (five || !["judge2", "judgeE", "judge4"].includes(k))).map(([k, n]) => <label key={k}><input type="checkbox" checked={L[k]} onChange={(e) => setL({ ...L, [k]: e.target.checked })} />{n}</label>)}
      {L.zz && <label>swing $ <input type="number" min={0.5} step={0.5} value={zzDev === "" ? dev : zzDev} onChange={(e) => setZzDev(e.target.value === "" ? "" : Number(e.target.value))} style={{ width: 64 }} />{zzDev !== "" && <button type="button" onClick={() => setZzDev("")}>auto</button>}</label>}
      {L.duka && !duka.size && <small className="gd-sub">no Dukascopy ticks for these days yet</small>}</div>}
    {showA && <div className="gd-live-alerts">
      <div className="gd-live-aset">{ALERTS.map(([k, n]) => <label key={k} className={k === "demo" ? "gd-dim" : ""}><input type="checkbox" checked={aset[k]} onChange={(e) => setA({ [k]: e.target.checked } as Partial<AlertSet>)} />{n}{k === "demo" ? " (not connected yet: see the Demo Accounts page)" : ""}</label>)}</div>
      <div className="gd-live-aset"><label><input type="checkbox" checked={aset.sound} onChange={(e) => { setA({ sound: e.target.checked }); if (e.target.checked) beep("info"); }} />Sound</label>
        <label><input type="checkbox" checked={aset.notify} onChange={async (e) => { const on = e.target.checked; if (on && typeof Notification !== "undefined" && Notification.permission !== "granted") await Notification.requestPermission().catch(() => "denied"); setA({ notify: on && typeof Notification !== "undefined" && Notification.permission === "granted" }); }} />Phone / desktop notification</label>
        <button type="button" onClick={() => setShowLog(!showLog)}>Log ({log.length})</button>
        <small className="gd-sub">Kept in this browser; the page must stay open (in a tab) for the alerts.</small></div>
      {showLog && <div className="gd-live-log">
        <div className="gd-live-aset"><button type="button" onClick={() => csvDownload("alert-log", ["time_utc", "time_pkt", "alert", "text"], log.map((x) => [new Date(x.t).toISOString().slice(0, 19).replace("T", " "), `${new Date(x.t + PKT * 60000).toISOString().slice(0, 10)} ${hmP(x.t)}`, ALERTS.find((a) => a[0] === x.k)?.[1] ?? x.k, x.text]))}>Download CSV</button>
          <button type="button" onClick={() => { if (window.confirm("Clear the alert log of this browser?")) { clearLog(); setLog([]); } }}>Clear</button></div>
        {log.length ? <ul>{[...log].reverse().slice(0, 200).map((x, i) => <li key={i}><b>{new Date(x.t + PKT * 60000).toISOString().slice(5, 10)} {hmP(x.t)}</b> {x.text}</li>)}</ul> : <p className="gd-sub">No alert yet.</p>}
      </div>}
    </div>}
    <p className="gd-caption">{hover ? <>{dayP(hover.t) !== dayP(sec || Date.now()) ? `${dayP(hover.t)} ` : ""}{hmP(hover.t)} PKT · O {hover.o.toFixed(2)} H {hover.h.toFixed(2)} L {hover.l.toFixed(2)} C {hover.c.toFixed(2)}{(() => { const x = indAt(hover.t / 60000); return x?.atr != null && x.rsi != null ? <> · ATR ${x.atr.toFixed(2)} · RSI {x.rsi.toFixed(2)}</> : null; })()}{hover.p != null && <> · cursor {hover.p.toFixed(2)}</>}{hover.p != null && pxNow != null ? <> ({sg0((hover.p - pxNow) * 100)} a lot from now)</> : null}{(() => { const d = L.strip ? dots.find((x) => hover.t >= x.e && hover.t < x.e + 3600000) : null; return d?.dot ? <> · H1 {d.dot}</> : null; })()}</>
      : tool === "ruler" ? (rl ? <>Ruler: <b className={tone(rl.usd)}>{rl.usd >= 0 ? "+" : "−"}${Math.abs(rl.usd).toFixed(2)}</b> · {rl.min} minutes · {sg0(rl.usd * 100)} a lot</> : "Ruler: click the first point, then the second")
      : tool === "hline" ? "Click on the chart to place the line" : pxNow != null ? <>{tick ? <><i className="gd-live-dot" title="the price every second" /> Live {tick.px.toFixed(2)} · {new Date(tick.t + PKT * 60000).toISOString().slice(11, 19)} PKT <small className="gd-sub" title="the seconds come from PrimeXBT's MT5 terminal; shifted by the distance at the last minute closes so they end on the page's OANDA 1-minute candles">(PrimeXBT, aligned: {tick.sym} {tick.raw.toFixed(2)}{offset ? `, ${offset.d >= 0 ? "+" : "−"}${Math.abs(offset.d).toFixed(2)} to OANDA` : ", measuring its distance to OANDA: the figures wait for the next minute"})</small> · </> : null}Last 1-minute close {bk.px != null ? bk.px.toFixed(2) : "—"} at {hmP(Date.parse(bk.pxT) || lastM * 60000)} PKT{!tick && tickErr ? <small className="gd-sub"> · every second: {tickErr}</small> : null}</> : "·"}</p>
    <div className="gd-live-cw">{toast.length > 0 && <div className="gd-live-toast" role="status">{toast.map((t, i) => <p key={i}>🔔 {t}</p>)}</div>}<div ref={el} className="gd-live-chart" style={{ "--gd-ind": `${(L.rsi ? RSI_H : 0) + (L.atr ? ATR_H : 0)}px` } as CSSProperties} />{cdTag}{olderOn && <span className="gd-live-old">reading older candles…</span>}</div>

    {/* 30 Dec (user): in full screen the figures always stand under the chart; the button opens only the trades and the whole-day line */}
    {(fs || !top) && <div className="gd-live-panel">
      <div><span>Open now</span><b className={tone(Math.round(openNow))}>{money(openNow)}</b></div>
      <div><span>Closed today</span><b className={tone(Math.round(now1.closed))}>{money(now1.closed)}</b></div>
      <div><span>Today&apos;s total</span><b className={tone(Math.round(total))}>{money(total)}</b><small>high so far {money(hi)}</small></div>
      <div><span>Fall from the high</span><b className={tone(Math.round(total - hi))}>{money(total - hi)}</b></div>
      <div><span>Lots buy / sell / net</span><b>{lots(lotsB)} / {lots(lotsS)} / {lots(lotsB - lotsS)}</b></div>
      <div><span>At the stops</span><b className={tone(Math.round(now1.closed + now1.stops))}>{money(now1.closed + now1.stops)}</b><small>emergency stop for second-close trades</small></div>
      <div><span>Best case at the targets</span><b className={tone(Math.round(now1.closed + now1.tgt))}>{money(now1.closed + now1.tgt)}</b></div>
    </div>}
    {(!fs || fsMore) && <>
    <div className="gd-table-wrap gd-live-list"><table className="gd-table"><thead><tr><th title="the time of the entry (PKT)">Entry time</th><th>Play</th><th>Chart</th><th>Side</th><th>Lot</th><th title="the part still running, at the price now, after the cost of its own lots (the sum = Open now); beside it its lot and the page's entry price; banked = the part closed at the first target, already in Closed today">Open P/L</th><th title={`the product's demo account${demo?.login ? ` ${demo.login}` : ""} in MT5: the part still open at the broker's price now, every second (a buy at the bid, a sell at the ask, as MT5 shows it, before commission and swap); beside it its lot and its real price in`}>Demo (MT5)</th><th>Tide</th><th>Min</th><th title="the price of the trade's stop now (once the first target is reached: the entry price); emg = the emergency stop of a trade whose stop waits for the close of a 5-minute candle">Stop loss</th><th title="how far the price is from the stop now">To stop</th><th>First target</th><th>To target</th><th>Exit</th><th>Status</th></tr></thead>
      <tbody>{sorted.length ? sorted.map((r) => { const px = pxNow, pl = plNow(r), toS = px == null || r.stop == null ? null : (px - r.stop) * r.dir, toT = px == null || r.t1 == null || r.hit ? null : (r.t1 - px) * r.dir;
        const o = outs.get(r.key), at = o?.why, gone = whole1(r.key), hms = o ? new Date(o.t + PKT * 60000).toISOString().slice(11, 19) : ""; return <tr key={r.key} className={`${sel === r.key ? "gd-on" : ""}${gone ? " gd-live-out" : ""}`} onClick={() => pick(r.key)} style={{ cursor: "pointer" }} title="Show it on the chart">
          <td>{new Date(r.t0 + 18000000).toISOString().slice(11, 16)}</td><td><i className="gd-sq" style={{ background: PLAY_COL[r.play] }} />{SHORT[r.play]}</td><td>{tfName(r.tf)}</td><td><i className="gd-dot" style={{ background: r.dir === 1 ? BUY_COL : SELL_COL }} />{r.dir === 1 ? "buy" : "sell"}</td>
          <td>{lots(r.lot)}{gone ? null : r.openLot < r.lot || o ? <small className="gd-sub"> ({lots(o ? o.left : r.openLot)} open)</small> : null}</td>
          <td className={gone ? tone(Math.round(o!.v)) : pl == null ? "" : tone(Math.round(pl))}><b>{gone ? bare(o!.v) : pl == null ? "—" : bare(o ? (pl * o.left) / r.openLot : pl)}</b><small className="gd-sub"> · {lots(gone ? o!.lot : o ? o.left : r.openLot)} at {r.e.toFixed(2)}{gone ? ", closed" : ""}</small>
            {o && !gone ? <small className="gd-sub"> ({bare(r.part + o.v)} banked)</small> : r.part ? <small className="gd-sub" title="the part closed at the first target, already in Closed today"> ({bare(r.part)} banked)</small> : null}</td><td>{demoAt(r)}</td><td>{r.tide ?? "—"}</td><td>{Math.max(0, nowMin - Math.floor(r.t0 / 60000))}</td>
          <td>{r.stop == null ? "—" : r.stop.toFixed(2)}{r.emg != null ? <small className="gd-sub"> · emg {r.emg.toFixed(2)}</small> : null}</td><td>{toS == null ? "—" : `$${toS.toFixed(2)}`}{r.emg != null && px != null ? <small className="gd-sub"> · emg ${((px - r.emg) * r.dir).toFixed(2)}</small> : null}</td><td>{r.t1 == null ? "—" : r.t1.toFixed(2)}{r.hit ? <small className="gd-sub"> hit</small> : null}</td><td>{toT == null ? (r.hit ? "hit" : "—") : at === "target" ? "reached" : `$${toT.toFixed(2)}`}</td><td>{r.exit}</td><td>{o ? <b title={`the price reached the ${at} (${o.px.toFixed(2)}) at ${hms} PKT; the 1-minute candle confirms it when the minute is over`}>{gone ? `closed ${hms}` : "first target hit"}<small className="gd-sub"> · {gone ? at : hms}</small></b> : status(r)}{gone ? null : demoDone(r)}</td></tr>; })
        : only.length ? null : <tr><td colSpan={15} className="gd-empty">No open trade right now.</td></tr>}
        {only.map((r) => { const px = pxNow; return <tr key={r.k} className="gd-live-mt5" title={r.why[1]}>
          <td>{r.t0 ? new Date(r.t0 + 18000000).toISOString().slice(11, 16) : "—"}</td><td><i className="gd-sq" style={{ background: PLAY_COL[r.play] }} />{SHORT[r.play]}</td><td>{r.tf ? tfName(r.tf) : "—"}</td><td><i className="gd-dot" style={{ background: r.x.d === 1 ? BUY_COL : SELL_COL }} />{r.x.d === 1 ? "buy" : "sell"}</td>
          <td className="gd-dim">—</td><td className="gd-dim">not on the page<small className="gd-sub"> · {r.why[0].replace(/^page: /, "")}</small></td><td><b className={r.v == null ? "" : tone(Math.round(r.v * 100))}>{r.v == null ? "—" : cents(r.v)}</b><small className="gd-sub"> · {lots(r.lot)} at {r.e.toFixed(2)}{r.x.v ? ` (${cents(r.x.v)} banked)` : ""}</small></td><td>—</td><td>{r.t0 ? Math.max(0, nowMin - Math.floor(r.t0 / 60000)) : "—"}</td>
          <td>{r.x.s == null ? "—" : r.x.s.toFixed(2)}</td><td>{px == null || r.x.s == null ? "—" : `$${((px - r.x.s) * r.x.d).toFixed(2)}`}</td><td>{r.x.g == null ? "—" : r.x.g.toFixed(2)}</td><td>{px == null || r.x.g == null ? "—" : `$${((r.x.g - px) * r.x.d).toFixed(2)}`}</td><td>—</td><td>{r.why[0]}</td></tr>; })}
        {sorted.length || demoSum?.n ? <tr className="gd-total"><td colSpan={4}>All open</td><td>{lots(now1.buy + now1.sell)}</td><td className={tone(Math.round(openNow))}><b>{bare(openNow)}</b><small className="gd-sub"> · {now1.n} open, {lots(now1.buy + now1.sell)} lots</small></td>
          <td>{demoSum ? <><b className={demoSum.v == null ? "" : tone(Math.round(demoSum.v * 100))}>{demoSum.v == null ? "—" : cents(demoSum.v)}</b><small className="gd-sub"> · {demoSum.n} open, {lots(demoSum.lot)} lots</small></> : "…"}</td><td colSpan={8} /></tr> : null}</tbody></table></div>
    {fs && under}
    </>}
    {top && topAt ? createPortal(top({ ...now1, total, hi }), topAt) : null}
  </div>;
}
export type { Bar };
