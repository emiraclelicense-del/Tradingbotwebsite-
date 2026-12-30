"use client";
import dynamic from "next/dynamic";
// Golden Dashboard (18 Dec design, "Golden Dashboard (today's Statistics page)"): the website's opening page. Every statistic
// of Golden Grid, Golden Signals and Golden Harvest, one product at a time at its own lots and exit, with the same trades and the
// same numbers as their own pages. Built one section at a time in the order of the design: A Today first.
import "./dashboard.css";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import SiteNav from "../site-nav";
import { supabase } from "../supabase";
import { ALL_TFS, EMPTY_GOLDEN, GRID_SW, SESSION_LABELS, loadGoldenFast, loadedMark, loadedMin, periodRange, type DayMode, type GoldenData, type LiveBar } from "../golden-demos/engine";
import { DEFAULT_FILTERS, DOTS, EXITS, PARTS, PRODUCTS, SHORT, WHICH, closedOf, gridOf, oneName, planDay, planProds, productOf, startOf, todayStart, type Filters, type Prod, type Product } from "./model";
import type { Candle } from "./gold-chart";
import Today from "./today";
import DayChartCard from "./day-chart-card";
import { chartDays } from "./day-chart";
import Timeframes from "./timeframes";
import Results from "./results";
import Switches from "./switches";
import GridSwitches, { SwitchLog } from "./grid-switches";
import ProductSwitches from "./product-switches";
import { JudgeNotes, JudgeSection, useJudge } from "../judge/judge";
import { JudgeSection5, useJudge5 } from "../judge/judge5";
// the Golden Replay (Lightweight Charts) loads only when its tab is opened
const ReplayView = dynamic(() => import("../replay/replay-view"), { ssr: false, loading: () => <p className="gd-empty">Loading the replay…</p> });
import { HIDDEN_MAX, watchTvSync } from "../golden-demos/tvwatch";
import { marketOpen, tradingDayEnd, tradingDayOf, tradingDayStart } from "../trading-day";
import { hmP, hmU, tfName } from "./ui";
import { BacktestView, VersionRow, YearRow, useVersionsData, useVersionsFile } from "./versions-view";
import { vName, type DataSrc, type VersionK } from "./versions";
import { LIVE_START, liveVersions } from "./versions-live";
import { loadHighNews } from "./data-time";
import Time from "./time";
import Conditions from "./conditions";
import Exits from "./exits";
import Zones from "./zones";
import Signals from "./signals";
import AcctCards from "./acct-cards";
import Breakouts from "./breakouts";
import LotsBar, { LotsCtx, type LotsMode } from "../golden-demos/lots-bar";
import { setPctAcct } from "./ui-text";
import { testsProd } from "./data-signals";
import type { ZoneTouch } from "./data-cond";
import Risk from "./risk";
import Combos from "./combos";
import DayView from "./day";
import { loadRowChanges, type RowChange } from "./data-risk";
import { dayRows, recentRows } from "./demo-feed";
import { nowSw } from "../golden-demos/switch-log";
import { useRenew } from "../renew";

type Sec = { k: string; label: string; ready: boolean };
// 21 Dec (Today design): no Live tab; Results with the period Today is the Today page (live + today's results, one page)
const SECTIONS: Sec[] = [["results", "Results"], ["timeframes", "Timeframes"], ["time", "Time"], ["conditions", "Conditions"], ["switches", "Switches"], ["exits", "Exits"], ["zones", "Zones"], ["replay", "Replay"], ["signals", "Signals"], ["risk", "Risk"], ["combinations", "Combinations"], ["day", "Day view"]]
  .map(([k, label]) => ({ k, label, ready: ["results", "timeframes", "time", "conditions", "switches", "exits", "zones", "replay", "signals", "risk", "combinations", "day"].includes(k) }));
// the phone's bottom bar: five pages (18 Dec, Part 5)
// user 21 Dec: these tabs are hidden, not removed (their code stays): Day view, Signals, Risk, Combinations. The 7 left match
// the team's Today design. To show one again, take it out of this list (for Day view also put back the onDay line on Results below).
const HIDDEN_TABS = ["day", "signals", "risk", "combinations"];
const PERIOD_MAIN: [DayMode, string][] = [["today", "Today"], ["week", "Week"], ["month", "Month"], ["all", "All"], ["custom", "Custom"]];
const PERIOD_MORE: [DayMode, string][] = [["yesterday", "Yesterday"], ["lastweek", "Last week"], ["7", "7 days"], ["14", "14 days"], ["lastmonth", "Last month"], ["custom", "From - to"]];
const CANDLE_DAYS = 3;
// 30 Dec (speed): the sections whose figures need only the rows of the period chosen (and the week before it), not every row since October
const PERIOD_SECS = new Set(["results", "timeframes", "time", "exits", "replay"]);
type Copy = { d: GoldenData; m: string };

export default function GoldenDashboard() {
  // light / dark: the device's own setting first; the sun button switches the whole page and is remembered
  // 21 Dec: light by default (a new key, so everyone starts light), dark for Presentation
  // 22 Dec: Presentation starts dark but has its own sun button too (white view), remembered separately
  const [theme0, setTheme] = useState<"dark" | "light">("light");
  const [presTheme, setPresTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    const s = localStorage.getItem("gd-theme-21dec"); if (s === "light" || s === "dark") setTheme(s);
    const p = localStorage.getItem("gd-pres-theme"); if (p === "light" || p === "dark") setPresTheme(p);
  }, []);
  const [present, setPresent] = useState(false);
  const theme = present ? presTheme : theme0;
  useEffect(() => { document.body.dataset.theme = theme; }, [theme]);
  const flipTheme = () => present
    ? setPresTheme((t) => { const n = t === "dark" ? "light" : "dark"; localStorage.setItem("gd-pres-theme", n); return n; })
    : setTheme((t) => { const n = t === "dark" ? "light" : "dark"; localStorage.setItem("gd-theme-21dec", n); return n; });
  const togglePresent = () => { const on = !present; setPresent(on); try { if (on) document.documentElement.requestFullscreen?.(); else if (document.fullscreenElement) document.exitFullscreen?.(); } catch { /* full screen not allowed: the view still changes */ } };
  useEffect(() => { const h = () => { if (!document.fullscreenElement) setPresent(false); }; document.addEventListener("fullscreenchange", h); return () => document.removeEventListener("fullscreenchange", h); }, []);

  // 21 Dec (item 7): back to the top, a small round button in the bottom-right corner once the page is scrolled down
  const [upBtn, setUpBtn] = useState(false);
  // 22 Dec (item 12): Samsung Internet shows its own back-to-top button, so on it the page's button stays hidden (one, not two)
  useEffect(() => {
    if (/SamsungBrowser/i.test(navigator.userAgent)) return;
    const h = () => setUpBtn(window.scrollY > 900); h(); window.addEventListener("scroll", h, { passive: true }); return () => window.removeEventListener("scroll", h);
  }, []);
  // gold 1-minute candles of the last 3 days, read again every minute (only the new ones)
  // 29 Dec: also while the tab is behind another one (up to 2 hours), and at once when it is looked at again: a hidden tab had read
  // nothing, and the chart then said the price feed had stopped
  const [candles, setCandles] = useState<Candle[]>([]);
  const [readAt, setReadAt] = useState(0);
  // 21 Dec (items 1, 2): until the first read of the candles the open trades would be marked at the server copy's older
  // price; Today waits for it, so every figure of the page is at one price minute ("wait" -> "ok", or "fail": read again in 15 s)
  const [cState, setCState] = useState<"wait" | "ok" | "fail">("wait");
  const [pxMin, setPxMinS] = useState(0);   // the price minute of Today's figures (open time of the last 1-minute candle used)
  const [pxNow, setPxNow] = useState<number | null>(null);   // the gold price of that minute (its 1-minute close)
  const setPxMin = useMemo(() => (ms: number, px: number | null) => { setPxMinS(ms); setPxNow(px); }, []);
  useEffect(() => {
    let alive = true, last = "", busyAt = 0, readMs = 0, retry: ReturnType<typeof setTimeout> | undefined;
    const fail = () => { if (!alive) return; setCState((x) => (x === "ok" ? x : "fail")); clearTimeout(retry); retry = setTimeout(() => { void read(); }, 15000); };
    const read = async () => { if (Date.now() - busyAt < 45000) return; busyAt = Date.now(); try {
      const from = last || new Date(Date.now() - CANDLE_DAYS * 86400000).toISOString(), out: Candle[] = [];
      for (let k = 0; k < 8; k++) {
        const { data: rows, error } = await supabase.from("m1_candles").select("t,o,h,l,c,v").eq("symbol", "XAUUSD").gte("t", from).order("t").range(k * 1000, k * 1000 + 999);
        if (error || !rows) { fail(); return; }
        for (const x of rows as { t: string; o: number; h: number; l: number; c: number; v: number | null }[]) out.push({ m: Math.floor(Date.parse(x.t) / 60000), o: Number(x.o), h: Number(x.h), l: Number(x.l), c: Number(x.c), v: x.v == null ? 0 : Number(x.v) });
        if (rows.length < 1000) break;
      }
      if (!alive) return;
      if (out.length) last = new Date(out[out.length - 1].m * 60000).toISOString();
      setCandles((cur) => { if (!cur.length) return out; const m0 = out[0]?.m ?? Infinity; return [...cur.filter((c) => c.m < m0), ...out].filter((c) => c.m >= Math.floor((Date.now() - CANDLE_DAYS * 86400000) / 60000)); });
      readMs = Date.now(); setReadAt(readMs); setCState("ok");
    } catch { fail(); } finally { busyAt = 0; } };
    let hidden = 0;
    const back = () => { if (document.visibilityState !== "visible") { hidden ||= Date.now(); return; } hidden = 0; if (readMs && Date.now() - readMs > 20000) void read(); };
    // 29 Dec: 4 seconds after each minute's end (a candle is there about 3 seconds after it), and again in that minute while it is not. Before, once
    // every 60 seconds from the moment the page was opened: a candle was read up to a minute late, and with it every exit the candles decide
    const AT = [4, 7, 11, 17, 27, 42]; let minute = 0, k = 0;
    const tickRead = () => {
      const now = Date.now(), m = Math.floor(now / 60000), s = Math.floor(now / 1000) % 60; if (m !== minute) { minute = m; k = 0; } if (k >= AT.length || s < AT[k]) return;
      const first = k === 0; while (k < AT.length && s >= AT[k]) k++;
      if (hidden ? first && now - hidden < HIDDEN_MAX : first || !last || Date.parse(last) < (m - 1) * 60000) void read();
    };
    void read(); const id = setInterval(tickRead, 1000);
    document.addEventListener("visibilitychange", back);
    return () => { alive = false; clearInterval(id); clearTimeout(retry); document.removeEventListener("visibilitychange", back); };
  }, []);

  const [f, setF] = useState<Filters>(DEFAULT_FILTERS);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((x) => ({ ...x, [k]: v }));
  const [days, setDays] = useState<DayMode>("today");
  const [more, setMore] = useState(false);
  const [dFrom, setDFrom] = useState("2026-10-26");
  const [dTo, setDTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [utc, setUtc] = useState(false);
  const [sec, setSec] = useState("results");
  // the Golden Judge (an indicator, its own section): only for a login that may see it, null for everyone else
  const judge = useJudge(), five = useJudge5(), [judgeOn, setJudgeOn] = useState(false), showJudge = judgeOn && !!judge;
  const [filtersOpen, setFiltersOpen] = useState(false);
  // the Day view (section L): the trading day shown; opened by tapping a day bar or a calendar day on Results
  const [dayPick, setDayPick] = useState("");
  const riskOn = sec === "risk";
  const [changes, setChanges] = useState<{ n: number; last: RowChange[] } | null | undefined>(undefined);
  useEffect(() => { if (!riskOn || changes !== undefined) return; let alive = true; loadRowChanges(supabase).then((x) => { if (alive) setChanges(x); }); return () => { alive = false; }; }, [riskOn, changes]);
  // Golden Grid versions (20 Dec pack): the version, Live (team zones) or Back-test (engine zones, the team's files) and its year
  const [ver, setVer] = useState<VersionK>("origin");
  const [src, setSrc] = useState<DataSrc>("live");
  const [btYear, setBtYear] = useState("all");
  const vfile = useVersionsFile(), vd = useVersionsData(vfile);
  // a link can open a section and a period: /#results or /#results/all
  const hash0 = useRef<string | null>(null);   // read once (development runs an effect twice)
  useEffect(() => { if (hash0.current == null) hash0.current = window.location.hash; const [s0, d] = hash0.current.slice(1).split("/"); if (s0 === "today") setSec("results"); else if (SECTIONS.some((x) => x.k === s0) && !HIDDEN_TABS.includes(s0)) setSec(s0);
    if (d && [...PERIOD_MAIN, ...PERIOD_MORE].some((x) => x[0] === d)) setDays(d as DayMode); }, []);
  useEffect(() => { const h = `#${sec}${days !== "today" ? `/${days}` : ""}`; if (window.location.hash !== h && (sec !== "results" || days !== "today" || window.location.hash)) history.replaceState(null, "", h); }, [sec, days]);

  // the Golden Grid switches the Switches tab turned the other way (user 22 Dec: on / off as the filters; this page only, not saved);
  // Golden Signals and Golden Harvest keep their own switches (grid0, the Golden Grid as it runs)
  const [gsw, setGsw] = useState<Record<string, boolean>>({});
  const nSw = Object.keys(gsw).length;
  const d0 = todayStart(readAt || Date.now()), today = tradingDayOf(d0 + 3600000);
  const perNow = useMemo(() => periodRange(days, dFrom, dTo), [days, dFrom, dTo, d0]);

  // the Golden data (the server's copy; read again when the TradingView rows change, checked every few seconds).
  // 30 Dec (speed): the page read and worked out every row since October, at the start and at every change, and stood still for about ten
  // seconds each time. Today reads the small copy (the rows of the last days, the same figures); every row is read when another period, a
  // section that looks at all of them or a changed switch asks for it
  const needAll = nSw > 0 || !PERIOD_SECS.has(sec) || (days !== "today" && sec !== "replay");
  const [small, setSmall] = useState<Copy | null>(null), [all, setAll] = useState<Copy | null>(null);
  useEffect(() => {
    let alive = true, readAt: string | undefined, stop = () => {}, again: ReturnType<typeof setTimeout> | undefined;
    const load = async (fresh: boolean) => {
      const d = await loadGoldenFast(supabase, fresh, !needAll); if (!alive) return true; if (d.error) return false;
      readAt = d.readAt; const m = loadedMark() ? `${loadedMark()}|${loadedMin()}` : `at ${Date.now()}`, same = (o: Copy | null) => (o?.m === m ? o : null);
      if (d.today) setSmall((o) => same(o) ?? { d, m });
      else { setAll((o) => same(o) ?? { d, m }); setSmall((o) => same(o) ?? { d: recentRows(d, tradingDayOf(Date.now())), m }); }
      return true; };
    const first = async () => { const ok = await load(false); if (!alive) return; if (ok) stop = watchTvSync(() => readAt, () => load(true)); else again = setTimeout(() => { void first(); }, 8000); };
    void first();
    return () => { alive = false; stop(); clearTimeout(again); };
  }, [needAll]);
  // every row, once it is of the same read as the small copy (an older one is read again first)
  const allNow = all && small && all.m === small.m ? all.d : null;
  // what the page works out: the data, the period and how much of it. A click is drawn first and worked out after it (deferred), with
  // "Working out" in between, so the page does not stand still under the finger
  const view = useMemo(() => {
    const data = (needAll ? allNow : small?.d) ?? EMPTY_GOLDEN, loading = needAll ? !allNow : !small, full = needAll && !(perNow.from > 0 && PERIOD_SECS.has(sec) && !nSw);
    return { data, loading, per: perNow, full, k: `${needAll}|${full}|${full ? "" : perNow.from}|${perNow.from}|${perNow.to}` };
  }, [needAll, allNow, small, perNow, sec, nSw]);
  const cur = useDeferredValue(view), { loading, per, full } = cur, whole = cur.data, working = cur.k !== view.k;
  // a period that starts later than October: only its rows (and the week before it) go through the engine
  const data = useMemo(() => (loading || full || !(per.from > 0) ? whole : recentRows(whole, tradingDayOf(per.from + 3600000))), [whole, loading, full, per]);
  // the High-impact USD releases of the News page (section D) and the zones log's touch times (section E): read when their section is opened
  const [high, setHigh] = useState<number[] | null>(null), highOn = sec === "time";
  useEffect(() => { if (!highOn || high) return; let alive = true; loadHighNews(supabase).then((x) => { if (alive) setHigh(x); }); return () => { alive = false; }; }, [highOn, high]);
  const [zones, setZones] = useState<ZoneTouch[] | null>(null), zonesOn = sec === "conditions" || sec === "risk";
  useEffect(() => { if (!zonesOn || zones) return; let alive = true; fetch("/api/zone-touches").then((r) => r.json()).then((j) => { if (alive) setZones(Array.isArray(j.rows) ? j.rows : []); }).catch(() => { if (alive) setZones([]); }); return () => { alive = false; }; }, [zonesOn, zones]);

  // the products: Golden Grid at once, Golden Signals and Golden Harvest just after (they take the engine twice more)
  const grid0 = useMemo(() => gridOf(data, loading), [data, loading]);
  const grid = useMemo(() => (nSw ? gridOf(data, loading, gsw) : grid0), [data, loading, gsw, nSw, grid0]);
  const flipSw = (k: string, v: boolean) => setGsw((o) => { const n = { ...o }; if (v === (nowSw("grid", data.swl, GRID_SW) as Record<string, unknown>)[k]) delete n[k]; else n[k] = v; return n; });
  const [extra0, setExtra] = useState<{ k: string; p: Partial<Record<Product, Prod>> }>({ k: "", p: {} });
  const viewK = cur.k, extra = useMemo(() => (extra0.k === viewK ? extra0.p : {}), [extra0, viewK]);   // never the products of another period
  useEffect(() => {
    if (loading) return;
    // one at a time, each in its own task, so a click (a tab, Replay) gets through between them
    let id2: ReturnType<typeof setTimeout> | undefined;
    // 24 Dec (user: the live chart was gone at times): the product shown keeps its old copy until the new one is ready (before,
    // a new read left Golden Harvest out for the seconds its engine run takes, so its page showed "No data" and lost the chart)
    const id = setTimeout(() => { const signals = productOf("signals", data, grid0, false); setExtra((o) => ({ k: viewK, p: { ...(o.k === viewK ? o.p : {}), signals } }));
      id2 = setTimeout(() => setExtra({ k: viewK, p: { signals, harvest: productOf("harvest", data, grid0, false) } }), 60); }, 120);
    return () => { clearTimeout(id); if (id2) clearTimeout(id2); };
  }, [data, grid0, loading, viewK]);
  // 24 Dec Golden Breakout: its Golden Grid point from Golden Grid as it runs (grid0)
  const boP = useMemo(() => (loading ? undefined : productOf("breakout", data, grid0, false)), [data, grid0, loading]);
  const prods0 = useMemo(() => ({ grid: productOf("grid", data, grid, loading), ...extra, ...(boP ? { breakout: boP } : {}) }), [data, grid, loading, extra, boP]);
  // 24 Dec (team, compounding option): Lots = Page / Fixed / Ladder / Weekly for every figure of the dashboard (the account cards
  // keep the page lots: prods0). 28 Dec (user): Ladder from the start, the line the four demo accounts trade
  const [lotsM, setLotsM] = useState<LotsMode>("ladder");
  const prods = useMemo(() => (lotsM === "page" || loading ? prods0 : { ...prods0, ...planProds(prods0, data, lotsM, per.from, per.to, gsw, loading) }), [prods0, lotsM, loading, data, per, gsw]);
  // a new version of the website: this page loads itself again with the same choices (not during a what-if of the switches or a presentation)
  useRenew({ f, lotsM, utc, dFrom, dTo, ver, src, btYear, judgeOn }, (k) => { setF({ ...DEFAULT_FILTERS, ...k.f }); setLotsM(k.lotsM); setUtc(k.utc); setDFrom(k.dFrom); setDTo(k.dTo); setVer(k.ver); setSrc(k.src); setBtYear(k.btYear); setJudgeOn(k.judgeOn); }, nSw > 0 || present);
  setPctAcct(prods[f.product]?.plan?.acct ?? 0);
  // the three signal tests (section I), worked out only when that section is open
  const testsOn = !loading && sec === "signals";
  const testsP = useMemo(() => (testsOn ? testsProd(data, grid) : null), [data, grid, testsOn]);
  // Golden Grid versions, live (step 3): the page computes Golden Shield / Power / Balance from Golden Origin's own closed trades
  // (every trade from 26 Oct for the switches; the page's filters pick the trades counted)
  // 30 Dec: they need every trade since 26 Oct, so with a shorter period they are worked out after the page is drawn
  const isGrid = f.product === "grid", verOn = !loading && isGrid && cur.k.startsWith("true") && (sec === "results" || sec === "switches");
  const [gridAll, setGridAll] = useState<{ d: GoldenData; p: Prod; at: number } | null>(null);   // the one before stays until the next is ready (at most once a minute)
  useEffect(() => { if (!verOn || full || gridAll?.d === whole) return; const id = setTimeout(() => setGridAll({ d: whole, p: productOf("grid", whole, gridOf(whole, false), false), at: Date.now() }), Math.max(400, gridAll ? gridAll.at + 60000 - Date.now() : 0)); return () => clearTimeout(id); }, [verOn, full, whole, gridAll]);
  const gridP = useMemo(() => (!verOn ? undefined : full ? prods.grid : !gridAll ? undefined : lotsM === "page" ? gridAll.p : planDay("grid", gridAll.p, gridAll.d, lotsM, per.from, per.to)), [verOn, full, prods, gridAll, lotsM, per]);
  const verD = full || !gridAll ? whole : gridAll.d;
  const vlive = useMemo(() => {
    // without the daily candles the trend side is unknown: The team's file is shown until they are read
    if (!gridP || !verD.d1 || !Object.keys(verD.d1).length) return null;
    const base = { ...DEFAULT_FILTERS, exit: f.exit, which: f.which, cost: f.cost }, s0 = tradingDayStart(LIVE_START);
    const seen = new Set(closedOf(gridP, { ...f, oneLot: false }, s0, Infinity, false).map((t) => t.r.key));
    return liveVersions(closedOf(gridP, { ...base, oneLot: false }, s0, Infinity, false), closedOf(gridP, { ...base, oneLot: true }, s0, Infinity, false), verD, vd?.swLive ?? [], f.cost, (t) => seen.has(t.r.key));
  }, [gridP, f, verD, vd]);
  const vdx = useMemo(() => (vd && vlive ? { ...vd, live: vlive.days, swLive: vlive.sw, swNow: vlive.now, liveOpen: vlive.open, liveFile: vd.live } : verOn && !gridP ? null : vd), [vd, vlive, verOn, gridP]);
  const live: LiveBar[] = useMemo(() => candles.filter((c) => c.m * 60000 >= d0).map((c) => ({ m: c.m, h: c.h, l: c.l, c: c.c })), [candles, d0]);
  // 28 Dec (day chart): the product on any trading day at the lots line chosen, the line starting that day as it does for Today
  const cDays = useMemo(() => (loading ? [] : chartDays(data.four)), [data, loading]);
  // 30 Dec: an older day of the one-day view: every row is read once (kept for the day), and that day's rows go through the engine
  const [oldDay, setOldDay] = useState(""), [old, setOld] = useState<{ day: string; d: GoldenData } | null>(null), oldOn = !!oldDay && oldDay !== today && old?.day !== today;
  useEffect(() => { if (!oldOn) return; let alive = true, id: ReturnType<typeof setTimeout> | undefined; const read = () => loadGoldenFast(supabase).then((d) => { if (!alive) return; if (d.error) id = setTimeout(read, 8000); else setOld({ day: today, d }); });
    void read(); return () => { alive = false; clearTimeout(id); }; }, [oldOn, today]);
  const oldProd = useMemo(() => { const seen = new Map<string, Prod | undefined>(), k = f.product;
    return (day: string) => { if (!old || old.day !== today) return undefined;
      if (!seen.has(day)) { const d = dayRows(old.d, day), q = productOf(k, d, gridOf(d, false), false); seen.set(day, lotsM === "page" ? q : planDay(k, q, d, lotsM, tradingDayStart(day), tradingDayEnd(day))); } return seen.get(day); }; }, [old, today, f.product, lotsM]);
  const dayProd = useMemo(() => { const seen = new Map<string, Prod | undefined>(), q = prods0[f.product];
    return (day: string) => { if (day === today) return prods[f.product]; if (!full) return oldProd(day); if (lotsM === "page" || !q) return q;
      if (!seen.has(day)) seen.set(day, planDay(f.product, q, data, lotsM, tradingDayStart(day), tradingDayEnd(day))); return seen.get(day); }; }, [prods, prods0, f.product, lotsM, data, today, full, oldProd]);
  const dots = useMemo(() => (loading ? [] : grid.h1Dots(0, Date.now() + 3600000)), [grid, d0, loading]);

  const nSet = [f.play >= 0, f.tf.length > 0, f.side !== "all", f.session !== "all", !!f.dot, f.exit !== "map", f.which !== "rules", f.oneLot || !f.cost].filter(Boolean).length;
  const bt = isGrid && src === "bt";
  const productName = PRODUCTS.find((p) => p[0] === f.product)![1] + (isGrid ? ` · ${vName(ver)}` : "");
  const toggleTf = (v: string) => set("tf", f.tf.includes(v) ? f.tf.filter((x) => x !== v) : [...f.tf, v]);
  const sessionName = f.session === "all" ? "All" : (SESSION_LABELS as Record<string, string>)[f.session] ?? PARTS.find((p) => p[0] === f.session)?.[1] ?? f.session;

  const box = (label: string, value: string, body: React.ReactNode) => <details className="gd-box"><summary><span className="gd-box-l">{label}</span><span className="gd-box-v">{value}</span><i aria-hidden>▾</i></summary><div className="gd-box-body">{body}</div></details>;
  // the period buttons act on every section; Results with Today is the Today page
  const pickDays = (v: DayMode) => { setDays(v); if (sec === "day") setSec("results"); };
  const pickSec = (k: string) => { setSec(k); };
  const isToday = sec === "results" && days === "today" && !bt;
  const opt = <T,>(cur: T, v: T, label: string, on: (v: T) => void) => <button key={label} type="button" className={cur === v ? "on" : ""} aria-pressed={cur === v} onClick={() => on(v)}>{label}</button>;

  return <LotsCtx.Provider value={{ lots: prods[f.product]?.plan ? lotsM : "page", acct: prods[f.product]?.plan?.acct ?? 0 }}><main className={`gd ${theme === "light" ? "light-theme" : "dark-theme"} ${present ? "gd-present" : ""}`} data-gd={theme}>
    {/* 21 Dec: Plus Jakarta Sans 400-800 */}
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" precedence="default" />
    {!present && <SiteNav />}
    <section className="gd-top">
      <div className="gd-title-row">
        <div className="gd-brand"><img className="gd-logo" src={theme === "light" ? "/brand/alexior_logo_on_light.png" : "/brand/alexior_logo_on_dark.png"} alt="Alexior, powered by eMiracleX" width={180} height={70} /><h1>Golden Dashboard</h1></div>
        <div className="gd-actions">
          <button type="button" className="gd-icon" onClick={flipTheme} aria-label={theme === "dark" ? "Light view" : "Dark view"} title={theme === "dark" ? "Light view" : "Dark view"}>{theme === "dark" ? "☀" : "☾"}</button>
          <button type="button" className="gd-icon gd-pres-btn" onClick={togglePresent} aria-pressed={present} aria-label={present ? "Exit presentation" : "Presentation view"} title={present ? "Exit presentation" : "Presentation view"}><span className="gd-long">{present ? "Exit presentation" : "Presentation"}</span><span className="gd-short" aria-hidden>⛶</span></button>
        </div>
      </div>
      <p className="gd-tags">
        <span>{f.oneLot ? oneName(f.product) : "lot used"}</span><span>{EXITS.find((e) => e[0] === f.exit)![1]}</span><span>{f.cost ? "after cost" : "before cost"}</span>
        <button type="button" className="gd-tag-btn" onClick={() => setUtc(!utc)} aria-pressed={utc} title="Times in PKT (UTC + 5); click to show UTC beside them">{utc ? "PKT + UTC" : "PKT"}</button>
        {(() => { const t = Math.max(pxMin, candles.length ? candles[candles.length - 1].m * 60000 : 0);   // the price minute, as Today's figures
          return <span title={readAt ? `prices read ${hmP(readAt)} PKT` : undefined}>{t ? `updated ${hmP(t)} PKT${utc ? ` · ${hmU(t)} UTC` : ""}` : cState === "fail" ? "prices not read yet · trying again" : "loading…"}</span>; })()}
        {nSw > 0 && isGrid && <span className="gd-tag-sw">{nSw} Golden Grid switch{nSw > 1 ? "es" : ""} changed · what-if, not saved <button type="button" className="gd-tag-btn" onClick={() => setGsw({})}>Reset</button></span>}
      </p>
      <JudgeNotes j={judge} m1={candles} px={candles[candles.length - 1]?.c ?? null} open={marketOpen(Date.now())} />
      {!present && <>
        {/* 24 Dec (user): Golden Grid, Golden Signals and Golden Breakout in one row; Golden Harvest (made of the three) the full row under them */}
        <div className="gd-products" role="group" aria-label="Product">{(["grid", "signals", "breakout", "harvest"] as Product[]).map((k) => PRODUCTS.find((x) => x[0] === k)!).map(([k, name, short]) => <button key={k} type="button" className={`${f.product === k && !showJudge ? "on" : ""}${k === "harvest" ? " gd-prod-all" : ""}`} aria-pressed={f.product === k && !showJudge} onClick={() => { setJudgeOn(false); set("product", k); }}><span className="gd-long">{name}</span><span className="gd-short">{short}</span></button>)}{judge !== null && <button type="button" disabled={!judge} style={judge ? undefined : { visibility: "hidden" }} className={`gd-prod-judge ${showJudge ? "on" : ""}`} aria-pressed={showJudge} onClick={() => setJudgeOn(true)}>Golden Judge</button>}</div>
        {!showJudge && <>
        {/* 24 Dec (team, compounding option): Lots next to the product choice */}
        <LotsBar value={lotsM} onChange={setLotsM} acct={{ grid: 100000, signals: 50000, harvest: 50000, breakout: 50000 }[f.product]} name={PRODUCTS.find((p) => p[0] === f.product)![1]} skipped={prods[f.product]?.plan?.skip.size} start={lotsM === "ladder" && !loading ? startOf(data, f.product, per.from, per.to)?.b : undefined} className="gd-lotsbar" dash />
        {isGrid && <VersionRow ver={ver} setVer={setVer} src={src} setSrc={(x) => { setSrc(x); if (x === "bt" && sec !== "results" && sec !== "switches") setSec("results"); }} />}
        {bt ? <YearRow year={btYear} setYear={setBtYear} /> : <>
        <div className="gd-period" role="group" aria-label="Period">{PERIOD_MAIN.map(([v, l]) => <button key={v} type="button" className={(v === "custom" ? more || !PERIOD_MAIN.slice(0, 4).some((p) => p[0] === days) : days === v) ? "on" : ""} onClick={() => { if (v === "custom") setMore(!more); else { pickDays(v); setMore(false); } }}>{l}</button>)}</div>
        {more && <div className="gd-period-more">{PERIOD_MORE.map(([v, l]) => opt(days, v, l, pickDays))}
          {days === "custom" && <span className="gd-dates"><label>From <input type="date" value={dFrom} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} onChange={(e) => setDTo(e.target.value)} /></label></span>}</div>}
        </>}
        <button type="button" className="gd-filters-btn" onClick={() => setFiltersOpen(!filtersOpen)} aria-expanded={filtersOpen}>Filters{nSet ? ` · ${nSet} set` : ""} {filtersOpen ? "▴" : "▾"}</button>
        <div className={`gd-boxes ${filtersOpen ? "open" : ""}`}>
          {box("Play", f.play < 0 ? "All" : SHORT[f.play], <>{opt(f.play, -1, "All", (v) => set("play", v))}{SHORT.map((s, i) => (i === 4) === (f.product === "breakout") ? opt(f.play, i, s, (v) => set("play", v)) : null)}</>)}
          {box("Charts", f.tf.length ? f.tf.map(tfName).join(", ") : "All", <><button type="button" className={f.tf.length === 0 ? "on" : ""} onClick={() => set("tf", [])}>All</button>{ALL_TFS.map((v) => <button key={v} type="button" className={f.tf.includes(v) ? "on" : ""} aria-pressed={f.tf.includes(v)} onClick={() => toggleTf(v)}>{tfName(v)}</button>)}</>)}
          {box("Side", f.side === "all" ? "All" : f.side === "buy" ? "Buy" : "Sell", <>{(["all", "buy", "sell"] as const).map((v) => opt<Filters["side"]>(f.side, v, v === "all" ? "All" : v === "buy" ? "Buy" : "Sell", (x) => set("side", x)))}</>)}
          {box("Session", sessionName, <>{opt<Filters["session"]>(f.session, "all", "All", (v) => set("session", v))}{(["asian", "london", "newyork"] as const).map((s) => opt<Filters["session"]>(f.session, s, SESSION_LABELS[s], (v) => set("session", v)))}
            <small className="gd-box-note">Parts of the day (PKT)</small>{PARTS.map(([k, l, a, b]) => opt<Filters["session"]>(f.session, k, `${l} ${String(a).padStart(2, "0")}:00-${String(b - 1).padStart(2, "0")}:59`, (v) => set("session", v)))}</>)}
          {box("Dot", f.dot || "Any", <>{opt(f.dot, "", "Any", (v) => set("dot", v))}{DOTS.map((d) => opt(f.dot, d, d, (v) => set("dot", v)))}</>)}
          {box("Exit", EXITS.find((e) => e[0] === f.exit)![1], <>{EXITS.map(([k, l]) => opt(f.exit, k, l, (v) => set("exit", v)))}</>)}
          {box("Trades", WHICH.find((w) => w[0] === f.which)![1], <>{WHICH.map(([k, l]) => opt(f.which, k, l, (v) => set("which", v)))}</>)}
          {box("Lot · cost", `${f.oneLot ? oneName(f.product) : "Lot used"} · cost ${f.cost ? "on" : "off"}`, <>{opt(f.oneLot, false, "Lot used", (v) => set("oneLot", v))}{opt(f.oneLot, true, oneName(f.product), (v) => set("oneLot", v))}<small className="gd-box-note">Cost ($17 a lot)</small>{opt(f.cost, true, "On", (v) => set("cost", v))}{opt(f.cost, false, "Off", (v) => set("cost", v))}</>)}
        </div>
        </>}
      </>}
    </section>
    {!present && !showJudge && <nav className="gd-tabs" aria-label="Sections">{SECTIONS.filter((s) => !HIDDEN_TABS.includes(s.k)).map((s) => <button key={s.k} type="button" className={sec === s.k ? "on" : ""} aria-current={sec === s.k ? "page" : undefined} onClick={() => pickSec(s.k)}>{s.label}{s.k === "switches" && isGrid ? <small className="gd-tabnew">NEW</small> : s.ready ? "" : <small>soon</small>}</button>)}</nav>}

    <div className="gd-body">
      {showJudge ? <section className="gd-section" aria-label="Golden Judge"><h2 className="gd-h2">Golden Judge<small> · every {five ? "quarter of an hour" : "full hour"} while gold trades · times in PKT</small></h2>{(() => { const v4 = <JudgeSection today={judge!} m1={candles} px={candles[candles.length - 1]?.c ?? null} open={marketOpen(Date.now())} />; return five ? <JudgeSection5 today={five} m1={candles} px={candles[candles.length - 1]?.c ?? null} open={marketOpen(Date.now())} old={v4} /> : v4; })()}</section> : (() => { const list = SECTIONS.filter((s) => s.k === sec);   // each tab opens its own section (phone too: the tabs are a grid there)
        return list.map((s) => <section key={s.k} className="gd-section" aria-label={s.label}>
          {s.k === "results" && isToday ? <h2 className="gd-h2 gd-today-h"><i className="gd-live-dot" aria-hidden />Today{pxNow != null && pxMin > 0 && <span className="gd-goldnow">Gold {pxNow.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · {hmP(pxMin)} PKT{utc ? ` · ${hmU(pxMin)} UTC` : ""}</span>}<small>{productName} · live, updated every minute</small></h2> : <h2 className="gd-h2">{s.label}<small> · {productName} · {bt ? `back-test ${btYear === "all" ? "2021–2026" : btYear}` : s.k === "day" ? "one trading day (the period buttons do not act here)" : per.dayLabel}</small></h2>}
          {isGrid && (bt || ver !== "origin") && s.k !== "results" && s.k !== "switches" && <p className="gd-banner">{bt ? "The Back-test has day totals per version only: it is shown on the Results and Switches tabs." : `${vName(ver)} comes to this section in the next steps; it shows Golden Origin (today's page) for now.`}</p>}
          {(working || (loading && !isToday)) && !bt && s.k !== "replay" ? <p className="gd-empty gd-working" role="status">{loading ? "Reading the trades…" : "Working out…"}</p>
            : bt && s.k === "results" ? (vd ? <BacktestView vd={vd} ver={ver} year={btYear} /> : <p className="gd-empty">{vfile === null ? "The back-test files are not on this server yet." : "Reading the back-test…"}</p>)
            : s.k === "results" && isToday ? <><Today judge={judge ?? null} five={five} f={f} prods={prods} live={live} candles={candles} readAt={readAt} dots={dots} utc={utc} d0={d0} loading={loading || cState === "wait"} onPx={setPxMin}
              /* 23 Dec open list B5: the day minute by minute for a past day in the one-day view too (arrows back from today) */
              dayChart={loading ? null : <DayChartCard f={f} name={PRODUCTS.find((x) => x[0] === f.product)![1]} data={data} live={live} utc={utc} days={cDays} prodOf={dayProd} onDay={setOldDay} lotsNote={lotsM === "page" ? "" : `${lotsM[0].toUpperCase()}${lotsM.slice(1)} lots from the start of the day`} />} />
              <AcctCards starts={data.starts} prods={prods0} four={data.four} from={per.from} to={per.to} label={per.dayLabel} loading={loading} /></>
            : s.k === "results" && isGrid && ver !== "origin" && verOn && !gridP ? <p className="gd-empty gd-working" role="status">Working out…</p>
            : s.k === "results" ? <><Results f={f} p={prods[f.product]} from={per.from} to={per.to} label={per.dayLabel} utc={utc} four={data.four} ver={ver} vd={isGrid ? vdx : null}
                dayChart={loading ? null : <DayChartCard f={f} name={PRODUCTS.find((x) => x[0] === f.product)![1]} data={data} live={live} utc={utc} days={cDays.filter((d) => tradingDayStart(d) >= per.from && tradingDayStart(d) < per.to)} prodOf={() => prods[f.product]} lotsNote={lotsM === "page" ? "" : `${lotsM[0].toUpperCase()}${lotsM.slice(1)} lots of the period`} showLosers />} /* onDay={(d) => { setDayPick(d); setSec("day"); window.scrollTo({ top: 0 }); }} -- Day view hidden (user 21 Dec) */ />{f.product === "breakout" && <Breakouts rows={prods.breakout?.bo} from={per.from} to={per.to} label={per.dayLabel} utc={utc} />}<AcctCards starts={data.starts} prods={prods0} four={data.four} from={per.from} to={per.to} label={per.dayLabel} loading={loading} /></>
            : s.k === "switches" && isGrid ? (<><GridSwitches g={prods.grid?.g ?? grid} product="grid" data={data} loading={loading} fromMs={per.from} toMs={per.to} sw={gsw} onSw={flipSw} onReset={() => setGsw({})} from={per.from > 0 ? tradingDayOf(per.from + 3600000) : "0000-00-00"} to={Number.isFinite(per.to) ? tradingDayOf(per.to - 3600000) : "9999-12-31"} label={per.dayLabel} /><SwitchLog own={data.swl} />{vdx ? <Switches vd={vdx} ver={ver} src={src} from={per.from > 0 ? tradingDayOf(per.from + 3600000) : "0000-00-00"} to={Number.isFinite(per.to) ? tradingDayOf(per.to - 3600000) : "9999-12-31"} label={per.dayLabel} btYear={btYear} /> : <p className="gd-empty">{vfile === null ? "The switch files are not on this server yet." : "Reading the switches…"}</p>}<ProductSwitches product={f.product} data={data} loading={loading} gridSw={gsw} /></>)
            : s.k === "switches" ? <><GridSwitches g={grid0} product={f.product} data={data} loading={loading} fromMs={per.from} toMs={per.to} onSw={flipSw} onReset={() => setGsw({})} from="" to="" label={per.dayLabel} /><ProductSwitches product={f.product} data={data} loading={loading} /><SwitchLog own={data.swl} /></>
            : s.k === "replay" ? <ReplayView />
            : s.k === "signals" ? <Signals f={f} from={per.from} to={per.to} label={per.dayLabel} utc={utc} sig={prods.signals} tests={testsP} hv={prods.harvest} />
            : s.k === "combinations" ? <Combos f={f} p={prods[f.product]} from={per.from} to={per.to} label={per.dayLabel} />
            : s.k === "day" ? <DayView f={f} p={prods[f.product]} day={dayPick} setDay={setDayPick} utc={utc} data={data} />
            : s.k === "risk" ? <Risk f={f} prods={prods} from={per.from} to={per.to} label={per.dayLabel} utc={utc} data={data} live={live} d0={d0} zones={zones} changes={changes} />
            : s.k === "exits" ? <Exits f={f} p={prods[f.product]} from={per.from} to={per.to} label={per.dayLabel} four={data.four} />
            : s.k === "zones" ? <Zones from={per.from > 0 ? new Date(per.from).toISOString().slice(0, 10) : ""} to={Number.isFinite(per.to) ? new Date(per.to + 86400000).toISOString().slice(0, 10) : ""} label={per.dayLabel} rows={loading ? [] : grid.all} four={data.four} />
            : s.k === "conditions" ? <Conditions f={f} p={prods[f.product]} from={per.from} to={per.to} label={per.dayLabel} utc={utc} data={data} zones={zones} />
            : s.k === "time" ? <Time f={f} p={prods[f.product]} from={per.from} to={per.to} label={per.dayLabel} utc={utc} high={high} />
            : s.k === "timeframes" ? <Timeframes f={f} p={prods[f.product]} from={per.from} to={per.to} label={per.dayLabel} utc={utc} />
            : <p className="gd-empty gd-soon">This section comes next, in the order of the team&apos;s design (A Today first, then B Results, C Timeframes, D Time, E Conditions, F Switches, G Exits, H Zones, I Signals, J Risk, K Combinations, L Day view).</p>}
        </section>); })()}
      {!present && <details className="gd-glossary"><summary>How to read this page</summary><dl>
        <dt>Lot used</dt><dd>The lot each trade had on its product (Golden Grid: its own lot with the lot switches; Golden Signals: the tier lot; Golden Harvest: 0.05 x its factor, a signal at its signal lot). &quot;0.1 lot&quot; (Golden Grid) / &quot;1 lot&quot; (Signals, Harvest) shows every trade at that one flat lot. Golden Grid lots: the lot by its rules x the base lot 0.1, rounded down to 0.01.</dd>
        <dt>Golden Map</dt><dd>The exit the Golden Map chose for each trade (Run, Strike, Split or Guard); the default exit of every figure.</dd>
        <dt>After cost</dt><dd>Spread and fees, $17 a lot round trip, taken off every trade.</dd>
        <dt>Dot</dt><dd>The market condition of the last H1 candle closed before the entry: Bull, Bear or Range (ADX under 20), or an arrow (X→Y) when it changed in the 6 candles before.</dd>
        <dt>Profit factor</dt><dd>Dollars won ÷ dollars lost.</dd>
        <dt>Luck test</dt><dd>Used only in Combinations: how far a group earns above the other trades of the same days, counted by day, against a bar that rises with the number of groups scored.</dd>
      </dl></details>}
    </div>
    {upBtn && !present && <button type="button" className="gd-totop" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Back to the top" title="Back to the top">↑</button>}
    <footer className="gd-foot"><img src={theme === "light" ? "/brand/alexior_logo_on_light.png" : "/brand/alexior_logo_on_dark.png"} alt="Alexior, powered by eMiracleX" width={150} height={58} /></footer>
  </main></LotsCtx.Provider>;
}
