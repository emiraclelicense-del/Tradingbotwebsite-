"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import SiteNav from "../site-nav";
import PlanBox from "./plan-box";
import AcctLinesCard from "./acct-lines-card";
import { acctLine, GRID_SPEC, gridAcctTrades, gridPlanTrades, lotPlan } from "./acct-lines";
import QuarterCard from "./quarter-card";
import { PartsCard, QuarterSwitch } from "./parts-card";
import { qzOf } from "./quarter-switch";
import { bookedTl, nowSw } from "./switch-log";
import { Q_FORMS, qInPeriod, qLotOf } from "./quarter";
import LotsBar, { LotsCtx, pctOf, type LotsMode } from "./lots-bar";
import FixedAccountCard from "./fixed-account-card";
import { gridEquity, sizeTrades } from "./planner";
import { supabase } from "../supabase";
import { NYL_KS, GRID_BASE_LOT, SIDE_STOP_USD, ONE_LOT, SC_SCOPES, SWITCH_LIVE, GRID_SW, gridSw, ALL_TFS, isoT, COST, ZL_K, ZL_MAX, DAY_OPTIONS, EMPTY_GOLDEN, GOLDEN_COLS, GoldenData, PAGE, PKT, PLAYS, RES_LABEL, RES_TONE, RR_V, RULE_GROUPS, RULE_INFO, RULE_LABEL, NEW_SWITCHES, SESSION_LABELS, TF_GROUPS, TIME_COLS, bounceSource, computeGolden, fedMark, isSwap, isoOfUnix, kOf, lateHours, loadGoldenFast, low6, num, nyDayOf, nyFirst, nyWeekOf, pktText, pktToday, RUN_LATE_NOTE, TP1_FIX_NOTE, sessionOf, sessionRange, stop100, tagOf, tfLabel, unixUtc, usd, utc } from "./engine";
import type { GoldenFilters, ScScope, DayMode, Session, Res, Row, ScriptZone, RrRow, BrRow, Live, Rule, LiveBar, BookSum } from "./engine";
import { watchTvSync } from "./tvwatch";
import { DayStateBar, PaperLineTables } from "./paper-lines-view";
import { PP_WHAT, type PpKey } from "./paper-lines";
import { useFlips } from "../switch-cards/use-flips";
import { FigLine, MergePaper, lineRes } from "../switch-cards/cards";
import { LAYOUT as ALL_LAYOUT, LINES as ALL_LINES, cardKeys, lineOn, lineSet, notUsed, type Line } from "../switch-cards/list";

// the board of this page: the Golden Grid's switches (the Harvest lot plan switches act on Golden Harvest only)
const LAYOUT = ALL_LAYOUT.map((fm) => ({ ...fm, cards: fm.cards.filter((c) => !c.lines.every((l) => notUsed("grid", l.k))) })).filter((fm) => fm.cards.length);
const LINES = ALL_LINES.filter((l) => !notUsed("grid", l.k));
import type { Fig } from "../switch-cards/compute";
import { isOn } from "../dashboard/switch-fams";
import { tradingDayOf, tradingDayStart } from "../trading-day";

const MAP_RULE = "Bounce M1-M6: Strike after a quiet day, otherwise Guard (Run if no Guard result); Bounce M10+: Run; Reclaim M10, M12, M15: Strike; Reclaim M1-M6: Strike after a quiet day and H1 ADX at entry from 15 to below 25, otherwise Run; Reclaim M20+, Rebound, Break: Run; moving-day trades: their paper value.";
// "16 Dec 2026 06:50" (UTC)
// the switches under "Rules and switches": the Golden Map with each switch on / off
const SW_KEYS = ["v1", "sw", "zl", "c1", "s1", "s2", "s3", "s4", "s5a", "s5b", "s6a", "s6c", "s6b", "t4r", "v1s", "n1", "q1", "dtp", "gbl", "bba", "nyr", "a1s", "b24", "d2", "qa", "qa4", "qb", "qc", "qd", "qe", "sc", "sc15", "scF", "bt", "btL", "rt", "wsw", "na11", "nyl", "rtc", "md", "gm", "t2", "rm", "tg", "pp3", "hl", "ss", "qt", "sch", "bo2", "af", "rw", "mt"] as const;
type SwKey = (typeof SW_KEYS)[number];
const PP_OF: Partial<Record<string, PpKey>> = { t2: "t2", rm: "rm", tg: "tg", pp3: "all" };
const whenUtc = (ms: number) => (Number.isFinite(ms) ? `${new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })} ${new Date(ms).toISOString().slice(11, 16)}` : "—");

// "2026-12-17 06:50:12" (UTC) from an ISO time
const stampUtc = (iso?: string) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString().slice(0, 19).replace("T", " ") : "—");

export default function GoldenDemosPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openList, setOpenList] = useState(false);    // the Open (running now) card: click for the list of the open trades
  const [strat, setStrat] = useState<number>(-1);              // -1 = all four, else index in PLAYS
  const [demo, setDemo] = useState(false);
  const [sw, setSw] = useState(true);                          // DEMO V1 (16 Dec): the 4 new switches B / C / D / E (on by default)
  const [c1, setC1] = useState(false);                         // 17 Dec: C1 trend day (Reclaim M1-M6 Golden Map Strike -> Run on a trend day); off by default (17 Dec switches note)
  const [s1, setS1] = useState(true);                          // 17 Dec four switches: 1 no Reclaim H1-H4, 2 lot x1.3 aligned, 3 pause after a stalled move, 4 no Rebound 01:00 UTC
  const [s2, setS2] = useState(true);
  const [s3, setS3] = useState(GRID_SW.s3);   // off, on paper since the 28 Dec setup
  const [s4, setS4] = useState(true);
  const [s5a, setS5a] = useState(true);    // 17 Dec switch 5 (Fed rule): 5a on by default, 5b off
  const [s5b, setS5b] = useState(true);     // 17 Dec (user): every switch on by default
  const [s6a, setS6a] = useState(true);     // 17 Dec switch 6 (tide); on by default (user, 17 Dec)
  const [s6b, setS6b] = useState(true);
  // 17 Dec switches note (defaults): 6c 6a only when the day ran 2 ATR against ON, Tide 4 release ON, V1 Shanghai volume OFF,
  // N1 New York lock OFF, Q1 quiet day holds Strike OFF; every switch stays on the page, on or off
  const [s6c, setS6c] = useState(true);
  const [t4r, setT4r] = useState(true);
  const [v1s, setV1s] = useState(false);
  const [n1, setN1] = useState(false);
  const [q1, setQ1] = useState(false);
  // 18 Dec: Double turn pause ON (H1 candles of the structure, 8, a setting), Give-back lock OFF
  const [dtp, setDtp] = useState(GRID_SW.dtp);
  const [dtN, setDtN] = useState(8);
  const [gbl, setGbl] = useState(false);
  // 18 Dec v2: the pause length ("clear" = until clear, default), Bull→Bear Asia only ON, NY first hour release ON, Rebound
  // 3-zone target ON
  const [dtm, setDtm] = useState<"clear" | "4h">("clear");
  const [bba, setBba] = useState(GRID_SW.bba);
  // 30 Dec (team note): Wait for the retracement, Market turn (in place of Double turn pause and Bull to Bear Asia only)
  const [rw, setRw] = useState(GRID_SW.rw); const [mt, setMt] = useState(GRID_SW.mt);
  const [nyr, setNyr] = useState(true);
  const [a1s, setA1s] = useState(true);
  // 18 Dec v4: Bounce lot with the 24-hour move ON (on trial)
  const [b24, setB24] = useState(true);
  // 22 Dec part 1: the quiet-day lines Q1a-Q1e ON (Q1a's tide-4 line ON), second close ON (tides 4, 2 closes, the $15 line on
  // the first stop close), "further against" OFF (paper), Bounce target at tide 4 ON ($12, tide 4, the $7 lock), W and NA 11 OFF (paper)
  const [qa, setQa] = useState(GRID_SW.qa); const [qa4, setQa4] = useState(GRID_SW.qa4); const [qb, setQb] = useState(GRID_SW.qb);
  const [qc, setQc] = useState(GRID_SW.qc); const [qd, setQd] = useState(GRID_SW.qd); const [qe, setQe] = useState(GRID_SW.qe);
  const [sc, setSc] = useState(GRID_SW.sc); const [scT, setScT] = useState<ScScope>(GRID_SW.scT); const [scN, setScN] = useState(GRID_SW.scN);
  const [sc15, setSc15] = useState(GRID_SW.sc15); const [scF, setScF] = useState(GRID_SW.scF);
  const [bt, setBt] = useState(GRID_SW.bt); const [btU, setBtU] = useState(GRID_SW.btU); const [btT, setBtT] = useState<"4" | "all">(GRID_SW.btT); const [btL, setBtL] = useState(GRID_SW.btL);
  const [rt, setRt] = useState(GRID_SW.rt); const [rtU, setRtU] = useState(GRID_SW.rtU); const [rtL, setRtL] = useState(GRID_SW.rtL);
  // 23 Dec paper lines T2 / RM / TG: off (paper) on the board; On = a what-if
  const [t2, setT2] = useState(false), [rm, setRm] = useState(false), [tg, setTg] = useState(false);
  const [wsw, setWsw] = useState(GRID_SW.wsw); const [na11, setNa11] = useState(GRID_SW.na11);
  // 22 Dec (decided): New York lock ON, day line 60,000, 1.5 x H1 ATR
  // 24 Dec (team, Part 3): Hour lots (Lot) and Side stop (Event)
  const [hl, setHl] = useState(GRID_SW.hl); const [ss, setSs] = useState(GRID_SW.ss);
  const [bo2, setBo2] = useState(GRID_SW.bo2); const [af, setAf] = useState(GRID_SW.af);
  // 24 Dec (team, message 1): Quiet Tide (gate, qtP = on paper) and Second chance (event: sch = on, booked on this page; schP = on paper; schH = half lot, schO = Side stop obeyed)
  const [qt, setQt] = useState(GRID_SW.qt); const [qtP, setQtP] = useState(GRID_SW.qtP); const [sch, setSch] = useState(GRID_SW.sch);
  const [schP, setSchP] = useState(GRID_SW.schP); const [schH, setSchH] = useState(GRID_SW.schH); const [schO, setSchO] = useState(GRID_SW.schO);
  const [nyl, setNyl] = useState(GRID_SW.nyl); const [nylD, setNylD] = useState(GRID_SW.nylD); const [nylK, setNylK] = useState(GRID_SW.nylK);
  // 22 Dec note 1: Rebound two-close stop ON, 2 closes, emergency 1.5
  const [rtc, setRtc] = useState(GRID_SW.rtc); const [rtcN, setRtcN] = useState(GRID_SW.rtcN); const [rtcE, setRtcE] = useState(GRID_SW.rtcE);
  // 23 Dec notes 3 / 5 (PAPER): Move-day targets and Good-morning Bounces; md / gm = traded, mdP / gmP = worked out on paper
  const [md, setMd] = useState(GRID_SW.md); const [mdP, setMdP] = useState(GRID_SW.mdP); const [mdLn, setMdLn] = useState(GRID_SW.mdLn); const [mdU, setMdU] = useState(GRID_SW.mdU); const [mdS, setMdS] = useState(GRID_SW.mdS); const [mdE, setMdE] = useState(GRID_SW.mdE);
  const [gm, setGm] = useState(GRID_SW.gm); const [gmP, setGmP] = useState(GRID_SW.gmP); const [gmU, setGmU] = useState(GRID_SW.gmU); const [gmS, setGmS] = useState(GRID_SW.gmS);
  const [d2, setD2] = useState(false);
  // under every switch: the Golden Map with the switch on and off (the other switches and filters as chosen); worked out only while
  // "Rules and switches" is open, one switch at a time so the page stays usable
  const [swOpen, setSwOpen] = useState(false);
  const [zl, setZl] = useState(GRID_SW.zl);                          // DEMO V1 addendum (16 Dec): Reclaim lot by zone size (off, on paper since the 28 Dec setup)
  const [v1, setV1] = useState(true);                          // 15 Dec: Golden Flow V1 (Reclaims with the daily trend not stopped by Golden Flow)                     // false = the TradingView script, true = the demo account EA
  const [tf, setTf] = useState<string[]>([]);
  const toggleTf = (v: string) => setTf((cur) => (v === "all" ? [] : cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));
  const [days, setDays] = useState<DayMode>("all");
  const [dFrom, setDFrom] = useState(() => new Date(Date.now() + PKT - 7 * 86400000).toISOString().slice(0, 10));
  const [dTo, setDTo] = useState(pktToday);
  const [session, setSession] = useState<"all" | Session>("all");
  const [side, setSide] = useState<"all" | "buy" | "sell">("all");
  const [res, setRes] = useState<"all" | "skip" | Res>("all");
  const [page, setPage] = useState(0);

  useEffect(() => { document.body.dataset.theme = "dark"; }, []);

  const [data, setData] = useState<GoldenData>(EMPTY_GOLDEN);
  useEffect(() => {
    let alive = true, readAt: string | undefined;
    async function load(fresh = false) {
      if (!fresh) setLoading(true);
      const d = await loadGoldenFast(supabase, fresh);
      if (d.error) setError(d.error);
      if (!alive) return;
      readAt = d.readAt; setData(d); setLoading(false);
    }
    // show what is stored (the server's copy, one request), then let the website collect the newest TradingView alerts and,
    // when new rows came in, read again
    // 18 Dec: checked again every minute, so open trades show within about a minute (tvwatch.ts)
    let stop = () => {};
    load().then(() => { if (alive) stop = watchTvSync(() => readAt, () => load(true)); });
    return () => { alive = false; stop(); };
  }, []);
  // 18 Dec (open trades window, item 7): the 1-minute candles of today's trading day, read again every minute, for the open
  // P/L at the last close (the stored candles of the page load + these)
  const [live, setLive] = useState<LiveBar[]>([]);
  useEffect(() => {
    let alive = true;
    const read = async () => {
      const from = new Date(tradingDayStart(tradingDayOf(Date.now()))).toISOString(), out: LiveBar[] = [];
      for (let k = 0; k < 3; k++) {
        const { data: rows, error: e } = await supabase.from("m1_candles").select("t,h,l,c").eq("symbol", "XAUUSD").gte("t", from).order("t").range(k * 1000, k * 1000 + 999);
        if (e || !rows) return;
        for (const x of rows as { t: string; h: number; l: number; c: number }[]) out.push({ m: Math.floor(Date.parse(x.t) / 60000), h: Number(x.h), l: Number(x.l), c: Number(x.c) });
        if (rows.length < 1000) break;
      }
      if (alive) setLive(out);
    };
    read(); const id = setInterval(read, 60000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  const [hv, setHv] = useState<number | null>(null);   // the hovered minute of the open P/L line
  const { rr, hidden } = data;
  // 30 Dec: the switches as they are now (the code's board with the changes made on the page), and their history: a trade is booked with the
  // switches of its entry minute. A switch set another way here (a what-if) counts for every trade
  const board = useMemo(() => nowSw("grid", data.swl, GRID_SW), [data.swl]);
  const tl = useMemo(() => bookedTl("grid", data.swl, { v1, sw, zl, c1, s1, s2, s3, s4, s5a, s5b, s6a, s6b, s6c, t4r, v1s, n1, q1, dtp, gbl, bba, nyr, a1s, b24, d2, qa, qa4, qb, qc, qd, qe, sc, sc15, scF, bt, btL, rt, wsw, na11, nyl, rtc, md, gm, t2, rm, tg, hl, ss, qt, sch, bo2, af, rw, mt }, GRID_SW),
    [data.swl, v1, sw, zl, c1, s1, s2, s3, s4, s5a, s5b, s6a, s6b, s6c, t4r, v1s, n1, q1, dtp, gbl, bba, nyr, a1s, b24, d2, qa, qa4, qb, qc, qd, qe, sc, sc15, scF, bt, btL, rt, wsw, na11, nyl, rtc, md, gm, t2, rm, tg, hl, ss, qt, sch, bo2, af, rw, mt]);
  const g0 = useMemo(() => computeGolden(data, { days, dFrom, dTo, tf, session, side, res, strat, demo, loading, v1, sw, zl, c1, s1, s2, s3, s4, s5a, s5b, s6a, s6b, s6c, t4r, v1s, n1, q1, dtp, dtN, gbl, dtm, bba, nyr, a1s, b24, d2, qa, qa4, qb, qc, qd, qe, sc, scT, scN, sc15, scF, bt, btU, btT, btL, rt, rtU, rtL, wsw, na11, nyl, nylD, nylK, rtc, rtcN, rtcE, md, mdP, mdLn, mdU, mdS, mdE, gm, gmP, gmU, gmS, t2, rm, tg, hl, ss, qt, qtP, sch, schP, schH, schO, bo2, af, rw, mt, tl, qz: qzOf(data) }), [data, days, dFrom, dTo, tf, session, side, res, strat, demo, loading, v1, sw, zl, c1, s6c, t4r, v1s, n1, q1, dtp, dtN, gbl, dtm, bba, nyr, a1s, b24, s1, s2, s3, s4, s5a, s5b, s6a, s6b, d2, qa, qa4, qb, qc, qd, qe, sc, scT, scN, sc15, scF, bt, btU, btT, btL, rt, rtU, rtL, wsw, na11, nyl, nylD, nylK, rtc, rtcN, rtcE, md, mdP, mdLn, mdU, mdS, mdE, gm, gmP, gmU, gmS, t2, rm, tg, hl, ss, qt, qtP, sch, schP, schH, schO, bo2, af, rw, mt, tl]);
  // 24 Dec (team, compounding option): Lots = Fixed / Ladder / Weekly - every figure at that account line's lots (the page's
  // own trades of the period at their lot = the plan; the account card below keeps the page lots)
  const [lots, setLots] = useState<LotsMode>("page");
  const plan = useMemo(() => (lots === "page" || demo || loading ? null : lotPlan(gridPlanTrades(g0.shown, g0.lotOf, g0.lotLc), GRID_SPEC, lots, data.four, `${lots}|${Math.random().toString(36).slice(2)}`)), [g0, lots, demo, loading, data.four]);
  const g = useMemo(() => (plan ? computeGolden(data, { ...{ days, dFrom, dTo, tf, session, side, res, strat, demo, loading, v1, sw, zl, c1, s1, s2, s3, s4, s5a, s5b, s6a, s6b, s6c, t4r, v1s, n1, q1, dtp, dtN, gbl, dtm, bba, nyr, a1s, b24, d2, qa, qa4, qb, qc, qd, qe, sc, scT, scN, sc15, scF, bt, btU, btT, btL, rt, rtU, rtL, wsw, na11, nyl, nylD, nylK, rtc, rtcN, rtcE, md, mdP, mdLn, mdU, mdS, mdE, gm, gmP, gmU, gmS, t2, rm, tg, hl, ss, qt, qtP, sch, schP, schH, schO, bo2, af, rw, mt, tl, qz: qzOf(data) }, lp: plan }) : g0), [g0, plan]);   // eslint-disable-line react-hooks/exhaustive-deps
  const { calculatedAt, exDD, ddStat, stDD, ddAll, ddWeeks, fourTable, lotOf, lotBase, c1On, c1Stat, zlOn, zlStat, h4At, h4Show, span, stMap, mapStat, goldenMap, exitWeeks, quiet, today, from, to, dayLabel, pass, demoTf, sShown, skShown, lShown, brShown, rrOf, sum, sRun, gShown, sGuard, weeks, rrSum, rbS, brT, brS, r1Yes, mdLive, mdOf, oldH, rlMake, per, mv, fx, isoUtc, money, gin, rrTps, trendOf, bounceRow, bounceSkRow, breakRow, rrRow, rowsBy, scriptRows, demoInfo, demoBy, demoOf, demoRows, rowsOf, statOf, all, shown, st, ruleStat, cellOf, stR, lab, labelOf, passNT, thisWeek, rulesFor, rulesTable, byDay, tfTable, sStrike, sSplit, rcS } = g;
  const bk = useMemo(() => g.book(g.all, live), [g, live]);
  // 18 Dec (D4): the equity drawdowns of these results (open trades marked each minute) and the most lots open at once
  const geq = useMemo(() => (demo || loading ? null : gridEquity(g.shown, g.lotOf, data.four)), [g, data.four, demo, loading]);
  // 24 Dec: the trades of the Fixed / Ladder / Weekly account card (the period shown, at the lot used)
  const acctT = useMemo(() => (demo || loading ? [] : gridAcctTrades(g0.shown, g0.lotOf, g0.lotLc)), [g0, demo, loading]);
  const fKey = JSON.stringify([data.readAt, days, dFrom, dTo, tf, session, side, res, strat, v1, sw, zl, c1, s1, s2, s3, s4, s5a, s5b, s6a, s6b, s6c, t4r, v1s, n1, q1, dtp, dtN, gbl, dtm, bba, nyr, a1s, b24, d2, qa, qa4, qb, qc, qd, qe, sc, scT, scN, sc15, scF, bt, btU, btT, btL, rt, rtU, rtL, wsw, na11, nyl, nylD, nylK, rtc, rtcN, rtcE, md, mdP, mdLn, mdU, mdS, mdE, gm, gmP, gmU, gmS, t2, rm, tg, hl, ss, qt, qtP, sch, schP, schH, schO, bo2, af, rw, mt]);
  // 23 Dec note 6: each switch the other way, worked out in a worker (the page stays usable; kept when the newest rows come
  // in, so the cards fill on a phone too); the period is a cut of one run with every day
  const swKey = JSON.stringify(JSON.parse(fKey).slice(1));
  const swF = useMemo(() => ({ tf, session, side, res, strat, v1, sw, zl, c1, s1, s2, s3, s4, s5a, s5b, s6a, s6b, s6c, t4r, v1s, n1, q1, dtp, dtN, gbl, dtm, bba, nyr, a1s, b24, d2, qa, qa4, qb, qc, qd, qe, sc, scT, scN, sc15, scF, bt, btU, btT, btL, rt, rtU, rtL, wsw, na11, nyl, nylD, nylK, rtc, rtcN, rtcE, md, mdP, mdLn, mdU, mdS, mdE, gm, gmP, gmU, gmS, t2, rm, tg, hl, ss, qt, qtP, sch, schP, schH, schO, bo2, af, rw, mt }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [swKey]);
  const swKeys = useMemo(() => cardKeys("grid", swF), [swF]);
  const F = useFlips("grid", data, loading || demo, swF, swKeys, g.from, g.to, swOpen && !demo, plan ? lots : "page");
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  // 17 Dec item 8: worst drawdown / worst day / losing days / profit ÷ drawdown (Golden Map after cost, lots used)
  const ddTime = (iso: string) => (iso ? `${iso.slice(8, 10)} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(iso.slice(5, 7)) - 1]} ${iso.slice(11, 16)}` : "");
  const ddLine = (s: ReturnType<typeof ddStat>, full = true) => s.n ? `Worst drawdown ${usd(s.dd.usd)}${full && s.dd.peak ? ` (peak ${ddTime(s.dd.peak)} → bottom ${ddTime(s.dd.bottom)} UTC)` : ""} · worst day ${s.worstDay ? `${usd(s.worstDay.usd)} (${s.worstDay.day})` : "none"} · losing days ${s.losingDays} of ${s.days}${s.ratio != null ? ` · profit ÷ drawdown ${s.ratio.toFixed(1)}` : ""}` : "";
  const pageRows = shown.slice(Math.min(page, pages - 1) * PAGE, Math.min(page, pages - 1) * PAGE + PAGE);
  useEffect(() => { setPage(0); }, [strat, demo, tf, days, dFrom, dTo, session, side, res]);

  async function exportExcel() {
    // 16 Dec exit point: the exit the Golden Map chose (Run without a choice), its time (UTC) and price
    const mxCells = (r: Row) => (r.mx ? [r.mx.used, isoT(r.mx.t), r.mx.px ?? "price not in the script data", [r.mx.fix ? (r.mx.used.startsWith("Strike") ? TP1_FIX_NOTE : "time recalculated on 1-minute candles") : "", r.mx.late ? RUN_LATE_NOTE : ""].filter(Boolean).join("; ")] : ["", "", "", ""]);
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const sumWs = wb.addWorksheet("Summary");
    sumWs.columns = [{ width: 34 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 16 }];
    sumWs.addRow(["Golden Grid", dayLabel, tf.length ? tf.map(tfLabel).join(" ") : "all charts", session === "all" ? "all sessions" : SESSION_LABELS[session], side === "all" ? "both sides" : side]).font = { bold: true, size: 14 };
    sumWs.addRow([]);
    sumWs.addRow(["Golden Bounce from the script (1 lot at E1)", "Zones", "Golden Run", "Golden Strike", "Golden Split"]).font = { bold: true };
    sumWs.addRow(["Total", sShown.length, Math.round(sRun * 100) / 100, Math.round(sStrike * 100) / 100, Math.round(sSplit * 100) / 100]);
    for (const [w, o] of weeks) sumWs.addRow([`Week of ${w}`, o.n, Math.round(o.run * 100) / 100, Math.round(o.strike * 100) / 100, Math.round(o.split * 100) / 100]);
    sumWs.addRow([]);
    sumWs.addRow(["Golden Guard, M1-M6 zones with a Guard result (same zones)", "Zones", "Golden Guard", "Golden Run", "Golden Strike", "Golden Split"]).font = { bold: true };
    sumWs.addRow(["Total", sGuard.n, Math.round(sGuard.guard * 100) / 100, Math.round(sGuard.run * 100) / 100, Math.round(sGuard.strike * 100) / 100, Math.round(sGuard.split * 100) / 100]);
    for (const [w, o] of weeks) if (o.gn > 0) sumWs.addRow([`Week of ${w}`, o.gn, Math.round(o.guard * 100) / 100, Math.round(o.grun * 100) / 100]);
    sumWs.addRow([]);
    sumWs.addRow(["Rebound / Reclaim from the script (1 lot)", "Triggers", "Traded", "Wins", "P/L traded (USD)"]).font = { bold: true };
    sumWs.addRow(["Golden Break (breakers armed / triggered)", brS.n, brS.traded, brS.wins, Math.round(brS.usd * 100) / 100]);
    sumWs.addRow(["Golden Rebound", rbS.n, rbS.traded, rbS.wins, Math.round(rbS.usd * 100) / 100]);
    sumWs.addRow(["Golden Reclaim", rcS.n, rcS.traded, rcS.wins, Math.round(rcS.usd * 100) / 100]);
    sumWs.addRow([]);
    // 11 Dec: the Golden Run with the rules (what the demo script takes) and without them (what the script really traded)
    sumWs.addRow(["Golden Run from the script, 0.1 lot (cost $17 a lot)", "Trades with the rules", "With the rules (USD)", "With the rules, after cost", "Trades without the rules", "Without the rules (USD)", "Without, after cost", "Golden Strike with the skips on", "Golden Split with the skips on", "Golden Guard with the skips on (trades)"]).font = { bold: true };
    const rsRow = (name: string, r: ReturnType<typeof ruleStat>) => sumWs.addRow([name, r.n, Math.round(r.usd * 100) / 100, Math.round(r.cost * 100) / 100, r.rawN, Math.round(r.rawUsd * 100) / 100, Math.round(r.rawCost * 100) / 100, Math.round(r.strike * 100) / 100, Math.round(r.split * 100) / 100, r.gN ? `${Math.round(r.guard * 100) / 100} (${r.gN})` : ""]);
    PLAYS.forEach((p, i) => rsRow(p, ruleStat(scriptRows(i))));
    rsRow("All four", ruleStat([0, 1, 2, 3].flatMap(scriptRows))).font = { bold: true };
    sumWs.addRow([]);
    sumWs.addRow(["Rules (a mark YES = not taken; the moving day: taken). Rows from before the switch-on keep their result.", "Strategy", "Switched on (UTC)", `This week (${thisWeek}): trades`, "This week: made / would have made (USD)", "All time: trades", "All time: made / would have made (USD)"]).font = { bold: true };
    for (const r of rulesFor([0, 1, 2, 3])) sumWs.addRow([`${RULE_LABEL[r.rule] ?? r.rule} (${RULE_INFO[r.rule][1]})`, RULE_INFO[r.rule][0], RULE_INFO[r.rule][2], r.wkN, Math.round(r.wkUsd * 100) / 100, r.n, Math.round(r.usd * 100) / 100]);
    sumWs.addRow(["Reclaim daily limit", "Golden Reclaim", "OFF from 11 Dec 2026 21:45 UTC"]);
    sumWs.addRow(["Rule 3 (paper mark)", "Golden Bounce", "mark only"]);
    sumWs.addRow([]);
    sumWs.addRow([`By week and trading day (to 17:00 New York), ${strat < 0 ? "all four" : PLAYS[strat]}`, "Trades with the rules", "With the rules (USD)", "With the rules, after cost", "Trades without the rules", "Without the rules (USD)", "Without, after cost", "Golden Map (USD)", "Golden Map, after cost"]).font = { bold: true };
    for (const [w, o] of byDay.weeks) {
      sumWs.addRow([`Week of ${w}`, o.n, Math.round(o.usd * 100) / 100, Math.round((o.usd - COST * ONE_LOT * o.n) * 100) / 100, o.rn, Math.round(o.rusd * 100) / 100, Math.round((o.rusd - COST * ONE_LOT * o.rn) * 100) / 100, Math.round(o.map * 100) / 100, Math.round((o.map - COST * ONE_LOT * o.mn) * 100) / 100]).font = { bold: true };
      for (const [d, x] of byDay.days.filter(([d]) => nyWeekOf(d) === w)) sumWs.addRow([`   ${d}`, x.n, Math.round(x.usd * 100) / 100, Math.round((x.usd - COST * ONE_LOT * x.n) * 100) / 100, x.rn, Math.round(x.rusd * 100) / 100, Math.round((x.rusd - COST * ONE_LOT * x.rn) * 100) / 100, Math.round(x.map * 100) / 100, Math.round((x.map - COST * ONE_LOT * x.mn) * 100) / 100]);
    }
    sumWs.addRow([]);
    // 12 Dec K5: by Move score, at each lot, dollars added by the larger lots by week, the clear 15-minute trend and the cold brake
    {
      const r2 = (x: number) => Math.round(x * 100) / 100, all4 = [0, 1, 2, 3].flatMap(scriptRows).filter((r) => r.rl && r.rl.pl != null);
      const kRows = all4.filter((r) => r.rl!.inR), P = (r: Row) => r.rl!.pl ?? 0, LT = (r: Row) => r.rl!.k?.lot ?? 1, wkOf = (r: Row) => nyWeekOf(nyDayOf(Date.parse(r.rl!.t0)));
      sumWs.addRow(["Move score (trades with the rules; K1)", "Trades", "Win rate (after $17)", "Result at 1 lot (USD)", "Result at the lot used (USD)"]).font = { bold: true };
      for (const n of [0, 1, 2, 3, -1]) { const xs = kRows.filter((r) => (r.rl!.k?.ms ?? -1) === n);
        sumWs.addRow([n < 0 ? "no reading (1-minute data missing)" : `Move score ${n}`, xs.length, xs.length ? `${Math.round((xs.filter((r) => P(r) - COST > 0).length / xs.length) * 100)}%` : "", r2(sum(xs.map(P))), r2(sum(xs.map((r) => P(r) * LT(r))))]); }
      sumWs.addRow([]);
      sumWs.addRow(["Lot used (K1 Move score + K2 EMA 50 cell)", "Trades", "Result at 1 lot (USD)", "Result at the lot used (USD)", "At the lot used, after $17 a lot"]).font = { bold: true };
      for (const l of [1, 1.5, 2]) { const xs = kRows.filter((r) => LT(r) === l); sumWs.addRow([`${l} lot`, xs.length, r2(sum(xs.map(P))), r2(sum(xs.map((r) => P(r) * l))), r2(sum(xs.map((r) => (P(r) - COST) * l)))]); }
      sumWs.addRow([]);
      sumWs.addRow(["By week (New York)", "Dollars added by the larger lots", "Clear 15-minute trend: Bounces skipped", "Its paper result (USD)", "Cold brake: Bounces marked", "Their result (USD)"]).font = { bold: true };
      const k3 = all4.filter((r) => r.rl!.marks.includes("Clear 15-minute trend")), cb = kRows.filter((r) => r.play === 0 && lab.brake.has(nyDayOf(Date.parse(r.rl!.t0))));
      for (const w of [...new Set(all4.map(wkOf))].sort().reverse()) { const a = kRows.filter((r) => wkOf(r) === w), b = k3.filter((r) => wkOf(r) === w), c = cb.filter((r) => wkOf(r) === w);
        sumWs.addRow([`Week of ${w}`, r2(sum(a.map((r) => P(r) * (LT(r) - 1)))), b.length, r2(sum(b.map(P))), c.length, r2(sum(c.map(P)))]); }
      sumWs.addRow([]);
    }
    sumWs.addRow(["Live demo accounts (MT5 demos not connected yet)", "Trades", "Closed", "Wins", "P/L (USD)"]).font = { bold: true };
    for (const p of PLAYS) { const s = per(p); sumWs.addRow([p, s.n, s.closed, s.wins, Math.round(s.usd * 100) / 100]); }
    // 11 Dec evening (item 7): big chart, double, first target, grade / recommended lot / 100-day mark, the new rules
    const yN = (b: boolean) => (b ? "yes" : "no"), lb = (k: string) => lab.info.get(k);
    const labCols = (k: string, tf: string, t1: number | string | null, t1x?: string) => { const l = lb(k); return [yN(Number(tf) >= 20), l ? yN(l.dbl) : "", t1 ?? "", t1x ?? ""]; };
    // 12 Dec Part K columns: the three readings, Move score, EMA 50 cell, lot used, result at the lot used, order-block candle
    const kCols = (key: string, side: string, play: number, res: number | null, zid: string) => { const k = kOf(key, side, play), wa = (b: boolean) => (b ? "with" : "against");
      return [...(k ? [wa(k.t15), wa(k.s4), k.pos, yN(k.gh), k.ms, k.cell == null ? "" : yN(k.cell), k.lot, res == null ? "" : Math.round(res * k.lot * 100) / 100] : ["", "", "", "", "", "", "", ""]), isoT(isoOfUnix(zid) || null)]; };
    const zidOf = (key: string) => key.split("|").pop()?.split("_")[0] ?? "";
    const labB = (z: ScriptZone) => { const e = num(z.entry), dir = z.side.toLowerCase() === "buy" ? 1 : -1, l = lb(`0|${z.key}${z.touch}`);
      const t1 = low6(z.tf) ? (e == null ? "" : Math.round((e + dir * 7) * 1000) / 1000) : num(z.tp.split("/")[0]?.trim()) ?? "";
      return [...labCols(`0|${z.key}${z.touch}`, z.tf, t1, z.t1x), l?.grade ?? "", l ? l.lot : "", dir === -1 && z.d100 ? "yes" : z.gate.split("~").length > 6 ? "no" : "", yN(nyFirst(z.touch)), yN(lateHours(z.touch)),
        ...kCols(z.key, z.side, 0, z.run, zidOf(z.key)), ...(() => { const k = kOf(z.key, z.side, 0); return k ? [yN(k.clear), k.clear ? k.kdir : "", yN(k.k3)] : ["", "", ""]; })(), yN(lab.brake.has(nyDayOf(Date.parse(z.touch))))]; };
    const labBr = (x: BrRow) => { const ny = !!x.paperTrig && nyFirst(x.t), lh = !!x.paperTrig && lateHours(x.t), ga = x.ga === "1" || x.ga === "2", gb = x.gb === "1" || x.gb === "2";
      return [x.gw ?? "", x.ga ? yN(ga) : "", x.gb ? yN(gb) : "", x.paperTrig ? yN(ny) : "", x.paperTrig ? yN(lh) : "", (ga || gb || ny || lh) && x.paperTrig ? x.res ?? "" : "", ...labCols(`1|${x.key}`, x.tf, num(x.tp), x.t1x), ...kCols(x.key, x.side, 1, x.res, x.zid)]; };
    const labRr = (x: RrRow, i: number) => { const live = x.traded || /^(SKIP|PAUSE): /.test(x.why), h = oldH(x), l = num(x.lvl), dir = x.side.toLowerCase() === "buy" ? 1 : -1;
      const marks = i === 3 ? [live && h != null && h > 72, live && nyFirst(x.trig)] : [live && lateHours(x.trig)];
      const t1 = l == null || x.d == null ? "" : Math.round((l + dir * (x.m5 ? 7 : (i === 2 ? 0.5 : 1) * x.d)) * 1000) / 1000;
      return [...marks.map((m) => (live ? yN(m) : "")), marks.some(Boolean) ? x.own ?? "" : "", ...labCols(`${i}|${x.key}`, x.tf, t1, x.t1x), ...kCols(x.key, x.side, i, x.own, x.zid)]; };
    const zs = wb.addWorksheet("Bounce from the script", { views: [{ state: "frozen", ySplit: 1 }] });
    zs.columns = [["Zone ID", 30], ["Chart", 7], ["Side", 6], ["Touch candle UTC", 19], ["Touch / fill time UTC", 17], ["Script result", 12], ["E1", 10], ["SL", 10], ["Take profit", 26], ["Virtual result", 14], ["Golden Run (USD)", 13], ["Golden Strike (USD)", 13], ["Golden Split (USD)", 13], ["Golden Guard (USD, M1-M6)", 13], ["Golden Guard exit UTC", 17], ["Result source", 34], ["Tag", 12],
      ["Exit time UTC (virtual, last part closed)", 17], ["H4 trend at entry", 8], ["H1 against H4 (closed H1 candles in a row)", 11], ["Rule 1 skip (Monday start, H4 against)", 11], ["Rule 3 would skip", 10], ["Day's open", 10], ["Taken by Moving day", 9], ["Moving day: E1 beyond the day's open (H1 ATRs)", 11], ["Skipped by the news rule (Fed block: FOMC to 16:45 NY, mark only before 10 Dec)", 14], ["Big chart (M20 or above)", 8], ["Double (at entry)", 8], ["First target price", 10], ["First target reached UTC", 19], ["Grade (at the touch)", 10], ["Recommended lot (paper)", 8], ["100-day mark (SELL, mark only)", 9], ["Skipped by the New York pause (08:00-09:00 NY)", 10], ["Skipped by the late-hours pause (16:00-19:00 NY)", 10], ["15-minute trend (EMA 50 / 200)", 9], ["4-hour Supertrend", 9], ["Range position (0 to 1)", 8], ["Going half", 7], ["Move score (0 to 3)", 7], ["In the EMA 50 cell", 7], ["Lot used", 6], ["Result at the lot used (USD)", 12], ["Order-block candle time UTC", 19], ["Clear 15-minute trend", 8], ["Its direction", 7], ["Skipped by the clear 15-minute trend", 9], ["Cold brake would skip", 8]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
    // 9 Dec: gate log + "~H4 trend~Rule 3 count~Rule 1 hit" (Golden_Bounce v1.37 on)
    // Golden_Bounce v1.38 Rule 4: a traded zone with gate pot SKIP was taken by Rule 4
    const rulesOf = (z: ScriptZone) => {
      const [g0, ...ex] = z.gate.split("~"), tu = Number(g0.split(",")[30]), sd = z.side.toLowerCase() === "buy" ? 1 : -1;
      const h4 = ex[0] ? Number(ex[0]) : null, r3 = ex[1] ? Number(ex[1]) : null;
      return [z.exitT ?? "", h4 === 1 ? "up" : h4 === -1 ? "down" : "", r3 ?? "", z.reason.includes("MONDAY START") || ex[2] === "1" ? "yes" : ex[2] === "0" ? "no" : "",
        h4 == null || r3 == null ? "" : tu === sd && h4 === -sd && r3 >= 48 ? "yes" : "no", num(ex[4] ?? "") ?? "", mdLive(z) ? "yes" : "no",
        (ex[3] ?? "").includes(".") ? Number(ex[3]) : "", fedMark(Date.parse(z.touch) / 1000) ? "yes" : "no"];
    };
    const srcOf = (z: ScriptZone) => bounceSource(z);
    for (const z of sShown) zs.addRow([z.key.replace(/^BGXI\|/, "").replace(/\|/g, "-"), tfLabel(z.tf), z.side.toUpperCase(), z.candle, isoT(z.touch), z.result, num(z.entry) ?? z.entry, num(z.sl) ?? z.sl, z.tp, z.vres, z.run ?? "", z.strike ?? "", z.split ?? "", z.guard ?? "", z.guardT ?? "", srcOf(z), z.reason === "REOPEN SKIP" ? "reopen skip" : mdLive(z) ? "TAKEN: MOVING DAY" : "", ...rulesOf(z), ...labB(z)]);
    // 9 Dec: every zone the gate skipped, with its paper results (the same exits, 1 lot at E1, from the touch minute)
    const kw = wb.addWorksheet("Bounce skipped by the gate", { views: [{ state: "frozen", ySplit: 1 }] });
    kw.columns = [["Zone ID", 30], ["Chart", 7], ["Side", 6], ["Touch time UTC", 17], ["Why the gate skipped it", 44], ["E1", 10], ["Paper result", 14], ["Golden Run (USD)", 13], ["Golden Strike (USD)", 13], ["Golden Split (USD)", 13], ["Golden Guard (USD, M1-M6)", 13],
      ["Exit time UTC (Run, last part closed)", 17], ["Golden Guard exit UTC", 17], ["Result source", 40], ["Day's open", 10], ["Taken by Moving day (RANGING skips)", 10], ["Moving day: E1 beyond the day's open (H1 ATRs)", 11], ["Moving day distance source", 16], ["Big chart (M20 or above)", 8], ["Double (at entry)", 8], ["First target price", 10], ["First target reached UTC", 19], ["Grade (at the touch)", 10], ["Recommended lot (paper)", 8], ["100-day mark (SELL, mark only)", 9], ["Skipped by the New York pause (08:00-09:00 NY)", 10], ["Skipped by the late-hours pause (16:00-19:00 NY)", 10], ["15-minute trend (EMA 50 / 200)", 9], ["4-hour Supertrend", 9], ["Range position (0 to 1)", 8], ["Going half", 7], ["Move score (0 to 3)", 7], ["In the EMA 50 cell", 7], ["Lot used", 6], ["Result at the lot used (USD)", 12], ["Order-block candle time UTC", 19], ["Clear 15-minute trend", 8], ["Its direction", 7], ["Skipped by the clear 15-minute trend", 9], ["Cold brake would skip", 8]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
    const mdCols = (z: ScriptZone) => { const g = z.gate.split("~"), dop = num(g[5] ?? "") ?? ""; if (!z.reason.startsWith("SKIP RANGING")) return [dop, "", "", ""];
      const m = mdOf(z); return [dop, m.dist == null ? "" : m.take ? "yes" : "no", m.dist ?? "", m.dist == null ? "" : (g[4] ?? "").includes(".") ? "script" : "recalculated (H1 ATR from OANDA 1-minute)"]; };
    for (const z of skShown) kw.addRow([z.key.replace(/^BGXI\|/, "").replace(/\|/g, "-"), tfLabel(z.tf), z.side.toUpperCase(), isoT(z.touch), z.reason, num(z.entry) ?? z.entry, z.vres, z.run ?? "", z.strike ?? "", z.split ?? "", z.guard ?? "", z.exitT ?? "", z.guardT ?? "", srcOf(z), ...mdCols(z), ...labB(z)]);
    const bw = wb.addWorksheet("Break from the script", { views: [{ state: "frozen", ySplit: 1 }] });
    bw.columns = [["Zone ID", 30], ["Chart", 7], ["Breaker side", 8], ["First touch UTC", 17], ["Fill / touch UTC", 17], ["d ($)", 8], ["Stop entry", 10], ["SL (E4)", 10], ["TP", 10], ["Triggered", 8], ["Exit / why", 26], ["Result runner exit, 1 lot (USD)", 12], ["Exit UTC", 17], ["Size", 6], ["Speed15", 8], ["H1 ADX", 7], ["Session", 9],
      ["Virtual 100-pip stop on M5 close (USD)", 14], ["Virtual 100-pip stop on touch (USD)", 14], ["Move for ($)", 9], ["Move against ($)", 9], ["M5 close beyond the stop (pips)", 11], ["Virtual version 1: all out at TP / SL E4 / 4 h (USD)", 14], ["Golden Strike: all out at the TP (USD)", 13], ["Golden Split: half at the TP, half at TP2 (USD)", 13], ["Traded stop", 12], ["Virtual runner with the zone stop E4 (USD)", 13],
      ["Day's open used", 10], ["Rule 2 skip (wrong side of the day's open)", 11], ["Rule 2: paper result, runner exit (USD)", 13],
      ["Yesterday's high swept today", 10], ["Yesterday's low swept today", 10], ["Skipped by Golden Sweep", 10], ["Golden Sweep: paper result, runner exit (USD)", 13], ["Golden Sweep marks source", 16],
      ["Skipped by the Fed block (FOMC to 02:45 PKT; rule from 10 Dec, older rows: mark only)", 14], ["Script history after the update (9 Dec rows: the Fed block applied backwards)", 30], ["Gate's reason for the zone", 24], ["Skipped by switch A (gate reason DON'T FIGHT)", 10], ["Skipped by switch B (gate reason P4)", 10], ["Skipped by the New York pause (fill 08:00-09:00 NY)", 10], ["Skipped by the late-hours pause (fill 16:00-19:00 NY)", 10], ["Switch A / B / pauses: paper result, runner exit (USD)", 13], ["Big chart (M20 or above)", 8], ["Double (at entry)", 8], ["First target price", 10], ["First target reached UTC", 19], ["15-minute trend (EMA 50 / 200)", 9], ["4-hour Supertrend", 9], ["Range position (0 to 1)", 8], ["Going half", 7], ["Move score (0 to 3)", 7], ["In the EMA 50 cell", 7], ["Lot used", 6], ["Result at the lot used (USD)", 12], ["Order-block candle time UTC", 19]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
    const ynB = (b: boolean | null | undefined) => (b == null ? "" : b ? "yes" : "no");
    for (const x of brShown) bw.addRow([x.key.replace(/^GBRK\|/, "").replace(/\|/g, "-"), tfLabel(x.tf), x.side.toUpperCase(), x.touch, isoT(x.t), x.d ?? "", num(x.entry) ?? x.entry, num(x.stp) ?? x.stp, num(x.tp) ?? x.tp, x.trig ? "yes" : x.r2 === "2" ? "no (Rule 2)" : x.sw === "2" ? "no (Golden Sweep)" : "no", x.r2 === "2" ? `NOT PLACED: WRONG SIDE OF DAY'S OPEN (paper: ${x.why})` : x.sw === "2" ? `SKIP: GOLDEN SWEEP (high swept ${x.hs ? "yes" : "no"}, low swept ${x.ls ? "yes" : "no"}; paper: ${x.why})` : x.why, x.trig ? x.res ?? "" : "", x.exit, x.size, num(x.speed) ?? x.speed, num(x.adx) ?? x.adx, x.sess, x.v100c ?? "", x.v100t ?? "", x.mfe ?? "", x.mae ?? "", x.beyond, x.v1 ?? "", x.strike ?? "", x.split ?? "", x.m5stop ? `100p M5 close (${stop100(x.entry, x.side)})` : "E4", x.runE4 ?? "",
      num(x.dop) ?? x.dop ?? "", x.r2 === "2" || x.r2 === "1" ? "yes" : x.r2 === "0" ? "no" : "", (x.r2 === "2" || x.r2 === "1") && x.paperTrig ? x.res ?? "" : "",
      ynB(x.hs), ynB(x.ls), x.sw === "2" ? "yes" : x.sw === "1" ? "yes (mark only)" : x.sw === "0" ? "no" : "", x.sw === "2" ? x.res ?? "" : "", x.swSrc ?? "", x.fed ? "yes" : x.paperTrig ? "no" : "", x.nowWhy ?? "", ...labBr(x)]);
    // 9 Dec: Reclaim daily loss limit (Reclaim EA v1.61: -20,000 USD at 1 lot, closed Reclaim trades of the New York
    // trading day from 16:45 NY, Reclaim charts M1-H1): would the bot have skipped this trigger? A skipped trigger adds nothing.
    const RC_LIMIT = 20000, RC_TFS = new Set(["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30", "60"]);
    const nyDay = (ms: number) => new Date(ms + 7.25 * 3600000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const yn = (b: boolean | null) => (b == null ? "" : b ? "yes" : "no");
    const rcLimit = new Map<string, string>();
    {
      const done: { day: string; ex: number; pl: number }[] = [];
      for (const x of rr.rc.filter((r) => r.traded && RC_TFS.has(r.tf)).sort((a, b) => Date.parse(a.trig) - Date.parse(b.trig))) {
        const t = Date.parse(x.trig), day = nyDay(t);
        const sum = done.filter((d) => d.day === day && d.ex <= t / 1000).reduce((acc, d) => acc + d.pl, 0);
        const skip = sum <= -RC_LIMIT;
        rcLimit.set(x.key, skip ? "yes" : "no");
        if (!skip && x.exitU != null && x.own != null) done.push({ day, ex: x.exitU, pl: x.own });
      }
    }
    for (const [nm, which] of [["Rebound from the script", "rbs"], ["Reclaim from the script", "rcs"]] as const) {
      const ws = wb.addWorksheet(nm, { views: [{ state: "frozen", ySplit: 1 }] });
      ws.columns = [["Zone ID", 30], ["Chart", 7], ["Trade side", 7], ["First touch UTC", 17], ["Break UTC", 17], ["Trigger UTC", 17], ["d ($)", 8], ["Entry level", 10], ["Stop", 10], ["Traded", 7], ["Why not", 30], ["Gate", 7], [which === "rbs" ? "Result own exit (USD; not traded and gate SKIP: the paper result, own exit, 1 lot)" : "Result own exit (USD)", 13], ["Exit time UTC (own result)", 17],
        ...RR_V.map((v) => [`Virtual ${v} (USD)`, 13]), ["Move for ($)", 9], ["Move against ($)", 9], ["Stop traded", 12], ["M5 close beyond the stop (pips)", 11], ["Golden Strike: all out at TP1 (USD)", 13], ["Golden Split: half at TP1, half at TP2 (USD)", 13], ["Gate inputs (base, gap14, gap50, struct M30, struct H1, fast M15, fast H1, fast, M30 EMA, zone break, rule, trend used, pot, session, H1 ADX)", 60],
        ...(which === "rcs" ? [["Skipped by the daily limit (-20,000 at 1 lot, New York day; OFF from 11 Dec 21:45 UTC: paper mark only)", 14], ["Skipped by Golden Flow", 10], ["H1 efficiency (12)", 10], ["Day range / H1 ATR", 10], ["Skipped by Golden Pulse", 10], ["Golden Pulse readings source", 16], ["Golden Flow / Golden Pulse: paper result of the skipped trade (USD)", 13], ["Hours from the break to the trigger", 9], ["Skipped by old trigger (more than 72 h after the break; mark only)", 10]] : []),
        ["News window: paper result, the script's own exit (USD; M1-M6 Reclaim: 100-pip M5 close stop, else own runner)", 14],
        ["Skipped by the Fed block (FOMC to 02:45 PKT; rule from 10 Dec, older rows: mark only)", 14], ["Script history after the update (9 Dec rows: the Fed block applied backwards)", 30], ...(which === "rcs" ? [["Skipped by the old-trigger skip (more than 72 h)", 10], ["Skipped by the New York pause (trigger 08:00-09:00 NY)", 10]] : [["Skipped by the late-hours pause (trigger 16:00-19:00 NY)", 10]]), ["Old trigger / pause: paper result, own exit (USD)", 13], ["Big chart (M20 or above)", 8], ["Double (at entry)", 8], ["First target price", 10], ["First target reached UTC", 19], ["15-minute trend (EMA 50 / 200)", 9], ["4-hour Supertrend", 9], ["Range position (0 to 1)", 8], ["Going half", 7], ["Move score (0 to 3)", 7], ["In the EMA 50 cell", 7], ["Lot used", 6], ["Result at the lot used (USD)", 12], ["Order-block candle time UTC", 19]].map(([h, w]) => ({ header: String(h), width: Number(w) }));
      // 11 Dec: a trigger blocked by the news window, its paper result with the script's own exit (= v 100p M5 close when that
      // stop is traded, else v own runner: the same value as "Result own exit" on every traded row)
      const newsPaper = (x: RrRow) => (x.why.startsWith("NEWS") ? (x.m5 ? x.v[5] : x.v[0]) ?? "" : "");
      // 15 Dec: a Rebound the gate skipped (gate SKIP: pot closed, depth floor, ...) gets its paper result like the Bounce:
      // the script's own exit at 1 lot (= v own runner; the 100-pip M5 close stop when that stop is used), also in the lot columns
      const gatePaper = (x: RrRow) => (which === "rbs" && !x.traded && x.gate === "SKIP" ? (x.m5 ? x.v[5] : x.v[0]) ?? null : null);
      for (const x0 of rrOf(which)) { const x = x0.own == null && gatePaper(x0) != null ? { ...x0, own: gatePaper(x0) } : x0; ws.addRow([x.key.replace(/^GR[BC]\|/, "").replace(/\|/g, "-"), tfLabel(x.tf), x.side.toUpperCase(), x.touch, x.brk, isoT(x.trig), x.d ?? "", num(x.lvl) ?? x.lvl, num(x.stp) ?? x.stp, x.traded ? "yes" : "no", x.why, x.gate, x.own ?? "", x.exitT ?? "", ...x.v.map((v) => v ?? ""), x.mfe ?? "", x.mae ?? "", x.m5 ? "M5 close 100p" : "zone", x.beyond, x.strike ?? "", x.split ?? "", x.ginp, ...(which === "rcs" ? [x.traded ? rcLimit.get(x.key) ?? "" : "", yn(x.fl), x.eff ?? "", x.drr ?? "", yn(x.pu), x.fpSrc, !x.traded && x.why.startsWith("SKIP: GOLDEN") ? x.own ?? "" : "", oldH(x) ?? "", oldH(x) == null ? "" : (oldH(x) ?? 0) > 72 ? "yes" : "no"] : []), newsPaper(x), x.fed ? "yes" : "no", x.nowWhy, ...labRr(x, which === "rcs" ? 3 : 2)]); }
    }
    for (const p of PLAYS) {
      const ws = wb.addWorksheet(p, { views: [{ state: "frozen", ySplit: 1 }] });
      const gc = GOLDEN_COLS[p];
      ws.columns = [["Date", 11], ["Account", 26], ["Tag", 12], ["Chart", 7], ["Side", 6], ["Entry", 20], ["Result", 8], ["Pips", 8], ["P/L (USD)", 12], ...gc.map((c) => [c, c === "gate inputs" || c === "virtual reasons" ? 50 : 14])].map(([h, w]) => ({ header: String(h), width: Number(w) }));
      for (const t of lShown.filter((x) => x.play === p)) ws.addRow([t.date, t.bot, tagOf(t), t.tf, t.side.toUpperCase(), t.entry, isSwap(t) && !t.golden[5] ? t.golden[30] || "not filled" : t.result, t.pips ?? "", t.usd ?? "", ...gc.map((c, k) => (TIME_COLS.has(c) ? unixUtc(t.golden[k]) : num(t.golden[k]) ?? t.golden[k] ?? ""))]);
    }
    {
      // 15 Dec: the Selected exit (paper, 1 lot, before cost) by week next to the other exits, then every trade
      const se = wb.addWorksheet("Selected exit", { views: [{ state: "frozen", ySplit: 1 }] });
      const r2 = (x: number) => Math.round(x * 100) / 100;
      se.addRow(["Selected exit: Rebound and Break Run; Reclaim M10-M15 Strike, other charts Run; Bounce M10+ Run, M1-M6 Strike after a quiet day (yesterday's trading-day range < 0.9 x the 20-day average), otherwise Guard. Paper, 0.1 lot, before the $17 cost; trades taken with the rules; weeks = trading weeks (from Sunday 17:00 New York)."]).font = { bold: true };
      se.addRow(["Week of", "Trades", "Golden Run", "Golden Strike", "Strike trades", "Golden Split", "Split trades", "Golden Guard (M1-M6)", "Guard trades", "Selected exit", "Selected trades"]).font = { bold: true };
      for (const [w, o] of exitWeeks.weeks) se.addRow([w, o.n, r2(o.run), r2(o.strike), o.sn, r2(o.split), o.pn, r2(o.guard), o.gn, r2(o.sel), o.seln]);
      const t = exitWeeks.total;
      se.addRow(["Total", t.n, r2(t.run), r2(t.strike), t.sn, r2(t.split), t.pn, r2(t.guard), t.gn, r2(t.sel), t.seln]).font = { bold: true };
      se.addRow([]);
      se.addRow(["Play", "Chart", "Side", "Zone ID", "Entry / touch UTC", "Trading day", "Taken with the rules", "Quiet day", "Yesterday's range", "20-day average range", "Selected exit is", "Golden Run (USD)", "Golden Strike (USD)", "Golden Split (USD)", "Golden Guard (USD)", "Selected exit (USD)"]).font = { bold: true };
      const xs = (strat < 0 ? [0, 1, 2, 3] : [strat]).flatMap(scriptRows).filter((r) => r.rl && r.rl.pl != null).sort((a, b) => Date.parse(a.rl!.t0) - Date.parse(b.rl!.t0));
      for (const r of xs) {
        const x = r.rl!, d = nyDayOf(Date.parse(x.t0)), q = quiet[d], m1 = r.play === 0 && Number(r.tf) <= 6;
        se.addRow([PLAYS[r.play], tfLabel(r.tf), r.side.toUpperCase(), r.key.replace(/^(BGXI|GRB|GRC|GBRK)\|/, "").replace(/\|/g, "-"), isoT(x.t0), d, x.inR ? "yes" : "no", m1 ? (q?.q == null ? "not known" : q.q ? "yes" : "no") : "", m1 ? q?.y ?? "" : "", m1 ? q?.a != null ? r2(q.a) : "" : "", r.selHow ?? "", x.pl, x.sk ?? "", g.spAll(r) ?? "", x.gd ?? "", r.sel ?? ""]);
      }
      se.columns.forEach((c, i) => { c.width = i === 0 ? 12 : i === 3 ? 30 : i === 10 ? 18 : 14; });
    }
    {
      // 15 Dec: Golden Map against Run (display only), after the $17 cost, 1 lot and the lot used, then every taken trade
      const gm = wb.addWorksheet("Golden Map", { views: [{ state: "frozen", ySplit: 1 }] });
      const r2 = (x: number) => Math.round(x * 100) / 100;
      gm.addRow([`Golden Map (display only, the bots keep their exits): ${MAP_RULE} Trades taken with the rules, after the $17 cost (a lot); weeks = trading weeks (from Sunday 17:00 New York).`]).font = { bold: true };
      const head = (k: string) => { gm.addRow([k, "Trades", "Run, 0.1 lot", "Golden Map, 0.1 lot", "Difference, 0.1 lot", "Run, lot used", "Golden Map, lot used", "Difference, lot used"]).font = { bold: true }; };
      const line = (k: string, o: typeof goldenMap.total) => gm.addRow([k, o.n, r2(o.run1), r2(o.map1), r2(o.map1 - o.run1), r2(o.runL), r2(o.mapL), r2(o.mapL - o.runL)]);
      head("Week of"); for (const [w, o] of goldenMap.weeks) line(w, o); line("Total", goldenMap.total).font = { bold: true }; line("Total without the moving-day trades", goldenMap.noMd).font = { bold: true };
      gm.addRow([]); head("Play"); for (const [k, o] of goldenMap.plays) line(k, o);
      gm.addRow([]); head("Chart"); for (const [k, o] of goldenMap.charts) line(k, o);
      gm.addRow([]);
      gm.addRow(["Play", "Chart", "Side", "Zone ID", "Entry / touch UTC", "Trading day", "Quiet day", "H1 ADX (Reclaim)", "Lot used", "Golden Map uses", "Run (USD)", "Strike (USD)", "Guard (USD)", "Golden Map (USD)", "Switch tag", "H4 ADX at entry", "Exit used", "Exit point time UTC", "Exit point price", "Exit point note", ...(zlOn ? ["Stop distance (USD)", "Zone-size lot", "Lot it replaces (lot used)", "Golden Map at the zone-size lot, after cost"] : [])]).font = { bold: true };
      const xs = (strat < 0 ? [0, 1, 2, 3] : [strat]).flatMap(scriptRows).filter((r) => r.rl?.inR && r.rl.pl != null).sort((a, b) => Date.parse(a.rl!.t0) - Date.parse(b.rl!.t0));
      for (const r of xs) { const x = r.rl!, d = nyDayOf(Date.parse(x.t0)), q = quiet[d]?.q;
        gm.addRow([PLAYS[r.play], tfLabel(r.tf), r.side.toUpperCase(), r.key.replace(/^(BGXI|GRB|GRC|GBRK)\|/, "").replace(/\|/g, "-"), isoT(x.t0), d, q == null ? "not known" : q ? "yes" : "no", r.play === 3 ? r.hadx ?? "" : "", x.k?.lot ?? 1, r.mapHow ?? "", x.pl, x.sk ?? "", x.gd ?? "", r.map ?? "", r.swTag ?? "", h4Show(Date.parse(x.t0)) ?? "", ...mxCells(r), ...(zlOn ? (r.zl ? [r.zl.dist, r.zl.lot, r.zl.was, r.map == null ? "" : Math.round((r.map - COST) * r.zl.lot * 100) / 100] : ["", "", "", ""]) : [])]); }
      // the zones not taken with their paper results (16 Dec: also Reclaim GATE TRADE, Rebound DEPTH FLOOR, BLOCKED TIME)
      gm.addRow([]);
      gm.addRow(["Zones not taken: paper results (1 lot), the Golden Map choice and its exit point"]).font = { bold: true };
      gm.addRow(["Play", "Chart", "Side", "Zone ID", "Entry / touch UTC", "Trading day", "Quiet day", "H1 ADX (Reclaim)", "Why not taken", "Golden Map uses", "Run (USD)", "Strike (USD)", "Split (USD)", "Guard (USD)", "Golden Map (USD)", "Exit used", "Exit point time UTC", "Exit point price", "Exit point note"]).font = { bold: true };
      const ns = (strat < 0 ? [0, 1, 2, 3] : [strat]).flatMap(scriptRows).filter((r) => r.rl && !r.rl.inR && r.rl.pl != null).sort((a, b) => Date.parse(a.rl!.t0) - Date.parse(b.rl!.t0));
      for (const r of ns) { const x = r.rl!, d = nyDayOf(Date.parse(x.t0)), q = quiet[d]?.q;
        gm.addRow([PLAYS[r.play], tfLabel(r.tf), r.side.toUpperCase(), r.key.replace(/^(BGXI|GRB|GRC|GBRK)\|/, "").replace(/\|/g, "-"), isoT(x.t0), d, q == null ? "not known" : q ? "yes" : "no", r.play === 3 ? r.hadx ?? "" : "", r.exit, r.mapHow ?? "", x.pl, x.sk ?? "", g.spAll(r) ?? "", r.play === 0 ? x.gd ?? "" : "", r.map ?? "", ...mxCells(r)]); }
      gm.columns.forEach((c, i) => { c.width = i === 0 ? 30 : i === 3 ? 30 : i === 8 || i === 9 ? 34 : 14; });
    }
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `golden-grid-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
  }

  const cls = (v: number) => (v > 0 ? "positive" : v < 0 ? "negative" : "");
  // 23 Dec: the rows table shows the script rows at the base lot 0.1 (as the Every chart table); demo rows stay as traded
  const lm = (v: number | null | undefined) => (v == null ? null : demo ? v : v * ONE_LOT);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const SRC = demo ? "Demo account" : "Script";

  // mobile cards (17 Dec layout): whole dollars, PKT times, a drawdown card
  const TOP_DAYS: [DayMode, string][] = [["all", "All"], ["today", "Today"], ["yesterday", "Yesterday"], ["week", "This week"], ["lastweek", "Last week"], ["month", "This month"], ["lastmonth", "Last month"], ["year", "This year"], ["lastyear", "Last year"], ["custom", "Range"]];
  // 18 Dec: the switch board in families (Gate = the entry filter; a) Dot = the market condition; b) Event = the calendar and
  // the sessions; c) Lot = size only), every switch with its On / Off, its period line and its On / Off / Switch on makes lines
  type SwDef = { key: SwKey; lg: string; on: boolean; set: (v: boolean) => void; li: number | null; tip: string; off: string; offTip: string };
  // 28 Dec setup (2B d): the five Afternoon readings of every trading day (13:00 PKT) and the trades they change
  const afCard = () => {
    const tk = g.all.filter((r) => r.rl?.inR && !r.sch2), byDay = new Map<string, { w: number; a: number }>();
    for (const r of tk) { const t = Date.parse(r.rl!.t0); if (!Number.isFinite(t)) continue; const d0 = tradingDayOf(t); if (t < Date.parse(`${d0}T13:00:00Z`) - PKT) continue;
      const o = byDay.get(d0) ?? { w: 0, a: 0 }; const a = g.afDayOf(d0); if (a.dir !== 0 && a.dir === (r.side.toLowerCase() === "buy" ? 1 : -1)) o.w++; else o.a++; byDay.set(d0, o); }
    const today = tradingDayOf(Date.now()), days = [...new Set([...byDay.keys(), today])].sort().reverse();
    const cell = (v: number) => (v > 0 ? <b className="positive">buy</b> : v < 0 ? <b className="negative">sell</b> : "—");
    const agree = days.filter((d0) => g.afDayOf(d0).dir !== 0).length;
    return <details className="gm-nyl" open><summary>The five readings at 13:00 PKT, every trading day · all five agree on {agree} of {days.length} {days.length === 1 ? "day" : "days"} · from 13:00 PKT x1.5 with them, x0.75 otherwise</summary>
      <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Trading day</th><th>Price 13:00 PKT</th><th title="against the last 1-minute close before 05:00 PKT; nothing under 0.1 x the mean day range of the last 20 days">vs 05:00 PKT</th><th>vs H1 EMA 200</th><th>vs daily EMA 20</th><th>vs 1,440-minute middle</th><th title="taken Golden Grid trades entered 05:00-12:59 PKT">Trades 05:00-12:59</th><th>All five</th><th>After 13:00: x1.5 / x0.75</th></tr></thead>
        <tbody>{days.map((d0) => { const a = g.afDayOf(d0), o = byDay.get(d0), soon = Date.now() < Date.parse(a.at);
          const v = (i: number) => (a.vals[i] == null ? "" : ` ${(a.vals[i] as number).toFixed(2)}`);
          return <tr key={d0}><td>{dayName(d0)}</td>{soon ? <td colSpan={7}>read at 13:00 PKT</td> : <><td>{a.px ?? "—"}</td><td>{cell(a.r[0])}<small>{v(0)}</small></td><td>{cell(a.r[1])}<small>{v(1)}</small></td><td>{cell(a.r[2])}<small>{v(2)}</small></td><td>{cell(a.r[3])}<small>{v(3)}</small></td>
            <td>{cell(a.r[4])}<small> {a.buys} buys / {a.sells} sells</small></td><td>{a.dir > 0 ? <b className="positive">all buy</b> : a.dir < 0 ? <b className="negative">all sell</b> : "no"}</td></>}
            <td>{o ? `${o.w} / ${o.a}` : "—"}</td></tr>; })}</tbody></table></div>
    </details>;
  };
  // 23 Dec notes 3 / 5: the settings, each morning's 09:00 PKT reading with the day with and without, and the trades changed
  const mgCard = (k: "md" | "gm") => {
    const S = k === "md" ? g.moveDay : g.goodMorning, on = k === "md" ? md : gm, P = k === "md" ? mdP : gmP;
    const btn = <T extends number | boolean,>(v: T, cur: T, set: (x: T) => void, lab: string) => <button key={String(v)} type="button" className={cur === v ? "active" : ""} aria-pressed={cur === v} onClick={() => set(v)}>{cur === v ? "✓ " : ""}{lab}</button>;
    const hm = (iso: string) => (iso ? pktText(iso).slice(-5) : "");
    return <>
      <div className="time-filter-buttons gm-dtm" title="Worked out on paper while the switch is not on">{btn(true, P, k === "md" ? setMdP : setGmP, "Paper on")}{btn(false, P, k === "md" ? setMdP : setGmP, "Not worked out")}</div>
      <div className="time-filter-buttons gm-dtm" title="The first target and the step to the entry">{(k === "md" ? [20, 25, 28, 30] : [20, 25, 30]).map((m) => btn(m, k === "md" ? mdU : gmU, k === "md" ? setMdU : setGmU, `$${m}`))}{(k === "md" ? [7, 9, 11, 12] : [7, 9, 11]).map((m) => btn(m, k === "md" ? mdS : gmS, k === "md" ? setMdS : setGmS, `entry at $${m}`))}</div>
      {k === "md" && <div className="time-filter-buttons gm-dtm" title="The score line and the last entry time">{([0.1, 0.2, 0.3] as const).map((m) => btn(m, mdLn, setMdLn, `line ${m}`))}{([660, 780, 900] as const).map((m) => btn(m, mdE, setMdE, `before ${m / 60 + 5}:00 PKT`))}</div>}
      {!demo && P && <details className="gm-nyl"><summary>Every morning at 09:00 PKT and every day with and without · {S.list.length} {S.list.length === 1 ? "trade" : "trades"} {on ? "changed" : "it would change (paper)"}</summary>
        <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Trading day</th><th>09:00 PKT</th><th>Trades</th><th>Without</th><th>With</th><th>Change</th></tr></thead>
          <tbody>{[{ day: "Total", n: S.list.length, ...S.total, md: null, gm: null }, ...S.rows].map((x) => { const ch = x.with - x.old;
            const am = x.md ? <>{x.md.ok ? <b className="positive">move day</b> : "no"}{x.md.score != null ? ` · score ${x.md.score.toFixed(2)} (move ${x.md.move! >= 0 ? "+" : ""}${x.md.move!.toFixed(2)}, trend ${x.md.trend! > 0 ? "up" : "down"}, size ${x.md.size!.toFixed(2)})` : ` · ${x.md.why}`}</>
              : x.gm ? <>{x.gm.ok ? <b className="positive">good morning {hm(x.gm.t)}</b> : "no"}{x.gm.ok ? ` · M5 close ${x.gm.px} ${x.gm.trend! > 0 ? "above" : "below"} the box ${x.gm.lo}-${x.gm.hi}` : ` · ${x.gm.why}`}</> : "";
            return <tr key={x.day} className={x.day === "Total" ? "gm-total" : undefined}><td>{x.day === "Total" ? "Total" : dayName(x.day)}</td><td>{am}</td><td>{x.n || "—"}</td>
              <td className={x.old >= 0 ? "positive" : "negative"}>{usd0(x.old)}</td><td className={x.with >= 0 ? "positive" : "negative"}>{usd0(x.with)}</td><td className={ch > 0 ? "positive" : ch < 0 ? "negative" : undefined}>{Math.abs(ch) < 0.5 ? "—" : `${ch > 0 ? "+" : "-"}${usd0(Math.abs(ch))}`}</td></tr>; })}</tbody></table></div>
        {S.list.length > 0 && <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Entry (PKT)</th><th>Trade</th><th>Old exit</th><th>New exit</th><th>Change at the lot</th></tr></thead>
          <tbody>{S.list.map((x) => <tr key={x.key + x.entryT}><td>{pktText(x.entryT)}</td><td>{x.side.toUpperCase()} {PLAYS[x.play].replace("Golden ", "")} {tfLabel(x.tf)} · {x.lot} lot</td><td>{x.why0} · {pktText(x.t0)} · {usd0(x.v0 * x.lot)}</td><td>{x.why} · {pktText(x.t)} at {x.px} · {usd0(x.v * x.lot)}</td>
            <td className={x.dUsd >= 0 ? "positive" : "negative"}>{x.dUsd >= 0 ? "+" : "-"}{usd0(Math.abs(x.dUsd))}</td></tr>)}</tbody></table></div>}
      </details>}
    </>;
  };
  // 24 Dec (team, message 1): Quiet Tide and Second chance, the trades left out / added, every day and week with and without,
  // and the four paper lines beside the page's own total (Golden Map, lot used, after cost)
  const qsCard = (k: "qt" | "sch") => {
    const Q = g.qtSc, btn = <T extends boolean,>(v: T, cur: T, set: (x: T) => void, lab: string) => <button key={String(v)} type="button" className={cur === v ? "active" : ""} aria-pressed={cur === v} onClick={() => set(v)}>{cur === v ? "✓ " : ""}{lab}</button>;
    const chg = (a: number, b: number) => { const c = a - b; return <td className={c > 0 ? "positive" : c < 0 ? "negative" : undefined}>{Math.abs(c) < 0.5 ? "—" : `${c > 0 ? "+" : "-"}${usd0(Math.abs(c))}`}</td>; };
    const money = (v: number) => <b className={v >= 0 ? "positive" : "negative"}>{v >= 0 ? "+" : "-"}{usd0(Math.abs(v))}</b>;
    const dayTable = (T: { with: number; without: number }, days: { day: string; with: number; without: number }[], weeks: { week: string; with: number; without: number }[], lab: string) => <>
      <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Trading day</th><th>Without</th><th>With {lab}</th><th>Change</th></tr></thead>
        <tbody>{[{ day: "Total", ...T }, ...days.filter((x) => Math.abs(x.with - x.without) >= 0.5)].map((x) => <tr key={x.day} className={x.day === "Total" ? "gm-total" : undefined}><td>{x.day === "Total" ? "Total" : dayName(x.day)}</td>
          <td className={x.without >= 0 ? "positive" : "negative"}>{usd0(x.without)}</td><td className={x.with >= 0 ? "positive" : "negative"}>{usd0(x.with)}</td>{chg(x.with, x.without)}</tr>)}</tbody></table></div>
      <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Trading week</th><th>Without</th><th>With {lab}</th><th>Change</th></tr></thead>
        <tbody>{weeks.map((x) => <tr key={x.week}><td>{x.week}</td><td className={x.without >= 0 ? "positive" : "negative"}>{usd0(x.without)}</td><td className={x.with >= 0 ? "positive" : "negative"}>{usd0(x.with)}</td>{chg(x.with, x.without)}</tr>)}</tbody></table></div></>;
    if (k === "qt") {
      const q = Q.qt;
      return <>
        {!qt && <div className="time-filter-buttons gm-dtm" title="Worked out on paper while the switch is off">{btn(true, qtP, setQtP, "Paper on")}{btn(false, qtP, setQtP, "Not worked out")}</div>}
        {!demo && qtP && <small className="gm-swline"><i>{qt ? "" : "paper · "}</i>{q.out.length.toLocaleString("en-US")} {q.out.length === 1 ? "trade" : "trades"} not taken{q.add.length ? `, ${q.add.length} taken in their place (the Side stop not reached)` : ""} · total {usd0(q.total.without)} → <b className={q.total.with >= 0 ? "positive" : "negative"}>{usd0(q.total.with)}</b> ({money(q.total.with - q.total.without)})</small>}
        {!demo && qtP && <details className="gm-nyl"><summary>Every day and week with and without Quiet Tide · the trades it leaves out</summary>
          {dayTable(q.total, q.days, q.weeks, "Quiet Tide")}
          {q.out.length + q.add.length > 0 && <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Entry (PKT)</th><th>Trade</th><th>H1 ADX · tide</th><th>Why</th><th>Its result at the lot</th></tr></thead>
            <tbody>{[...q.out, ...q.add].sort((a, b) => Date.parse(b.t) - Date.parse(a.t)).map((x) => <tr key={x.key + x.t}><td>{pktText(x.t)}</td><td>{x.side.toUpperCase()} {PLAYS[x.play].replace("Golden ", "")} {tfLabel(x.tf)} · {x.lot} lot</td><td>{x.adx ?? "—"} · {x.tide ?? "—"}</td><td>{x.how}</td><td className={x.usd >= 0 ? "positive" : "negative"}>{usd0(x.usd)}</td></tr>)}</tbody></table></div>}
        </details>}
      </>;
    }
    const c = Q.sc;
    return <>
      {!sch && <div className="time-filter-buttons gm-dtm" title="Worked out on paper while the switch is off">{btn(true, schP, setSchP, "Paper on")}{btn(false, schP, setSchP, "Not worked out")}</div>}
      <div className="time-filter-buttons gm-dtm" title="The lot of the second entry">{btn(false, schH, setSchH, "Full lot")}{btn(true, schH, setSchH, "Half lot")}</div>
      <div className="time-filter-buttons gm-dtm" title="The Side stop for the second entries (they never count in its own sum)">{btn(false, schO, setSchO, "Side stop ignored")}{btn(true, schO, setSchO, "Side stop obeyed")}</div>
      {!demo && schP && <small className="gm-swline"><i>{sch ? `on · ${c.booked.toLocaleString("en-US")} booked on this page (open ones included) · ` : "paper · "}</i>{c.rows.length.toLocaleString("en-US")} closed second {c.rows.length === 1 ? "entry" : "entries"}, together {money(c.usd)} · total {usd0(c.total.without)} → <b className={c.total.with >= 0 ? "positive" : "negative"}>{usd0(c.total.with)}</b></small>}
      {!demo && (schP || qtP) && <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Paper line (Quiet Tide first, then the second entries)</th><th>Trades</th><th>Second entries</th><th>Total</th><th>Against the page</th></tr></thead>
        <tbody><tr className="gm-total"><td>The page now</td><td>{Q.base.n.toLocaleString("en-US")}</td><td>—</td><td>{usd0(Q.base.usd)}</td><td>—</td></tr>
          {Q.lines.map((L) => <tr key={L.id}><td>{L.name}</td><td>{L.n.toLocaleString("en-US")}</td><td>{L.id === "qt" ? "—" : <>{L.sc} · {money(L.scUsd)}</>}</td><td className={L.usd >= 0 ? "positive" : "negative"}>{usd0(L.usd)}</td>{chg(L.usd, Q.base.usd)}</tr>)}</tbody></table></div>}
      {!demo && schP && <details className="gm-nyl"><summary>Every day and week with and without the second entries · {c.rows.length} {c.rows.length === 1 ? "row" : "rows"} "Second chance"</summary>
        {dayTable(c.total, c.days, c.weeks, "Second chance")}
        {c.rows.length > 0 && <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Second chance in (PKT)</th><th>Trade</th><th>First trade</th><th>Entry · stop · target</th><th>Out</th><th>Result</th></tr></thead>
          <tbody>{c.rows.map((x) => <tr key={x.key + x.t}><td>{pktText(x.t)}</td><td>Second chance · {x.side.toUpperCase()} {PLAYS[x.play].replace("Golden ", "")} {tfLabel(x.tf)} · {x.lot} lot</td>
            <td title={x.key}>{pktText(x.t1st)} → {pktText(x.exit1)} · {usd0(x.v1)}</td><td>{x.entry} · {x.stop} · {x.target}{x.t1 ? ` (half out ${pktText(x.t1).slice(-5)})` : ""}</td>
            <td>{x.why} · {pktText(x.exitT)} at {x.exitPx}</td><td className={x.v >= 0 ? "positive" : "negative"}>{usd0(x.v)}</td></tr>)}</tbody></table></div>}
      </details>}
    </>;
  };
  const SW_FAMILIES: [string, string, SwDef[]][] = [
   ["Gate", "the entry filter", [
    { key: "v1", lg: "Golden Flow V1 (Reclaim)", on: v1, set: setV1, li: null, tip: "Golden Flow stops only the Reclaims AGAINST the daily trend (EMA 20 vs EMA 50 of the daily closes, last completed day)", off: "Off (as before)", offTip: "Golden Flow as before: stops a Reclaim on either side" },
    { key: "sw", lg: "New switches B / C / D / E", on: sw, set: setSw, li: null, tip: "Release B (TOP inside), Release C (M20 / M30 with H4 ADX under 20), Skip D (Break against the daily reading in a full range), Release E (Golden Pulse exception)", off: "Off", offTip: "the Golden Gate without the 4 new switches" },
    { key: "s1", lg: "1 · No Reclaim H1-H4", on: s1, set: setS1, li: 0, tip: "Switch 1: no Golden Reclaim on H1, H2, H3, H4 (skip reason Reclaim H1-H4)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "nyr", lg: "NY first hour release", on: nyr, set: setNyr, li: 16, tip: "18 Dec v2: in the dot Bull→Range a Reclaim on M1-M6 whose skip reason is New York first hour is taken (its lot, its Golden Map exit; rule NY first hour release), also with other tags such as Golden Flow V1 released; other skip reasons, dots, plays and charts stay skipped", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "wsw", lg: "W · No Reclaim against the daily trend 05:45-06:15 PKT", on: wsw, set: setWsw, li: 30, tip: "22 Dec, item 4: a Reclaim M1-M6 against the daily trend (EMA 20 vs EMA 50 of the daily closes), entered 00:45-01:15 UTC (05:45-06:15 PKT), is skipped (skip reason W against the daily trend)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "na11", lg: "NA 11 · No new trade at tide 4 while the side is $11 against", on: na11, set: setNa11, li: 31, tip: "22 Dec, item 4: at tide 4 no new trade while the open trades of the same side (entered in an earlier minute) stand on average, weighted by lot, $11 or more against at its entry price (skip reason NA 11)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "qt", lg: "Quiet Tide", on: qt, set: setQt, li: 51, tip: "24 Dec (team, message 1): a new trade is not taken when at its entry minute the H1 ADX of its row (the dot's) is under 20, its tide is 0 or 1 and at least one taken trade of the other side is open (entered in an earlier minute, Golden Map exit later than this entry minute; a trade this switch did not take is not open). Checked after every other gate and switch, just before the Side stop; skip reason Quiet Tide; nothing is closed", off: "Off", offTip: "off: as before (worked out on paper below while Paper is on)" },
   ]],
   ["a) Dot switches", "the market condition", [
    { key: "dtp", lg: "Double turn pause", on: dtp, set: setDtp, li: 13, tip: `18 Dec v2: H1 structure UP when an H1 close is above the highest high of the previous ${dtN} closed H1 candles, DOWN when below their lowest low, else as before (H1 candles from 1 Oct); a turn (UP to DOWN or DOWN to UP) within 6 hours of the turn before = no new entry on any play ${dtm === "clear" ? "until clear: to the close of the first H1 candle after the double-turn candle whose dot has no arrow (Bull, Bear or Range), at least 4 hours, at most 24 hours" : "for 4 hours from that H1 close"} (a new double turn inside starts it again); open trades run on (skip reason Double turn pause)`, off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "s3", lg: "3 · Pause after a stalled move", on: s3, set: setS3, li: 2, tip: "Switch 3: no Bounce or Reclaim with the day's move (day from 22:00 UTC) of 4.5 x H1 ATR(14) or more when the day's low (sell) / high (buy) was made 120+ minutes before entry (skip reason Pause: move stalled)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "s6a", lg: "6a · No Reclaim at tide 0", on: s6a, set: setS6a, li: 6, tip: "Switch 6a (tide): no Golden Reclaim when none of the four signs is on its side at the entry: daily trend (EMA 20 / 50), the day's run from the 18:05 New York open of 1 x H1 ATR or more, H1 close vs its EMA 50, M15 close vs its EMA 50 (skip reason Tide 0 Reclaim)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "s6c", lg: "6c · 6a only when the day ran 2 ATR against", on: s6c, set: setS6c, li: 8, tip: "Switch 6c (17 Dec): 6a skips a Reclaim at tide 0 only when the day's run from the 18:05 New York open is 2.0 H1 ATR or more against the trade (day run x side <= -2.0); off = 6a skips every Reclaim at tide 0", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "t4r", lg: "Tide 4 release", on: t4r, set: setT4r, li: 9, tip: "17 Dec: a row skipped with SKIP RANGING, New York first hour or SKIP (pot closed) at tide 4 is taken (its lot, its Golden Map exit) when no row of the same chart and order block was taken by the live rules before its entry or in the same minute and no on Fed switch is in its window (08:00 New York on the Fed day to 08:00 New York the next day); rule 'Tide 4 release'. 24 Dec: decided at the entry (a row still running is taken and open from its entry minute); a row taken later no longer holds it back", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "c1", lg: "C1 trend day (Reclaim M1-M6)", on: c1, set: setC1, li: null, tip: "Golden Map: a Reclaim M1-M6 'Strike (quiet day)' is Run when the last closed H1 close at the entry is the trading day's lowest (sell) / highest (buy) H1 close, 3+ H1 candles of the day closed, and it lies 1 x H1 ATR(14) or more beyond the day's open", off: "Off", offTip: "the Golden Map as before" },
    { key: "mt", lg: "Market turn", on: mt, set: setMt, li: 55, tip: "30 Dec: in place of Double turn pause and Bull to Bear Asia only. A trade of tide 0 to 3 is skipped when either of the two signs is there, a trade of tide 4 only when both are (skip reason Market turn)", off: "Off", offTip: "off: not skipped" },
    { key: "rw", lg: "Wait for the retracement", on: rw, set: setRw, li: 56, tip: "30 Dec: 05:00 to 12:59 PKT, no new sell just after a fresh low while the 30-minute chart has already turned up (a buy the mirror), checked after every other rule and before the Side stop (skip reason Wait for the retracement)", off: "Off", offTip: "off: not skipped" },
    { key: "bba", lg: "Bull→Bear Asia only", on: bba, set: setBba, li: 15, tip: "18 Dec v2: while the dot (the last H1 candle closed before the entry) is Bull→Bear, no new entry on any play from 05:00 to 21:00 UTC (10:00 to 02:00 PKT); entries before 05:00 UTC stay (skip reason Bull→Bear Asia only)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "q1", lg: "Q1 Quiet day holds Strike", on: q1, set: setQ1, li: 12, tip: "17 Dec: once a taken Reclaim M1-M6 got Strike because the day is quiet (H1 ADX 15-25), every later Reclaim M1-M6 of that trading day keeps Strike instead of Run (H1 ADX ...)", off: "Off", offTip: "off: as before (still shown below as paper)" },
   ]],
   ["b) Event switches", "the calendar and the sessions", [
    { key: "s5a", lg: "5a · Fed day New York", on: s5a, set: setS5a, li: 4, tip: "Switch 5a (Fed rule): on an FOMC decision day no new entry, any play or chart, from 08:00 New York to 17:00 New York (skip reason Fed day New York); a trade still open 10 minutes before the decision is closed then (closed before Fed)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "s5b", lg: "5b · Day after Fed", on: s5b, set: setS5b, li: 5, tip: "Switch 5b (Fed rule): on the day after an FOMC decision no new entry, any play or chart, from 17:00 New York on the Fed day to 08:00 New York (skip reason Day after Fed)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "s4", lg: "4 · No Rebound 06:00 PKT", on: s4, set: setS4, li: 3, tip: "Switch 4: no Golden Rebound with entry 01:00-01:59 UTC (skip reason Rebound 06:00 PKT)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "v1s", lg: "V1 Shanghai volume", on: v1s, set: setV1s, li: 10, tip: "17 Dec: direction = sign of the sum of sign(close - open) x tick volume of the 1-minute candles 01:00-01:14 UTC; a Bounce M1-M5 entered 01:15-02:14 UTC against it is skipped (Reclaim, Rebound, Break, M6+ not touched)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "nyl", lg: "New York lock", on: nyl, set: setNyl, li: 38, tip: `22 Dec (decided): 08:00-17:00 New York, no new trade on a side (any play, also one a release would let in) while, at the last closed minute before the entry, the trading day's closed Golden Map (lot used, after cost) is ${(nylD * GRID_BASE_LOT).toLocaleString("en-US")} or more (the day before rounding the lots to 0.01), the entry stands ${nylK} x H1 ATR 14 or more from the lowest low (sell) / highest high (buy) since 07:00 New York, and the open trades of that side add up below 0 (each at its lot, at that minute's close, after cost, with what it banked at the first target). The other side trades on; it opens again by itself; it never closes a trade (skip reason New York lock)`, off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "n1", lg: "Old N1 lock (10k)", on: n1, set: setN1, li: 11, tip: "17 Dec: no new entry 08:00-17:00 New York while the trading day's closed Golden Map profit (lot used, after cost, trades closed by the entry minute) is $10,000 or more (before rounding the lots to 0.01)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "gbl", lg: "Give-back lock", on: gbl, set: setGbl, li: 14, tip: "18 Dec: the trading day's closed Golden Map result (lot used, after cost, trades taken that day and closed by the entry minute); its high starts at 0; when the high minus the present result is $3,000 or more (before rounding the lots to 0.01), no new entry until the next trading day (skip reason Give-back lock); open trades run on", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "ss", lg: "Side stop", on: ss, set: setSs, li: 50, tip: `24 Dec (team, Part 3 B), Golden Grid only: per trading day and side, the sum of the closed Golden Map results (after cost, lot used, with Hour lots when on) of the taken trades of that side entered that day, each counted from its final exit minute. At -$${SIDE_STOP_USD.toLocaleString("en-US")} or below (base lot ${GRID_BASE_LOT}; it scales with the base lot) a new trade of that side is not taken, and no more on that side that day. Checked last, after every other rule; skip reason "Side stop". On the account cards and demo bots the line scales with the day's plan factor.`, off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "sch", lg: "Second chance", on: sch, set: setSch, li: 52, tip: "24 Dec (team, message 1): a taken trade of any play with H1 ADX under 20 at its entry, a Golden Map result before cost under 0, that left before its first target: from the minute after its exit, the first 1-minute candle whose low to high holds its old entry price, the same trading day and before 16:30 New York, not inside the two Fed windows, is a second entry at the old entry price (same side, chart and play; one per trade). Lot = the first trade's lot (or half of it). Stop = the worst price from the first entry minute to the minute before the second entry, 0.10 further, on touch. At the first trade's first target half is closed and the stop of the rest goes to the entry from the next minute; the rest leaves at 16:45 New York. Stop before target inside a minute; $17 a lot. Paper only: no trade is booked", off: "Off", offTip: "off: as before (worked out on paper below while Paper on is chosen)" },
   ]],
   ["Paper lines (23 Dec)", "paper only, no trade changes", [
    { key: "t2", lg: "T2 · Reclaim against the daily trend at tide 2", on: t2, set: setT2, li: 45, tip: `23 Dec (paper): ${PP_WHAT.t2}; the daily label = EMA 20 against EMA 50 of the trading-day closes up to the evening before (the day ends 17:00 New York). On = a what-if (those trades left out)`, off: "Paper", offTip: "paper: worked out every day, no trade changes" },
    { key: "rm", lg: "RM · Rising market", on: rm, set: setRm, li: 46, tip: `23 Dec (paper): ${PP_WHAT.rm}. On = a what-if`, off: "Paper", offTip: "paper: worked out every day, no trade changes" },
    { key: "tg", lg: "TG · Turn guard", on: tg, set: setTg, li: 47, tip: `23 Dec (paper): ${PP_WHAT.tg}. On = a what-if`, off: "Paper", offTip: "paper: worked out every day, no trade changes" },
    { key: "pp3", lg: "All three together", on: t2 && rm && tg, set: (v: boolean) => { setT2(v); setRm(v); setTg(v); }, li: 48, tip: "23 Dec (paper): a trade marked by T2, RM or TG, counted once. On = a what-if", off: "Paper", offTip: "paper: worked out every day, no trade changes" },
   ]],
   ["c) Lot switches", "size only", [
    { key: "s2", lg: "2 · Lot x1.3 aligned", on: s2, set: setS2, li: 1, tip: "Switch 2: lot x1.3 (0.01 steps, rounded down) when the trade is aligned: Bounce 9+ of 10 charts (M1-M6, M10, M15, M30, H1) with the last closed candle on the trade's side of EMA 50; Reclaim the M5 close on the trade's side of the M5 EMA 50", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "s6b", lg: "6b · Tide 4 lot x1.13", on: s6b, set: setS6b, li: 7, tip: "Switch 6b (tide): a trade with all four signs on its side gets lot x1.13 on the lot after switch 2 (rounded down to 0.01, cap 3.9)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "zl", lg: "Reclaim lot by zone size", on: zl, set: setZl, li: null, tip: `Every Reclaim at the zone-size lot: ${ZL_K} / stop distance (entry to stop, USD), never above ${ZL_MAX}, rounded down to 0.01 (accounts 4-7 on the demo)`, off: "Off (lot used)", offTip: "the Reclaims at the lot used (Move score / EMA 50 cell), as in DEMO V1" },
    { key: "b24", lg: "Bounce with the 24-hour move (on trial)", on: b24, set: setB24, li: 18, tip: "18 Dec v4, Golden Grid only: a Golden Bounce's 24-hour position = (entry - low) / (high - low) of the 1,440 1-minute candles before the entry minute (a sell: 1 minus that); 0.5 or more (with the 24-hour move) = lot x1.15, below 0.5 = lot x0.69, after every other lot rule, rounded down to 0.01; Golden Signals and Golden Harvest keep their own lots", off: "Off", offTip: "off: the Bounce lots as before (still shown below as paper)" },
    { key: "hl", lg: "Hour lots", on: hl, set: setHl, li: 49, tip: "24 Dec (team, Part 3 A): entry minute 01:00-10:59 New York = lot x1.25, any other minute = lot x0.75; Golden Break unchanged. On top of every other lot rule: the final Golden Grid lot x the factor, rounded to the nearest 0.01, at least 0.01. The day locks (New York lock, Give-back lock) still read the lot before it.", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "bo2", lg: "Two breakouts open", on: bo2, set: setBo2, li: 53, tip: "28 Dec setup (2A): the lot x1.25 when at its entry minute two or more Golden Breakouts on the same side are open (a taken breakout of the Golden Breakout page, entered in an earlier minute, its exit later than this entry minute); the other side changes nothing. One more factor: every lot factor multiplied first, then rounded to the nearest 0.01", off: "Off", offTip: "off: worked out and shown below as paper" },
    { key: "af", lg: "Afternoon lots", on: af, set: setAf, li: 54, tip: "28 Dec setup (2B): from 13:00 PKT to the end of the trading day the lot x1.5 when the day's five readings (taken once at 13:00 PKT, card below) all point to the trade's side, x0.75 when they do not; before 13:00 PKT nothing changes. One more factor: every lot factor multiplied first, then rounded to the nearest 0.01. The gates, the Side stop and the 7% side limit of the account lines read the lot without it", off: "Off", offTip: "off: worked out and shown below as paper" },
   ]],
   ["Data", "rows rebuilt by the website", [
    { key: "d2", lg: "D2 · 14 M1 Bounce zones 9-13 Nov (rebuilt)", on: d2, set: setD2, li: null, tip: "18 Dec reply (D2): the 14 M1 Bounce zones of 9-13 Nov the script lost to the same-candle bug (touched and mitigated in the same minute; fixed 16 Nov), rebuilt: levels of the Touch & Go row of the same zone, the result on the 1-minute candles with the script's rules (Strike / Split / Run / Guard), the gate decision of the nearest Bounce M1 row of the same side, the session pause and one setup at a time. Marked 'rebuilt (same-candle bug, 9-13 Nov)' in the row details", off: "Off (as the script sent)", offTip: "off: the page as the script sent it (these zones are not counted)" },
   ]],
   ["Quiet-day lines", "the Golden Map label (they replace Q1, which stays off); no change on a Fed decision day", [
    { key: "qa", lg: "Q1a · Reclaim Run to Strike after the trigger", on: qa, set: setQa, li: 19, tip: "22 Dec, item 1: trigger = the trading day's first taken Reclaim M1-M6 labelled Strike (quiet day ...). After it, a Reclaim M1-M6 labelled Run (H1 ADX ...) gets Strike; not at tide 0, not when strong (tide 4 with the dot's H1 ADX 25 or more)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "qa4", lg: "Q1a at tide 4", on: qa4, set: setQa4, li: 20, tip: "22 Dec, item 1: when off, Q1a does not act at tide 4 (the Q1a trades at tide 4, also counted in the Q1a line)", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "qb", lg: "Q1b · Break Run to Strike after the trigger", on: qb, set: setQb, li: 21, tip: "22 Dec, item 1: after the trigger a Golden Break labelled Run gets Strike; not at tide 0, not when strong", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "qc", lg: "Q1c · Reclaim M20 / M30 Run to Strike after the trigger", on: qc, set: setQc, li: 22, tip: "22 Dec, item 1: after the trigger a Reclaim M20 / M30 labelled Run ... gets Strike; not at tide 0, not when strong", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "qd", lg: "Q1d · Reclaim Strike to Run at tide 4, 04:00-12:59 UTC", on: qd, set: setQd, li: 23, tip: "22 Dec, item 1: a Reclaim M1-M6 labelled Strike (quiet day ... at tide 4, entered 04:00-12:59 UTC (09:00-17:59 PKT), gets Run", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "qe", lg: "Q1e · Weak H1 ADX, day against: Run to Strike before the trigger", on: qe, set: setQe, li: 24, tip: "22 Dec, item 1: before the trigger (all day when there is none) a Reclaim M1-M6 labelled Run (H1 ADX ...) with H1 ADX under 15 and the day's run x side -1 H1 ATR or less gets Strike", off: "Off", offTip: "off: as before (still shown below as paper)" },
   ]],
   ["Exit", "Golden Map, with its exit switch", [
    { key: "sc", lg: "Second close (M5-close stop)", on: sc, set: setSc, li: 25, tip: `22 Dec, item 2 (scope: 22 Dec evening, item 1): a taken trade with the M5-close stop, ${scT === "t4" ? "M1-M6 at tide 4 (the old scope)" : `Bounces on M1-M6 at ${scT === "ball" ? "every tide" : "tide 3 or 4"}, Reclaims on M1-M6 at every tide, Breaks on every chart; Rebounds M1-M6 at tide 4 as before`}: the first M5 close $10 or more against keeps the trade (unless it is $15 or more against and the $15 line is on: closed as today); the ${scN === 2 ? "next" : "third"} M5 close $10 or more against closes it; a close back inside starts the count again; the emergency stop $20 from the entry ($15 on Guard rows), counted in the risk and the lot cut`, off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "sc15", lg: "Second close · the $15 line (first stop close)", on: sc15, set: setSc15, li: null, tip: "22 Dec, item 2: the first M5 close that would stop the trade, $15 or more against: closed as today", off: "Off", offTip: "off: the first stop close never closes the trade" },
    { key: "scF", lg: "Second close · further against", on: scF, set: setScF, li: 26, tip: "22 Dec, item 2 (on paper): the trade is closed on a later M5 close $10 or more against that is further against than the first one", off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "bt", lg: "Bounce target at tide 4", on: bt, set: setBt, li: 27, tip: `22 Dec, item 3: a taken Bounce M1-M6 at ${btT === "all" ? "every tide" : "tide 4"}, entered outside 05:00-08:59 PKT: first target $${btU}; ${btL ? "once $7 in front, the stop moves to the entry from the next minute; " : ""}the runner stop at +$1 and the EMA exit start from $${btU}; a Strike row closes whole at $${btU}; a Guard row keeps -$2 from +$4${btL ? " until the $7 lock" : ""}`, off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "rt", lg: "Reclaim target at tide 4", on: rt, set: setRt, li: 35, tip: `22 Dec evening, item 2: a taken Reclaim M1-M6 at tide 4, entered outside 05:00-08:59 PKT: first target $${rtU} in place of $7; once $${rtL} in front (before the target), the stop moves to the entry from the next minute; the half on Run, the runner stop and the EMA exit start from $${rtU}; a Strike row closes whole at $${rtU}; before $${rtL} the stop is as now (M5 close, second close, emergency)`, off: "Off", offTip: "off: as before (still shown below as paper)" },
    { key: "btL", lg: "Bounce target · the $7 lock", on: btL, set: setBtL, li: null, tip: "22 Dec, item 3: once the trade is $7 in front, the stop moves to the entry from the next minute", off: "Off", offTip: "off: no lock" },
    { key: "rtc", lg: "Rebound two-close stop", on: rtc, set: setRtc, li: 42, tip: `22 Dec note 1: a Rebound with the 3-zone target, and every Rebound on M10 and up, no longer leaves when its zone stop is touched: it leaves at the close of the ${rtcN === 1 ? "first M5 candle" : `${rtcN === 2 ? "second" : "third"} M5 candle in a row`} that closes beyond the zone stop (one close back inside starts the count again; M5 candles that close after the entry minute), or at the emergency, ${rtcE} x the distance from the entry to the zone stop, on touch (before a target in the same minute). Targets, the runner, the 4-hour limit and the 16:45 New York close stay; the risk shown for these trades is the emergency distance`, off: "Off", offTip: "off: the zone stop on touch, as before (still shown below as paper)" },
    { key: "md", lg: "Move-day targets", on: md, set: setMd, li: 43, tip: `23 Dec note 3 (paper first): at 09:00 PKT, score = (the last 1-minute close before 09:00 PKT - the last before 05:00 PKT) x daily trend (EMA 20 vs EMA 50 of the trading-day closes to yesterday) / the mean high - low of the 20 trading days before (days under 300 candles left out); above ${mdLn} = move day. Then taken Bounces and Reclaims M1-M6 with the daily trend, tide 2-4, entered 09:00 PKT to ${String(mdE / 60 + 5).padStart(2, "0")}:00 PKT: first target $${mdU} (Strike whole, Run half, Guard 30 %), stop to the entry once $${mdS} in front (from the next minute), in place of the tide-4 Bounce / Reclaim target`, off: mdP ? "Paper" : "Off", offTip: mdP ? "paper: worked out and shown, the booked exit stays" : "off: not worked out" },
    { key: "gm", lg: "Good-morning Bounces", on: gm, set: setGm, li: 44, tip: `23 Dec note 5 (paper first): box = high / low of 06:00-06:59 PKT (30 candles at least); good morning from the first M5 candle closing 07:05-09:00 PKT above the box (daily trend up) / below it (down). Then taken Bounces M1-M6 at tide 4 with the daily trend, entered from 09:00 PKT: first target $${gmU} in place of $12, stop to the entry at $${gmS} in place of $7; a trade under Move-day targets too is shown there`, off: gmP ? "Paper" : "Off", offTip: gmP ? "paper: worked out and shown, the booked exit stays" : "off: not worked out" },
    { key: "a1s", lg: "Rebound 3-zone target", on: a1s, set: setA1s, li: 17, tip: "18 Dec v2 (A1s): a Golden Rebound with H4 ADX 14 of 20 or more at the entry; of the Rebounds on the same side entered in the same 5 minutes only the highest chart: target = entry + 3 x the stop distance, the stop stays, else closed at the 4-hour mark (1-minute candles from the minute after the entry; exit label Rebound 3-zone target)", off: "Off (Golden Map)", offTip: "off: the Golden Map exit (still shown below as paper)" },
   ]],
  ];
  // one switch of the board (a merged line: one button for its parts; 23 Dec note 7)
  const defBy = new Map(SW_FAMILIES.flatMap(([, , l]) => l).map((d) => [d.key as string, d]));
  const defOf = (l: Line): SwDef => { const d = defBy.get(l.k)!; if (!l.merge) return l.k === "n1" ? { ...d, lg: "Old N1 lock (10k)" } : d;
    return { ...d, lg: l.merge ? l.label : d.lg, on: lineOn(swF, l), set: (v: boolean) => { for (const [k, x] of Object.entries(lineSet(l, v))) defBy.get(k)?.set(x); },
      tip: `23 Dec note 7: one switch for ${[...l.merge.main, ...l.merge.cond].map((k) => defBy.get(k)?.lg ?? k).join(" + ")} (no trade changes); on = every part on, off = ${l.merge.main.map((k) => defBy.get(k)?.lg ?? k).join(" + ")} off. ${d.tip}` }; };
  const swInner = (l: Line, multi: boolean) => { const d = defOf(l), head = <>{d.lg}{SWITCH_LIVE[d.key] ? <small className="entry-sub" title="the trial counts from this time; rows of that trading day that fired before it are paper for this switch"> on trial since {whenUtc(Date.parse(SWITCH_LIVE[d.key]))} UTC · {whenUtc(Date.parse(SWITCH_LIVE[d.key]) + PKT).slice(-5)} PKT</small> : null}</>;
    return <>{multi ? <b className="gm-multi-h">{head}</b> : <legend>{head}</legend>}<div className="time-filter-buttons">
            <button type="button" className={d.on ? "active" : ""} aria-pressed={d.on} onClick={() => d.set(true)} title={d.tip}>{d.on ? "✓ " : ""}On</button>
            <button type="button" className={!d.on ? "active" : ""} aria-pressed={!d.on} onClick={() => d.set(false)} title={d.offTip}>{!d.on ? "✓ " : ""}{d.off}</button>
          </div>
          {d.key === "dtp" && <div className="time-filter-buttons gm-dtm" title="How long the pause lasts">{([["clear", "Until clear"], ["4h", "4 hours"]] as const).map(([m, lab]) => <button key={m} type="button" className={dtm === m ? "active" : ""} aria-pressed={dtm === m} onClick={() => setDtm(m)}>{dtm === m ? "✓ " : ""}{lab}</button>)}</div>}
          {d.key === "sc" && <div className="time-filter-buttons gm-dtm" title="Second close: apply to, and the closes">{SC_SCOPES.map(([m, lab]) => <button key={m} type="button" className={scT === m ? "active" : ""} aria-pressed={scT === m} onClick={() => setScT(m)}>{scT === m ? "✓ " : ""}{lab}</button>)}{([2, 3] as const).map((m) => <button key={m} type="button" className={scN === m ? "active" : ""} aria-pressed={scN === m} onClick={() => setScN(m)}>{scN === m ? "✓ " : ""}{m} closes</button>)}</div>}
          {d.key === "bt" && <div className="time-filter-buttons gm-dtm" title="Bounce target: the first target and the tides">{([12, 10] as const).map((m) => <button key={m} type="button" className={btU === m ? "active" : ""} aria-pressed={btU === m} onClick={() => setBtU(m)}>{btU === m ? "✓ " : ""}${m}</button>)}{([["4", "Tide 4"], ["all", "All tides"]] as const).map(([m, lab]) => <button key={m} type="button" className={btT === m ? "active" : ""} aria-pressed={btT === m} onClick={() => setBtT(m)}>{btT === m ? "✓ " : ""}{lab}</button>)}</div>}
          {d.key === "sc" && !demo && SC_SCOPES.map(([m], i) => (m === scT ? null : <Fragment key={m}>{swLine(32 + i)}</Fragment>))}
          {d.key === "bt" && !demo && [28, 29].map((k) => <Fragment key={k}>{swLine(k)}</Fragment>)}
          {d.key === "rt" && <div className="time-filter-buttons gm-dtm" title="Reclaim target: the target and the step to the entry">{([20, 16] as const).map((m) => <button key={m} type="button" className={rtU === m ? "active" : ""} aria-pressed={rtU === m} onClick={() => setRtU(m)}>{rtU === m ? "✓ " : ""}${m}</button>)}{([9, 7] as const).map((m) => <button key={m} type="button" className={rtL === m ? "active" : ""} aria-pressed={rtL === m} onClick={() => setRtL(m)}>{rtL === m ? "✓ " : ""}entry at ${m}</button>)}</div>}
          {d.key === "rt" && !demo && [36, 37].map((k) => <Fragment key={k}>{swLine(k)}</Fragment>)}
          {d.key === "rtc" && <div className="time-filter-buttons gm-dtm" title="Rebound two-close stop: the M5 closes in a row and the emergency">{([1, 2, 3] as const).map((m) => <button key={m} type="button" className={rtcN === m ? "active" : ""} aria-pressed={rtcN === m} onClick={() => setRtcN(m)}>{rtcN === m ? "✓ " : ""}{m} {m === 1 ? "close" : "closes"}</button>)}{([1.5, 2] as const).map((m) => <button key={m} type="button" className={rtcE === m ? "active" : ""} aria-pressed={rtcE === m} onClick={() => setRtcE(m)}>{rtcE === m ? "✓ " : ""}emergency {m === 2 ? "2.0" : m} x</button>)}</div>}
          {d.key === "rtc" && !demo && g.rbTwo.nr > 0 && <small className="gm-swline" title="the 1-minute replay of these trades' old exit did not give their Golden Map result (within $1, or the same exit minute, one either way), so the switch leaves them as they are">{g.rbTwo.nr} {g.rbTwo.nr === 1 ? "trade" : "trades"} not replayed (kept as they are)</small>}
          {d.key === "rtc" && !demo && <details className="gm-nyl"><summary>Every day with the old exit beside it · {g.rbTwo.list.length} {g.rbTwo.list.length === 1 ? "trade" : "trades"} {rtc ? "changed" : "it would change"}</summary>
            <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Trading day</th><th>Trades changed</th><th>With the old exit</th><th>With the two-close stop</th><th>Change</th></tr></thead>
              <tbody>{[{ day: "Total", n: g.rbTwo.list.length, ...g.rbTwo.total }, ...g.rbTwo.rows].map((x) => { const ch = x.with - x.old; return <tr key={x.day} className={x.day === "Total" ? "gm-total" : undefined}><td>{x.day === "Total" ? "Total" : dayName(x.day)}</td><td>{x.n || "—"}</td><td className={x.old >= 0 ? "positive" : "negative"}>{usd0(x.old)}</td><td className={x.with >= 0 ? "positive" : "negative"}>{usd0(x.with)}</td><td className={ch > 0 ? "positive" : ch < 0 ? "negative" : undefined}>{Math.abs(ch) < 0.5 ? "—" : `${ch > 0 ? "+" : "-"}${usd0(Math.abs(ch))}`}</td></tr>; })}</tbody></table></div>
            {g.rbTwo.list.length > 0 && <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Entry (PKT)</th><th>Trade</th><th>Old exit</th><th>New exit</th><th>Change at the lot</th></tr></thead>
              <tbody>{g.rbTwo.list.map((x) => <tr key={x.key + x.entryT}><td>{pktText(x.entryT)}</td><td>{x.side.toUpperCase()} Rebound {tfLabel(x.tf)}{x.k3 ? " · 3-zone" : ""} · {x.lot} lot</td><td>{x.why0} · {pktText(x.t0)} at {x.px0 ?? "—"} · {usd0(x.v0! * x.lot)}</td><td>{x.why} · {pktText(x.t)} at {x.px ?? "—"} · {usd0(x.v! * x.lot)}</td><td className={x.dUsd >= 0 ? "positive" : "negative"}>{x.dUsd >= 0 ? "+" : "-"}{usd0(Math.abs(x.dUsd))}</td></tr>)}</tbody></table></div>}
          </details>}
          {(d.key === "md" || d.key === "gm") && mgCard(d.key)}
          {d.key === "af" && !demo && afCard()}
          {(d.key === "qt" || d.key === "sch") && qsCard(d.key)}
          {d.key === "nyl" && <div className="time-filter-buttons gm-dtm" title="New York lock: the day line and the distance in H1 ATR">{([60000, 50000, 80000] as const).map((m) => <button key={m} type="button" className={nylD === m ? "active" : ""} aria-pressed={nylD === m} onClick={() => setNylD(m)}>{nylD === m ? "✓ " : ""}day {(m * GRID_BASE_LOT) / 1000}k</button>)}{([1.5, 1.25, 1] as const).map((m) => <button key={m} type="button" className={nylK === m ? "active" : ""} aria-pressed={nylK === m} onClick={() => setNylK(m)}>{nylK === m ? "✓ " : ""}{m === 1 ? "1.0" : m} ATR</button>)}</div>}
          {d.key === "nyl" && !demo && NYL_KS.map((k, i) => (k === nylK ? null : <Fragment key={k}>{swLine(39 + i)}</Fragment>))}
          {d.key === "nyl" && !demo && <details className="gm-nyl"><summary>Every day with and without the lock · {g.nyLock.log.length} {g.nyLock.log.length === 1 ? "trade" : "trades"} {nyl ? "stopped" : "it would stop"}</summary>
            <div className="table-wrap"><table className="gm-nyl-table"><thead><tr><th>Trading day</th><th>Without the lock</th><th>With the lock ({nylK} ATR)</th><th>Change</th>{NYL_KS.filter((k) => k !== nylK).map((k) => <th key={k}>{k === 1 ? "1.0" : k} ATR (paper)</th>)}</tr></thead>
              <tbody>{[{ day: "Total", ...g.nyLock.total }, ...g.nyLock.rows].map((x) => { const ch = x.with - x.without; return <tr key={x.day} className={x.day === "Total" ? "gm-total" : undefined}><td>{x.day === "Total" ? "Total" : dayName(x.day)}</td><td className={x.without >= 0 ? "positive" : "negative"}>{usd0(x.without)}</td><td className={x.with >= 0 ? "positive" : "negative"}>{usd0(x.with)}</td><td className={ch > 0 ? "positive" : ch < 0 ? "negative" : undefined}>{Math.abs(ch) < 0.5 ? "—" : `${ch > 0 ? "+" : "-"}${usd0(Math.abs(ch))}`}</td>{x.paper.filter((p) => p.k !== nylK).map((p) => <td key={p.k} className={p.v >= 0 ? "positive" : "negative"}>{usd0(p.v)}</td>)}</tr>; })}</tbody></table></div>
            {g.nyLock.log.length > 0 && <ul className="gm-nyl-log">{g.nyLock.log.map((x) => <li key={x.key + x.t}>{pktText(x.t)} · {x.side.toUpperCase()} {PLAYS[x.play].replace("Golden ", "")} {tfLabel(x.tf)} · day closed {usd0(x.day)} · {x.dist.toFixed(2)} from the {x.side.toLowerCase() === "sell" ? "low" : "high"} = {x.distAtr ?? "—"} x ATR ({x.atr.toFixed(2)}) · side open {usd0(x.open)} on {x.n} {x.n === 1 ? "trade" : "trades"}{x.result != null ? <> · the trade made <b className={x.result >= 0 ? "positive" : "negative"}>{usd0(x.result)}</b>{x.on ? " (not taken)" : " (paper)"}</> : null}</li>)}</ul>}
          </details>}
          {(d.key === "sc" || d.key === "bt" || d.key === "rt") && !demo && fourTable.nr[d.key] > 0 && <small className="gm-swline" title="the 1-minute replay of these trades did not give today's Golden Map result (within $1, or the same exit minute, one either way), so the rule leaves them as they are; each row says why">{fourTable.nr[d.key].toLocaleString("en-US")} {fourTable.nr[d.key] === 1 ? "trade" : "trades"} not replayed (kept as they are)</small>}
          {d.key === "dtp" && <label className="gm-dtn">H1 candles for the structure <input type="number" min={2} max={48} value={dtN} onChange={(e) => { const v = Math.round(Number(e.target.value)); if (v >= 2 && v <= 48) setDtN(v); }} /></label>}
          {!demo && l.lis.map((x) => <Fragment key={x}>{swLine(x)}</Fragment>)}{!demo && <MergePaper F={F} l={l} p="grid" cls="gm-swline" />}{d.key !== "sch" && whatIf(l, d.on, d.off === "Paper" ? "Paper" : "Off")}
          {PP_OF[d.key] && !demo && <PaperLineTables P={g.paperLines} k={PP_OF[d.key]!} on={d.on} />}
          {d.key === "dtp" && !demo && fourTable.dtPaper.filter((x) => !x.live).map((x) => <small key={`${x.N}${x.mode}`} className="gm-swline"><i>paper · </i>{x.N} candles, {x.mode === "clear" ? "until clear" : "4 hours"}: {x.n.toLocaleString("en-US")} {x.n === 1 ? "trade" : "trades"} held back, would have made <b className={x.usd >= 0 ? "positive" : "negative"}>{x.usd >= 0 ? "+" : "-"}{usd0(Math.abs(x.usd))}</b> (worst drawdown {x.dd < 0 ? usd0(x.dd) : "none"}, worst day {x.worstDay ? `${usd0(x.worstDay.usd)} ${dayName(x.worstDay.day)}` : "none"}, {x.losingDays} losing {x.losingDays === 1 ? "day" : "days"})</small>)}
          {d.key === "a1s" && !demo && <small className="gm-swline" title="A1b, data only (not traded): every Rebound chart with H4 ADX 20 or more, target 3.5 x the stop distance, stop to entry + $0.20 once price moved 2 x the distance, closed after 2 hours; against the Golden Map shown now, lot used, after cost"><i>paper · </i>A1b: {fourTable.a1bPaper.n.toLocaleString("en-US")} Rebounds, would make <b className={fourTable.a1bPaper.usd >= 0 ? "positive" : "negative"}>{fourTable.a1bPaper.usd >= 0 ? "+" : "-"}{usd0(Math.abs(fourTable.a1bPaper.usd))}</b> (worst drawdown {fourTable.a1bPaper.dd < 0 ? usd0(fourTable.a1bPaper.dd) : "none"}, worst day {fourTable.a1bPaper.worstDay ? `${usd0(fourTable.a1bPaper.worstDay.usd)} ${dayName(fourTable.a1bPaper.worstDay.day)}` : "none"}, {fourTable.a1bPaper.losingDays} losing {fourTable.a1bPaper.losingDays === 1 ? "day" : "days"})</small>}
</>; };
  const whatIf = (l: Line, on: boolean, offLab = "Off") => {
    if (demo) return null;
    const r = lineRes(F, swF, l), mk = r ? r.on.total - r.off.total : 0;
    const line = (lab: string, f: Fig | undefined, now: boolean) => <span className={now ? "gm-now" : ""}>{lab}: {f ? <FigLine f={f} p="grid" /> : swOpen ? "working out…" : "—"}</span>;
    return <small className="gm-whatif" title="Golden Map, lot used, after cost, with this switch on / off; every other switch and filter as chosen now; drawdown = closed trades only, in the order they closed">
      {line("On", r?.on, on)}{line(offLab, r?.off, !on)}
      {r && <span>Switch on makes <b className={cls(mk)}>{Math.abs(mk) < 0.5 ? "$0" : `${mk >= 0 ? "+" : "−"}${usd0(Math.abs(mk))}`}</b>{!r.on.n && !r.off.n ? " · no trade" : ""}</span>}</small>;
  };
  // 23 Dec note 6: the switches changed from the Golden Grid's own settings (a what-if), with a Reset
  const boardWas = useRef<object>(GRID_SW);
  useEffect(() => { const was = boardWas.current; boardWas.current = board; if (was !== board) for (const d of SW_FAMILIES.flatMap(([, , l]) => l)) if (isOn(board, d.key) !== isOn(was, d.key)) d.set(isOn(board, d.key)); }, [board]);   // eslint-disable-line react-hooks/exhaustive-deps
  const swList = SW_FAMILIES.flatMap(([, , l]) => l), wiN = LINES.filter((l) => lineOn(swF, l) !== lineOn(board, l)).length;
  const wiBadge = wiN > 0 ? <span className="swc-whatif" onClick={(e) => e.stopPropagation()}>What-if: {wiN} {wiN === 1 ? "switch" : "switches"} changed <button type="button" onClick={(e) => { e.preventDefault(); for (const d of swList) d.set(isOn(board, d.key)); }}>Reset</button></span> : null;
  // 22 Dec: which new switch changed this row (or would, on paper), 1 lot before cost
  const sgn2 = (v: number) => `${v >= 0 ? "+" : "-"}$${Math.abs(v).toFixed(2)}`;
  const chg22 = (r: (typeof all)[number]) => [
    r.qd ? `${r.qd.on ? "" : "paper · "}${r.qd.line}: ${r.qd.on ? "" : "would turn "}${r.qd.was} → ${r.qd.line === "Q1d" ? "Run" : "Strike"} (${sgn2(r.qd.d)})` : "",
    r.sc ? (r.sc.nr ? `Second close: ${r.sc.why}` : r.sc.d || r.sc.dF ? `${r.sc.on ? "" : "paper · "}Second close${r.sc.d ? ` ${sgn2(r.sc.d)} (${r.sc.why})` : ""}${r.sc.dF ? ` · further against ${sgn2(r.sc.dF)}` : ""}`
      : r.sc.dS && (["i1", "ball", "t4"] as const).some((k) => r.sc!.dS![k]) ? `paper · Second close ${SC_SCOPES.filter(([k]) => r.sc!.dS![k]).map(([k, n]) => `${n} ${sgn2(r.sc!.dS![k])}`).join(" · ")}` : "") : "",
    r.bt ? (r.bt.nr ? `Bounce target: ${r.bt.why}` : r.bt.d || r.bt.d12 || r.bt.d10 ? `${r.bt.on ? "" : "paper · "}Bounce target${r.bt.d ? ` ${sgn2(r.bt.d)} (${r.bt.why})` : ""}${r.bt.d12 ? ` · $12 all tides ${sgn2(r.bt.d12)}` : ""}${r.bt.d10 ? ` · $10 all tides ${sgn2(r.bt.d10)}` : ""}` : "") : "",
    r.rt ? (r.rt.nr ? `Reclaim target: ${r.rt.why}` : r.rt.d || r.rt.d169 || r.rt.d207 ? `${r.rt.on ? "" : "paper · "}Reclaim target${r.rt.d ? ` ${sgn2(r.rt.d)} (${r.rt.why})` : ""}${r.rt.d169 ? ` · $16 / $9 ${sgn2(r.rt.d169)}` : ""}${r.rt.d207 ? ` · $20 / $7 ${sgn2(r.rt.d207)}` : ""}` : "") : "",
    r.w ? `${r.w === "hit" ? "skipped" : "paper · would skip"}: W against the daily trend` : "",
    r.na ? `${r.na.on ? "skipped" : "paper · would skip"}: NA 11 (side $${r.na.avg.toFixed(2)} against)` : "",
  ].filter(Boolean).join(" · ");
  // 24 Dec (compounding option): with an account line, each dollar figure also in % of the account
  const usd0 = (v: number) => `${v < 0 ? "-" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}${plan && Number.isFinite(v) ? ` (${pctOf(v, plan.acct)})` : ""}`;
  // 17 Dec evening, item 5: a period chosen = the weeks table shows only that part of the week
  const periodOnly = days === "all" ? "" : ` (${dayLabel.toLowerCase()} only)`;
  // 17 Dec evening, item 7: under switches 1-6b, the chosen period from the four_switches block: trades skipped (or the lot
  // raised) and what that saved / cost (lot used, after cost); green saved, red cost; an off switch = what it would have done (paper)
  const swLine = (k: number) => {
    if (demo) return null;
    const o = fourTable.total[k], on = fourTable.on[k], ex = (k >= 19 && k <= 29) || (k >= 42 && k <= 44), ppL = k >= 45 && k <= 48, lot = k === 1 || k === 7 || k === 12 || k === 17 || k === 18 || k === 49 || ex, take = k === 8 || k === 9 || k === 16, good = o.usd >= 0, nT = `${o.n.toLocaleString("en-US")} ${o.n === 1 ? "trade" : "trades"}`;
    const what = ppL ? `${nT} marked (${o.lost} won / ${o.won} lost); without them` : ex ? `${k === 28 ? "$12 at all tides: " : k === 29 ? "$10 at all tides: " : ""}exit ${on ? "changed" : "would change"} on ${nT} (${o.won} better / ${o.lost} worse)` : k === 18 ? `lot ${on ? "changed" : "would change"} on ${nT} (${o.won.toLocaleString("en-US")} x1.15 / ${o.lost.toLocaleString("en-US")} x0.69)` : k === 49 ? `lot ${on ? "changed" : "would change"} on ${nT} (${o.won.toLocaleString("en-US")} x1.25 / ${o.lost.toLocaleString("en-US")} x0.75)` : k === 17 ? `exit ${on ? "changed" : "would change"} on ${nT} (${o.won} better / ${o.lost} worse)` : k === 12 ? `${nT} ${on ? "kept" : "would keep"} Strike` : lot ? `lot raised on ${nT}` : take ? `${nT} ${on ? "taken" : "would be taken"}${o.n ? ` (${o.won} won / ${o.lost} lost)` : ""}` : `${nT} ${on ? "skipped" : "would be skipped"}`;
    return <small className="gm-swline" title={`${dayLabel}: ${lot ? "the extra lot x its Golden Map result" : "the skipped trades' Golden Map result, sign turned (a loss skipped = saved)"}, lot used, after the $17 cost a lot${on ? "" : "; the switch is off, so this is paper"}`}>
      {on ? "" : <i>paper · </i>}{k >= 39 && k <= 41 ? `${["1.5", "1.25", "1.0"][k - 39]} x H1 ATR · ` : ""}{dayLabel}: {what}{o.n ? <> · <b className={good ? "positive" : "negative"}>{lot || take ? (on ? (good ? "made " : "cost ") : (good ? "would make " : "would cost ")) : on ? (good ? "saved " : "cost ") : (good ? "would save " : "would cost ")}{usd0(Math.abs(o.usd))}</b></> : null}</small>;
  };
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pktDT = (iso: string) => { const t = Date.parse(iso); if (!Number.isFinite(t)) return ""; const d = new Date(t + PKT); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.toISOString().slice(11, 16)}`; };
  const dayName = (ymd: string) => { const d = new Date(`${ymd}T12:00:00Z`); return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
  // 17 Dec evening, item 3: no drawdown in the period = "none" (not a red $0), its ratio "—"
  const ddVal = (d: ReturnType<typeof ddStat>) => !d.n ? <dd>—</dd> : d.dd.usd < 0 ? <dd className="negative">{usd0(d.dd.usd)}</dd> : <dd>none</dd>;
  const ddCard = (title: string, count: number | null, d: ReturnType<typeof ddStat>, onClick?: () => void, active = false, vsMap = false) => <article className={active ? "active" : ""} onClick={onClick} style={onClick ? { cursor: "pointer" } : undefined}>
    <div className="gm-head"><span>{title}{count != null ? ` · ${count.toLocaleString("en-US")}` : ""}</span><strong className={cls(d.profit)}>{d.n ? usd0(d.profit) : "—"}</strong></div>
    <dl><dt>Worst drawdown</dt>{ddVal(d)}<dt>Worst day</dt><dd className={d.worstDay ? "negative" : ""}>{d.worstDay ? usd0(d.worstDay.usd) : "none"}</dd>
      <dt>Losing days</dt><dd>{d.losingDays} of {d.days}</dd><dt>Profit ÷ drawdown</dt><dd>{d.ratio == null ? "—" : d.ratio.toFixed(1)}</dd>
      {vsMap && d.n > 0 && <><dt>vs Golden Map</dt><dd className={cls(d.profit - stDD.profit)}>{d.profit - stDD.profit >= 0 ? "+" : ""}{usd0(d.profit - stDD.profit)}</dd></>}</dl>
    {d.n > 0 && d.lots > 0 && <small className="gm-sub" title="lots used (lot_final) of the trades counted; spread + fees $17 a lot, round trip, already inside the profit">{d.lots.toFixed(2)} lots · {(d.lots / d.n).toFixed(2)} a trade · fees {usd0(d.lots * COST)} · {usd0(d.profit / d.lots)} a lot</small>}</article>;
  // the list of the open trades (Open card): one for the desktop cards, one inside the mobile cards
  const lt = (v: number) => v.toFixed(2);
  const sg0 = (v: number) => `${v > 0 ? "+" : ""}${usd0(v)}`;
  const hm = (iso: string) => (iso ? iso.slice(11, 16) : "");
  const nBuy = bk.rows.filter((b) => b.dir === 1).length, nSell = bk.rows.length - nBuy;
  const hmP = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t + PKT).toISOString().slice(11, 16) : ""; };
  // 18 Dec (open trades window): today's open P/L minute by minute (UTC), with the hovered minute
  const sparkEl = () => {
    const L = bk.line; if (L.length < 2) return null;
    const W = 300, H = 56, vs = L.map((x) => x[1]), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs), sp = hi - lo || 1;
    const X = (k: number) => (k / (L.length - 1)) * W, Y = (v: number) => H - 3 - ((v - lo) / sp) * (H - 6);
    const k = hv == null ? L.length - 1 : hv, pt = L[k];
    return <div className="gm-spark">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Open P/L today, minute by minute"
        onMouseMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setHv(Math.max(0, Math.min(L.length - 1, Math.round(((e.clientX - b.left) / b.width) * (L.length - 1))))); }} onMouseLeave={() => setHv(null)}>
        <line x1="0" x2={W} y1={Y(0)} y2={Y(0)} className="gm-spark-zero" vectorEffect="non-scaling-stroke" />
        <polyline points={L.map((x, n) => `${X(n).toFixed(1)},${Y(x[1]).toFixed(1)}`).join(" ")} className="gm-spark-line" vectorEffect="non-scaling-stroke" />
        {hv != null && <line x1={X(k)} x2={X(k)} y1="0" y2={H} className="gm-spark-x" vectorEffect="non-scaling-stroke" />}
      </svg>
      <small className="gm-sub">Open P/L today · {new Date(pt[0]).toISOString().slice(11, 16)} UTC · {hmP(new Date(pt[0]).toISOString())} PKT <b className={cls(pt[1])}>{sg0(pt[1])}</b> · low {usd0(Math.min(...vs))} · high {sg0(Math.max(...vs))}</small>
      <small className="gm-sub">Buy {pt[4]} · {lt(pt[6])} lots <b className={cls(pt[2])}>{sg0(pt[2])}</b> · Sell {pt[5]} · {lt(pt[7])} lots <b className={cls(pt[3])}>{sg0(pt[3])}</b></small>
    </div>;
  };
  // the list of the open trades (Open card): the totals by side and by play, then the trades
  const openListEl = (cls2: string) => {
      const B = bk.rows, part = (f: (b: (typeof B)[number]) => boolean) => { const x = B.filter(f), s0 = (k: (b: (typeof B)[number]) => number | null) => x.reduce((a, b) => a + (k(b) ?? 0), 0);
        // 18 Dec 22:07 (item 1): past the first target its part there is banked; lots = the lots still open; risk = banked + the open part at the stop
        return { n: x.length, lots: s0((b) => b.openLot), banked: s0((b) => b.banked), pl: s0((b) => b.pl), risk: s0((b) => (b.e == null || b.stop == null ? null : b.banked + (b.stop - b.e) * b.dir * b.openLot * 100 - COST * b.lot)), riskMin: s0((b) => (b.e == null || b.stopMin == null ? null : b.banked + (b.stopMin - b.e) * b.dir * b.openLot * 100 - COST * b.lot)), tgt: s0((b) => b.tgt) }; };
      const groups: [string, ReturnType<typeof part>][] = [["All", part(() => true)], ["Buy", part((b) => b.dir === 1)], ["Sell", part((b) => b.dir === -1)], ...[0, 1, 2, 3].map((k) => [PLAYS[k], part((b) => b.r.play === k)] as [string, ReturnType<typeof part>])];
      return <section className={`table-card tv-open-list ${cls2}`}>
        <div className="table-title"><h2>Open trades now: {bk.n} {bk.n === 1 ? "trade" : "trades"} open · {lt(bk.lots.t)} lots still open · {nSell} sell · {nBuy} buy</h2><span className="tv-title-right">taken with the skips on, open until the Golden Map exit · lot used · after the $17 cost · price {bk.px ?? "—"} at {hm(bk.pxT)} UTC · {hmP(bk.pxT)} PKT (last 1-minute close, read every minute) · follows the time / chart / session / side filters</span></div>
        <div className="table-wrap"><table className="entries-table gm-book"><thead><tr><th></th><th>Trades</th><th>Lots still open</th><th>Banked at the first target</th><th>Open P/L now</th><th>Risk at the row stops</th><th>Risk, M5-close stops at $10</th><th>At the first targets</th></tr></thead>
          <tbody>{groups.map(([name, x]) => <tr key={name} className={name === "All" ? "gm-book-all" : ""}><td><b>{name}</b></td><td>{x.n}</td><td>{lt(x.lots)}</td><td className={cls(x.banked)}>{x.n && x.banked ? sg0(x.banked) : "—"}</td>
            <td className={cls(x.pl)}>{x.n ? sg0(x.pl) : "—"}</td><td className={cls(x.risk)}>{x.n ? usd0(x.risk) : "—"}</td><td className={cls(x.riskMin)}>{x.n ? `${bk.m5n ? "at least " : ""}${usd0(x.riskMin)}` : "—"}</td><td className={cls(x.tgt)}>{x.n ? sg0(x.tgt) : "—"}</td></tr>)}</tbody></table></div>
        <p className="gm-book-note">Past the first target, the part out there (Golden Map exit Run / Split half, Guard 30 %) is banked: Banked = that part at the first target; Open P/L = the rest at the price now, after the $17 cost of the whole lot; the trade now = Banked + Open P/L. Risk = banked + (stop − entry) × lot still open × 100 − $17 × lot. The M5-close stops (Bounce / Break M1-M6: entry ∓ $10; Rebound / Reclaim M1-M6: the row stop is the zone stop, here at entry ∓ $10) close on an M5 candle, so the loss can be larger: &quot;at least&quot;. At the first targets = every trade at its first target, a trade already past it at the price now.{bk.noStop ? ` ${bk.noStop} without a stop price (not in the risk).` : ""}</p>
        <div className="table-wrap"><table className="entries-table"><thead><tr><th>Strategy</th><th>Chart</th><th>Side</th><th>Opened (UTC)</th><th>Opened (PKT)</th><th>Entry</th><th>Stop</th><th>Lot</th><th>Stop type / status</th><th>Risk</th><th>Banked</th><th>Open P/L</th><th>First target</th><th>Target hit (UTC)</th><th>Target hit (PKT)</th></tr></thead>
          <tbody>{B.length === 0 ? <tr><td className="empty" colSpan={15}>No open trade right now.</td></tr> : B.map((b) => { const r = b.r, rk = b.e == null || b.stopMin == null ? null : b.banked + (b.stopMin - b.e) * b.dir * b.openLot * 100 - COST * b.lot;
            return <tr key={`${r.play}|${r.tk ?? r.key}|${r.tf}${b.q ? "|q" : ""}`}>
            <td><b>{PLAYS[r.play]}</b>{b.q ? <span className="entry-sub">the quarter kept past its first target</span> : null}</td><td>{tfLabel(r.tf)}</td><td className={b.dir === 1 ? "positive" : "negative"}>{r.side.toUpperCase()}</td>
            <td>{utc(r.rl!.t0)}</td><td>{pktText(r.rl!.t0)}</td><td>{r.entry || "—"}</td><td>{b.q ? `${b.stop?.toFixed(2)} (its entry)` : r.stop || "—"}{b.stopMin != null && b.stop != null && Math.abs(b.stopMin - b.stop) > 0.005 ? <span className="entry-sub">M5 close at $10: {b.stopMin.toFixed(2)}</span> : null}</td>
            <td title="lot before the multipliers → lot used">{b.q ? <>{lt(b.lot)}<span className="entry-sub">of {lt(b.whole ?? b.lot)}</span></> : Math.abs(b.base - b.lot) > 0.001 ? `${lt(b.base)} → ${lt(b.lot)}` : lt(b.lot)}{b.f ? <span className="entry-sub">{lt(b.openLot)} still open</span> : null}</td><td>{r.mo ? <span title="24 Dec: the script closed it; its Golden Map exit (second close, target or two-close stop) has not come yet, so it is still open">open on the Golden Map</span> : b.q ? "quarter held" : r.exit || "open"}</td>
            <td className={rk == null ? "" : cls(rk)}>{rk == null ? "—" : `${b.m5 ? "≥ " : ""}${usd0(rk)}`}</td><td className={b.f ? cls(b.banked) : ""}>{b.f ? sg0(b.banked) : "—"}</td><td className={b.pl == null ? "" : cls(b.pl)}>{b.pl == null ? "—" : sg0(b.pl)}</td>
            <td>{b.t1 ?? "—"}</td><td>{b.hit ? (b.hitT ? utc(b.hitT) : "yes") : "not yet"}</td><td>{b.hit && b.hitT ? pktText(b.hitT) : ""}</td></tr>; })}</tbody></table></div>
      </section>;
  };

  const golden4El = (
    <section className="stats golden4" aria-label="The four strategies">
      {PLAYS.map((p, i) => {
        const r = ruleStat(scriptRows(i)), d = statOf(demoRows(i)), mp = mapStat(scriptRows(i)), pd = ddStat(scriptRows(i));
        return <article key={p} className={strat === i ? "active" : ""} onClick={() => setStrat(strat === i ? -1 : i)}>
          <span>{p} · {mp.n > 0 ? "Golden Map · lot used, after cost" : "script with the skips on"}</span>
          <strong className={cls(mp.n > 0 ? mp.mapLotCost : r.usd)}>{mp.n > 0 ? usd(mp.mapLotCost) : r.n || r.rawN ? usd(r.usd) : loading ? "…" : "no data yet"}</strong>
          {mp.n > 0 && <span>Run (script with the skips on, 0.1 lot): <b className={cls(r.usd)}>{usd(r.usd)}</b></span>}
          {pd.n > 0 && <span title="Golden Map after cost, lots used, in the order the trades closed on the Golden Map">{ddLine(pd, false)}</span>}
          <span>{r.n} trades{r.n ? `, ${pct(r.wins, r.n)} wins` : ""}{r.notTaken ? `, ${r.notTaken} not taken` : ""}</span>
          {r.hasTargets && <span>Strike <b className={cls(r.strike)}>{usd(r.strike)}</b> · Split <b className={cls(r.split)}>{usd(r.split)}</b>{r.gN > 0 ? <> · Guard <b className={cls(r.guard)}>{usd(r.guard)}</b> ({r.gN})</> : null}</span>}
          {mp.n > 0 && <span title="15 Dec, display only: the Golden Map exit of each trade taken with the rules (0.1 lot); Run on the same trades beside it">Golden Map 0.1 lot <b className={cls(mp.map)}>{usd(mp.map)}</b> · after cost {usd(mp.mapCost)} · Run same {usd(mp.run)} · lot used before cost {usd(mp.mapLot)}</span>}
          {r.rawN > 0 && <span>Without the rules: <b className={cls(r.rawUsd)}>{usd(r.rawUsd)}</b> ({r.rawN} trades)</span>}
          {(r.n > 0 || r.rawN > 0) && <span>After cost ($17 a trade): {usd(r.cost)} with / {usd(r.rawCost)} without</span>}
          <span>Demo: {d.closed ? `${usd(d.usd)} (${d.closed} trades${d.open ? `, ${d.open} open` : ""})` : d.open ? `${d.open} open` : "no trades yet"}</span>
        </article>;
      })}
    </section>
  );
  return <LotsCtx.Provider value={{ lots: plan ? lots : "page", acct: plan ? plan.acct : 0 }}><main className="dark-theme gm-page">
    <SiteNav />
    <section className="hero"><div className="hero-copy"><p className="eyebrow">GOLDEN GRID · 4 STRATEGIES</p><h1>Golden <span>Grid</span></h1>
      <p className="subhead">The Golden Grid (18 Dec; formerly Golden Gate Updated): four strategies with the Gate as their entry filter: Golden Bounce (first touch, gate trade), Golden Break (first touch, gate skip), Golden Rebound and Golden Reclaim (second touch after a broken zone). Script = the TradingView script of the strategy (every zone, 1 lot, runner exit: half at the first target, the rest stop at the fill, out on the M5 EMA50 close or the daily close). Demo account = the real trades of the strategy&apos;s EA on its MT5 demo account.</p></div></section>

    {!demo && <LotsBar value={lots} onChange={setLots} acct={GRID_SPEC.acct} name="Golden Grid" skipped={plan?.skip.size} />}
    {/* the time filter at the top (web and mobile); the other filters stay below the cards */}
    <fieldset className="time-filter gm-timebar" aria-label="Period"><legend>Period</legend><div className="time-filter-buttons gm-time-buttons">
      {TOP_DAYS.map(([value, label]) => <button key={value} type="button" className={days === value ? "active" : ""} aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}
    </div>
      {days === "custom" && <span className="tv-dates gm-dates"><label>From <input type="date" value={dFrom} max={dTo || undefined} onChange={(e) => setDFrom(e.target.value)} /></label><label>To <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => setDTo(e.target.value)} /></label></span>}
      {/* the period of the time filter and the first / last trade in it (UTC) */}
      <p className="period-line">{loading ? "Loading…" : <>Period: <b>{from > 0 ? whenUtc(from) : span.first ? whenUtc(Date.parse(span.first)) : "—"}</b> → <b>{Number.isFinite(to) ? whenUtc(to) : "now"}</b> UTC
        {span.n > 0 ? <span className="entry-sub">First trade {whenUtc(Date.parse(span.first))} · last trade {whenUtc(Date.parse(span.last))} UTC · {span.n} rows</span> : <span className="entry-sub">No trade in this period</span>}</>}</p>
    </fieldset>

    {/* 17 Dec: the account planner, under the period buttons */}
    {!demo && <PlanBox g={g} data={data} loading={loading} />}
    {/* 23 Dec (base lot note, item 5): the $100,000 account at fixed lots first; 24 Dec: under it Fixed / Ladder / Weekly (in
        place of the compounding view) */}
    {!demo && <FixedAccountCard rows={g.shown} lotOf={g.lotOf} four={data.four} ddStat={g.ddStat} whole={geq} period={g.dayLabel} loading={loading} />}
    {!demo && <AcctLinesCard spec={GRID_SPEC} trades={acctT} four={data.four} period={g.dayLabel} loading={loading} planTxt="Plan = each Golden Grid trade at its lot (base lot 0.1)." />}
    {!demo && <section className="tv-hero" aria-label="Golden Map at the lot used, after cost">
      <span className="tv-hero-label">Golden Map P/L · at the lot used · after $17 cost{wiBadge}</span>
      <strong className={`tv-hero-value ${cls(stMap.mapLotCost)}`}>{stMap.n ? usd0(stMap.mapLotCost) : "—"}</strong>
      <span className="tv-hero-sub">0.1 lot after cost <b className={cls(stMap.mapCost)}>{stMap.n ? usd0(stMap.mapCost) : "—"}</b></span>
      {/* 23 Dec (base lot note, item 4): beside the totals - the most lots open at once, the deepest closed fall, the deepest equity
          under the best closed balance (inside the minute: what an account stop sees) and the worst day */}
      {geq?.priced && stMap.n > 0 && <span className="tv-hero-sub gm-vol" title="base lot 0.1: the lot by the rules x 0.1, rounded down to 0.01 (at least 0.01)">Most lots open at once <b>{geq.mostLots.toFixed(2)}</b>{geq.mostLotsT ? ` (${pktDT(geq.mostLotsT)} PKT)` : ""} · deepest closed fall <b className={stDD.dd.usd < 0 ? "negative" : ""}>{stDD.dd.usd < 0 ? usd0(stDD.dd.usd) : "none"}</b> · equity under the best closed balance <b className={geq.belowIn.usd < 0 ? "negative" : ""}>{geq.belowIn.usd < 0 ? usd0(geq.belowIn.usd) : "none"}</b> (inside the minute; {geq.below.usd < 0 ? usd0(geq.below.usd) : "none"} at the minute closes) · worst day <b className={stDD.worstDay ? "negative" : ""}>{stDD.worstDay ? `${usd0(stDD.worstDay.usd)} · ${dayName(stDD.worstDay.day)}` : "none"}</b> · base lot 0.1</span>}
      {/* 23 Dec (163 trades): the trades the 1-minute replay could not reproduce, next to the total (kept on their old exit) */}
      <span className="tv-hero-sub" title="taken trades in the period whose 1-minute replay does not give their Golden Map result (within $1, or the same exit minute, one either way): kept on the exit they have; each row says why">{fourTable.nr.any === 0 ? "every trade replayed with the live rules" : `${fourTable.nr.any.toLocaleString("en-US")} ${fourTable.nr.any === 1 ? "trade" : "trades"} not replayed (kept as ${fourTable.nr.any === 1 ? "it is" : "they are"})`}</span>
      {/* 18 Dec check, item 5: the volume behind the profit (trades counted, lot_final) */}
      {stMap.n > 0 && <span className="tv-hero-sub gm-vol">{stMap.n.toLocaleString("en-US")} trades · {stMap.lots.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} lots · {(stMap.lots / stMap.n).toFixed(2)} a trade · spread + fees {usd0(stMap.lots * COST)} ($17 a lot, round trip) · before cost {usd0(stMap.mapLot)} · after cost {usd0(stMap.mapLotCost)} · {usd0(stMap.mapLotCost / stMap.lots)} a lot after cost</span>}
      {/* 18 Dec (item 3): per trading day (trading days with a trade counted, by entry, to 17:00 New York) */}
      {stMap.n > 0 && stDD.days > 0 && <span className="tv-hero-sub gm-vol">{stDD.days} trading {stDD.days === 1 ? "day" : "days"} · a day: {Math.round(stMap.n / stDD.days)} trades · {(stMap.lots / stDD.days).toFixed(1)} lots · {usd0(stMap.mapLotCost / stDD.days)} after cost · spread + fees {usd0((stMap.lots * COST) / stDD.days)}</span>}
    </section>}
    {/* 17 Dec page layout (web and phone): four windows, skipped, exits, plays, weeks; numbers right-aligned */}
    {!demo && <div className="gm-summary">
      <section className="stats gm-grid gm-4" aria-label="Results">
        <article><div className="gm-head"><span>Trades</span><strong>{stR.n.toLocaleString("en-US")}</strong></div>
          <div className="gm-bar"><i style={{ width: stR.n ? `${(stR.wins / stR.n) * 100}%` : 0 }} /></div>
          <dl><dt>Win</dt><dd className="positive">{stR.wins.toLocaleString("en-US")}</dd><dt>Loss</dt><dd className="negative">{stR.losses.toLocaleString("en-US")}</dd><dt>Breakeven</dt><dd>{stR.be}</dd></dl></article>
        <article><div className="gm-head"><span>Win rate</span><strong>{pct(stR.wins, stR.n)}</strong></div>
          <div className="gm-bar"><i style={{ width: stR.n ? `${(stR.wins / stR.n) * 100}%` : 0 }} /></div>
          {/* 17 Dec evening (B7): each play's trades, won / lost, and the same by Buy and Sell; the total line the same way */}
          <dl className="gm-wr">{[["All", [0, 1, 2, 3].filter((i) => strat < 0 || i === strat).flatMap(scriptRows)] as const, ...[3, 0, 2, 1].filter((i) => strat < 0 || i === strat).map((i) => [PLAYS[i].replace("Golden ", ""), scriptRows(i)] as const)].map(([name, rows]) => {
            const r = ruleStat(rows), b = ruleStat(rows.filter((x) => x.side.toLowerCase() === "buy")), sl = ruleStat(rows.filter((x) => x.side.toLowerCase() === "sell"));
            const f0 = (v: number) => v.toLocaleString("en-US");
            return <Fragment key={name}><dt>{name === "All" ? <b>All</b> : name}</dt><dd><b>{pct(r.wins, r.n)}</b></dd>
              <dd className="gm-wrs"><span>{f0(r.n)} trades</span> <span>· {f0(r.wins)} won / {f0(r.losses)} lost{r.be ? ` · ${r.be} BE` : ""}</span> <span>· Buy {f0(b.n)}: {f0(b.wins)} / {f0(b.losses)}</span> <span>· Sell {f0(sl.n)}: {f0(sl.wins)} / {f0(sl.losses)}</span></dd></Fragment>; })}</dl></article>
        <article><div className="gm-head"><span>Risk</span></div>
          <dl><dt>Worst drawdown (closed)</dt>{ddVal(stDD)}</dl>
          {stDD.dd.peak && stDD.dd.usd < 0 && <small className="gm-sub gm-ddt"><span>from {pktDT(stDD.dd.peak)}</span><span>to {pktDT(stDD.dd.bottom)} PKT</span></small>}
          {geq?.priced && stDD.n > 0 && <><dl className="gm-sep"><dt>Below best balance</dt><dd className={geq.below.usd < 0 ? "negative" : ""}>{geq.below.usd < 0 ? usd0(geq.below.usd) : "none"}</dd>
            <dt>Equity peak to low</dt><dd className={geq.peak.usd < 0 ? "negative" : ""}>{geq.peak.usd < 0 ? usd0(geq.peak.usd) : "none"}</dd>
            <dt>Most lots open at once</dt><dd>{geq.mostLots.toFixed(2)}</dd></dl>
            {geq.mostLotsT && <small className="gm-sub" title="the trades still open are counted too, at their full lot used">most lots at {pktDT(geq.mostLotsT)} PKT</small>}
            {geq.peak.usd < 0 && <small className="gm-sub gm-ddt" title="open trades marked at each 1-minute close; inside the minute = at the worst price of the minute"><span>peak to low {pktDT(geq.peak.from)} → {pktDT(geq.peak.t)} PKT</span><span>inside the minute {usd0(geq.peakIn.usd)} · below best {usd0(geq.belowIn.usd)}</span></small>}</>}
          <dl><dt>Worst day</dt><dd className={stDD.worstDay ? "negative" : ""}>{stDD.worstDay ? usd0(stDD.worstDay.usd) : "none"}</dd></dl>
          {stDD.worstDay && <small className="gm-sub">{dayName(stDD.worstDay.day)}</small>}
          <dl><dt>Losing days</dt><dd>{stDD.losingDays} of {stDD.days}</dd><dt>Profit ÷ drawdown</dt><dd>{stDD.ratio == null ? "—" : stDD.ratio.toFixed(1)}</dd></dl></article>
        <article><div className="gm-head"><span>Open now</span><strong className={bk.n ? "positive" : ""}>{bk.n}<small className="gm-lots"> {bk.n === 1 ? "trade" : "trades"} open{bk.n ? ` · ${lt(bk.lots.t)} lots still open · ${nSell} sell · ${nBuy} buy` : ""}</small></strong></div>
          {/* 18 Dec (open trades window): lots buy / sell / net, by play beside the trades; open P/L, risk, at the targets */}
          <dl><dt>Buy</dt><dd>{nBuy} · {lt(bk.lots.buy)} lots</dd><dt>Sell</dt><dd>{nSell} · {lt(bk.lots.sell)} lots</dd>
            <dt>Net (sell − buy)</dt><dd>{lt(Math.abs(bk.lots.sell - bk.lots.buy))}{bk.lots.sell !== bk.lots.buy ? (bk.lots.sell > bk.lots.buy ? " sell" : " buy") : ""}</dd></dl>
          <dl className="gm-sep">{PLAYS.map((p, i) => [p, bk.byPlay[i] ?? 0, bk.lots.play[i] ?? 0] as const).sort((a, b) => b[1] - a[1]).map(([p, n, l]) => <Fragment key={p}><dt>{p.replace("Golden ", "")}</dt><dd>{n}{n ? ` · ${lt(l)} lots` : ""}</dd></Fragment>)}</dl>
          {bk.n > 0 && <dl className="gm-sep">{bk.banked.t !== 0 && <><dt>Banked (first targets)</dt><dd className={cls(bk.banked.t)}>{sg0(bk.banked.t)}</dd></>}<dt>Open P/L</dt><dd className={cls(bk.pl.t)}>{sg0(bk.pl.t)}</dd>
            <dt>Risk at stops</dt><dd className="negative">{bk.m5n ? "at least " : ""}{usd0(bk.riskMin.t)}</dd>
            <dt>At 1st targets</dt><dd className={cls(bk.tgt.t)}>{sg0(bk.tgt.t)}</dd></dl>}
          {bk.n > 0 && <small className="gm-sub">Buy {sg0(bk.pl.buy)} · Sell {sg0(bk.pl.sell)} · price {bk.px ?? "—"} at {hm(bk.pxT)} UTC · {hmP(bk.pxT)} PKT</small>}
          {sparkEl()}
          <button type="button" className="gm-link" aria-expanded={openList} onClick={() => setOpenList(!openList)}>{openList ? "▴ Hide the list" : "▾ Show the list"}</button></article>
      </section>
      {openList && openListEl("")}
      <section className="stats gm-grid gm-one" aria-label="Skipped by the rules">
        <article><div className="gm-head"><span>Skipped by the rules · Golden Map paper · 0.1 lot · after cost</span><strong>{stR.skipN.toLocaleString("en-US")}</strong></div>
          <div className="gm-bar"><i style={{ width: stR.skWonN + stR.skLostN ? `${(stR.skWonN / (stR.skWonN + stR.skLostN)) * 100}%` : 0 }} /></div>
          <dl><dt>Would have won · {stR.skWonN.toLocaleString("en-US")}</dt><dd className="positive">+{usd0(stR.skWon)}</dd><dt>Would have lost · {stR.skLostN.toLocaleString("en-US")}</dt><dd className="negative">{usd0(stR.skLost)}</dd></dl>
          <dl className="gm-sep"><dt>{stR.skWon + stR.skLost <= 0 ? "Skips saved" : "Skips cost"}</dt><dd className={stR.skWon + stR.skLost <= 0 ? "positive" : "negative"}>{usd0(Math.abs(stR.skWon + stR.skLost))}</dd>
            <dt>Missed (not triggered / not placed)</dt><dd>{stR.missN}</dd><dt>Paper still open (only real ones)</dt><dd>{stR.skOpenN || "—"}</dd></dl></article>
      </section>
      <div className="gm-pair"><div>
      <h3 className="gm-title">Exits · lot used · after cost</h3>
      <section className="stats gm-grid gm-2" aria-label="Exits">
        {([["Run", exDD.run], ["Strike", exDD.strike], ["Split", exDD.split], ["Guard", exDD.guard]] as const).map(([k, d]) => <Fragment key={k}>{ddCard(k, null, d, undefined, false, true)}</Fragment>)}
      </section>
      </div><div>
      <h3 className="gm-title">Plays · Golden Map · lot used · after cost</h3>
      <section className="stats gm-grid gm-2" aria-label="Plays">
        {[3, 0, 2, 1].map((i) => [i, ddStat(scriptRows(i))] as const).map(([i, d]) => <Fragment key={i}>{ddCard(PLAYS[i].replace("Golden ", ""), d.n, d, () => setStrat(strat === i ? -1 : i), strat === i)}</Fragment>)}
      </section>
      </div></div>
      {ddWeeks.size > 0 && <details className="gm-weeks-fold"><summary className="gm-title">Weeks · Golden Map · lot used · after cost{periodOnly} ({ddWeeks.size} {ddWeeks.size === 1 ? "week" : "weeks"} · click to open)</summary>
        <section className="table-card gm-weeks"><div className="table-wrap"><table className="entries-table"><thead><tr><th>Week of</th><th>Trades</th><th>Profit</th><th>Drawdown</th><th>Ratio</th><th>Worst day</th></tr></thead>
          <tbody>{[...[...ddWeeks].sort((a, b) => b[0].localeCompare(a[0])).map(([w, d]) => [`${dayName(w).slice(4)}${periodOnly}`, d, false] as const), ...(ddWeeks.size > 1 || periodOnly ? [[`TOTAL${periodOnly}`, ddAll, true] as const] : [])].map(([w, d, tot]) =>
            <tr key={w} className={tot ? "gm-total" : ""}><td>{tot ? <b>{w}</b> : w}</td><td>{d.n}</td><td className={cls(d.profit)}>{usd0(d.profit)}</td><td className={d.dd.usd < 0 ? "negative" : ""}>{d.dd.usd < 0 ? usd0(d.dd.usd) : "none"}</td><td>{d.ratio == null ? "—" : d.ratio.toFixed(1)}</td>
              <td className={d.lowDay ? cls(d.lowDay.usd) : ""}>{d.lowDay ? <>{d.lowDay.usd > 0 ? "+" : ""}{usd0(d.lowDay.usd)}<small className="gm-wd">{dayName(d.lowDay.day)}</small></> : "—"}</td></tr>)}</tbody></table></div>
          </section></details>}
    </div>}
    {!demo && <details className="gm-more"><summary>More figures: 0.1 lot, as traded, before cost, without the rules, demo account, each play</summary>
    <section className="stats tv-stats tv-stats-pl" aria-label="P/L with the skips on">
      <article><span>Golden Run P/L (skips on, lot used, after cost)</span><strong className={cls(stR.lotCost)}>{stR.n ? usd(stR.lotCost) : "—"}</strong>
        <small>At the lot used (Move score / EMA 50 cell), before cost: {usd(stR.lotUsd)}</small><small>0.1 lot: {usd(stR.usd)} · after $17 cost {usd(stR.cost)}</small><small>As traded: {usd(stR.rawUsd)} ({stR.rawN})</small>{exDD.run.n > 0 && <small>{ddLine(exDD.run, false)}</small>}</article>
      <article><span>Golden Strike P/L (all at TP1, lot used, after cost)</span><strong className={cls(stR.strikeLotCost)}>{stR.hasTargets ? usd(stR.strikeLotCost) : "—"}</strong><small>1 lot: {stR.hasTargets ? usd(stR.strike) : "—"}</small><small>As traded: {usd(st.strike)}</small>{exDD.strike.n > 0 && <small>{ddLine(exDD.strike, false)}</small>}</article>
      <article><span>Golden Split P/L (half TP1, half TP2, lot used, after cost)</span><strong className={cls(stR.splitLotCost)}>{stR.hasTargets ? usd(stR.splitLotCost) : "—"}</strong><small>1 lot: {stR.hasTargets ? usd(stR.split) : "—"}</small><small>As traded: {usd(st.split)}</small>{exDD.split.n > 0 && <small>{ddLine(exDD.split, false)}</small>}</article>
      <article title="17 Dec: the Guard on every taken trade, so it compares with Run / Strike / Split: the script's Guard on Bounce M1-M6, on every other trade worked out on the 1-minute candles with the same rules ($15 hard stop, at $4 profit the stop to $2 against the entry, 30% out at the first target, the rest like the Run). Display only: the Golden Map is unchanged."><span>Golden Guard P/L (30% at TP1, lot used, after cost)</span><strong className={cls(stR.gaLotCost)}>{stR.gaN ? usd(stR.gaLotCost) : "—"}</strong>
        <small>0.1 lot: {stR.gaN ? usd(stR.gaUsd) : "—"} · {stR.gaN} trades{stR.gaMiss ? ` (${stR.gaMiss} without a first-target minute or Run exit)` : ""}</small><small>As traded: {usd(stR.gaRaw)} ({stR.gaRawN})</small>
        <small>Bounce M1-M6 only (script): {stR.gN ? `${usd(stR.guardLotCost)} · 0.1 lot ${usd(stR.guard)} · ${stR.gN} trades` : "—"}</small>{exDD.guard.n > 0 && <small>{ddLine(exDD.guard, false)}</small>}</article>
      <article className="tv-key" title="15 Dec, display only: Bounce M1-M6 Strike after a quiet day, else Guard; Reclaim M10-M15 Strike; Reclaim M1-M6 Strike after a quiet day with H1 ADX 15 to below 25, else Run; the rest Run. Follows every filter, the result filter and the Golden Flow V1 switch included."><span>Golden Map P/L (lot used, after cost)</span><strong className={cls(stMap.mapLotCost)}>{stMap.n ? usd(stMap.mapLotCost) : "—"}</strong>
        <small>At the lot used, before cost: {usd(stMap.mapLot)} ({stMap.n})</small><small>Run at the lot used: {usd(stMap.runLot)} · after cost <b className={cls(stMap.runLotCost)}>{usd(stMap.runLotCost)}</b></small><small>0.1 lot: {usd(stMap.map)} · after $17 cost {usd(stMap.mapCost)}</small><small>Run on the same trades, 0.1 lot: {usd(stMap.run)} · after cost {usd(stMap.runCost)}</small>{stDD.n > 0 && <small>{ddLine(stDD, false)}</small>}</article>
      <article title="17 Dec: the trades the gate / rules / switches skipped, on their Golden Map paper result, 0.1 lot, after the $17 cost; follows the filters and the switches"><span>Skipped by the rules (Golden Map paper, 0.1 lot, after cost)</span><strong>{stR.skipN}</strong>
        <small>Would have won: {stR.skWonN} · <b className="positive">{usd(stR.skWon)}</b></small>
        <small>Would have lost: {stR.skLostN} · <b className="negative">{usd(stR.skLost)}</b></small>
        <small>Difference: <b className={cls(stR.skWon + stR.skLost)}>{usd(stR.skWon + stR.skLost)}</b>{stR.skMapN ? (stR.skWon + stR.skLost <= 0 ? ` (the skips saved ${usd(-(stR.skWon + stR.skLost))})` : ` (the skips cost ${usd(stR.skWon + stR.skLost)})`) : ""}</small>
        <small>No result yet: {stR.skipN - stR.skMapN}{stR.skipN > stR.skMapN ? ` · paper trade still open (today) ${stR.skOpenN}${stR.skNoRes.length ? ` · no result: ${stR.skNoRes.map(([w, n]) => `${w} ${n}`).join(", ")}` : ""}` : ""}</small>
        <small>Missed (not a skip: not triggered / not placed): {stR.missN}</small></article>
    </section>
    {golden4El}</details>}

    {demo && <section className="stats tv-stats" aria-label="Results">
      <article><span>Trades ({SRC.toLowerCase()})</span><strong>{st.closed}</strong></article>
      <article><span>Win</span><strong className="positive">{st.wins}</strong></article>
      <article><span>Breakeven</span><strong>{st.be}</strong></article>
      <article><span>Loss</span><strong className="negative">{st.losses}</strong></article>
      <article><span>Not traded</span><strong>{st.skipped}</strong></article>
      <article><span>Win rate</span><strong>{pct(st.wins, st.closed)}</strong></article>
      <article><span>Golden Run P/L ({SRC.toLowerCase()}, 1 lot)</span><strong className={cls(st.usd)}>{st.closed ? usd(st.usd) : "—"}</strong></article>
    </section>}

    {demo && golden4El}

    <section className="history-filters" aria-label="Filters">
      <fieldset className="time-filter"><legend>Strategy</legend><div className="time-filter-buttons">
        <button type="button" className={strat < 0 ? "active" : ""} aria-pressed={strat < 0} onClick={() => setStrat(-1)}>All 4</button>
        {PLAYS.map((p, i) => <button key={p} type="button" className={strat === i ? "active" : ""} aria-pressed={strat === i} onClick={() => setStrat(i)}>{p.replace("Golden ", "")}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Results from</legend><div className="time-filter-buttons">
        <button type="button" className={!demo ? "active" : ""} aria-pressed={!demo} onClick={() => setDemo(false)}>Script (TradingView)</button>
        <button type="button" className={demo ? "active" : ""} aria-pressed={demo} onClick={() => setDemo(true)}>Demo account (EA)</button>
      </div></fieldset>
      {/* the rule switches folded by default (they keep their settings); the summary says how many are on */}
      <details className="gm-switches" onToggle={(e) => setSwOpen(e.currentTarget.open)}><summary>Rules and switches · {LINES.filter((l) => lineOn(swF, l)).length} of {LINES.length} on · click to change{wiBadge}</summary>
        {!demo && <p className="gm-plan-what">Golden Map after the $17 cost, at the lot used · drawdown = closed trades only, in the order they closed · period: {dayLabel}{F.at ? <> · worked out {new Date(F.at).toISOString().slice(11, 16)} UTC{F.old ? " (last visit, new figures coming)" : ""}</> : null}{F.total && F.done < F.total ? <> · {F.done} of {F.total} switches worked out…</> : null}{F.err ? <> · <span className="negative">could not be worked out in this browser: {F.err.split("\n")[0]}</span></> : null}</p>}
        {!demo && <DayStateBar days={g.ppDays} />}
        {/* 23 Dec note 7: the board after the clean-up (merged pairs, two cards of several lines, the off switches folded) */}
        {LAYOUT.map((fm) => { const body = <div className="gm-switch-grid">{fm.cards.map((c) => c.title
            ? <fieldset key={c.lines[0].k} className="time-filter gm-multi"><legend>{c.title}</legend>{c.lines.map((l) => <div key={l.k} className="gm-multi-line">{swInner(l, true)}</div>)}</fieldset>
            : <fieldset key={c.lines[0].k} className="time-filter">{swInner(c.lines[0], false)}</fieldset>)}</div>;
          const n = fm.cards.flatMap((c) => c.lines), nOn = n.filter((l) => lineOn(swF, l)).length;
          return fm.fold ? <details key={fm.fam} className="gm-sw-family gm-sw-fold"><summary className="gm-title">{fm.fam} <small>· {fm.what} · {nOn} of {n.length} on · click to open</small></summary>{body}</details>
            : <section key={fm.fam} className="gm-sw-family"><h3 className="gm-title">{fm.fam} <small>· {fm.what} · {nOn} of {n.length} on</small></h3>{body}</section>; })}
      </details>
      <fieldset className="time-filter"><legend>Timeframe (pick several)</legend><div className="time-filter-buttons">
        {["all", ...ALL_TFS].map((v) => { const on = v === "all" ? tf.length === 0 : tf.includes(v); return <button key={v} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => toggleTf(v)}>{v === "all" ? "All" : tfLabel(v)}</button>; })}
        {TF_GROUPS.map(([label, gr]) => { const on = tf.length === gr.length && gr.every((x) => tf.includes(x)); return <button key={label} type="button" className={`tv-tf-group${on ? " active" : ""}`} aria-pressed={on} onClick={() => setTf(on ? [] : gr)}>{label}</button>; })}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Session</legend><div className="time-filter-buttons">
        {(["all", "asian", "london", "newyork"] as const).map((v) => <button key={v} type="button" className={session === v ? "active" : ""} aria-pressed={session === v} onClick={() => setSession(v)} title={v === "all" ? undefined : `${SESSION_LABELS[v]}: ${sessionRange(v)} Pakistan time`}>{v === "all" ? "All" : <>{SESSION_LABELS[v]}<span className="tv-range">{sessionRange(v)}</span></>}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Side</legend><div className="time-filter-buttons">
        {([["all", "All"], ["buy", "Buy"], ["sell", "Sell"]] as const).map(([v, label]) => <button key={v} type="button" className={side === v ? "active" : ""} aria-pressed={side === v} onClick={() => setSide(v)}>{label}</button>)}
      </div></fieldset>
      <fieldset className="time-filter"><legend>Result</legend><div className="time-filter-buttons">
        {([["all", "All"], ["win", "Win"], ["be", "Breakeven"], ["loss", "Loss"], ["notraded", "Miss trade"], ["open", "Open"], ["skip", "Skip"]] as const).map(([v, label]) => <button key={v} type="button" className={res === v ? "active" : ""} aria-pressed={res === v} onClick={() => setRes(v)}>{label}</button>)}
      </div></fieldset>
    </section>


    {error && <p className="notice">{error}</p>}
    {hidden.length > 0 && <details style={{ margin: "0 0 14px", color: "#9caaa6", fontSize: 13 }}><summary style={{ cursor: "pointer" }}>Data check: {hidden.length === 1 ? "1 note" : `${hidden.length} notes`} on the script results</summary>{hidden.map((h) => <p key={h} style={{ margin: "6px 0 0" }}>{h}</p>)}</details>}
    <section className="table-card">
      <div className="table-title"><h2>{strat < 0 ? "All 4 strategies" : PLAYS[strat]} · {SRC}</h2><span className="tv-title-right">{loading ? "Loading…" : `${shown.length} row${shown.length === 1 ? "" : "s"}`}{!loading && <span className="entry-sub" title="17 Dec (B4): data read from the database / figures worked out (UTC); the figures are worked out again on every switch or filter change">Data read {stampUtc(data.readAt)} · calculated {stampUtc(calculatedAt)} UTC</span>}<button type="button" className="tv-export" disabled={loading} onClick={() => { exportExcel().catch(() => setError("Could not make the Excel file.")); }}>Export Excel</button></span></div>
      <div className="table-wrap"><table className="entries-table tv-table"><thead><tr><th>Time (Pakistan) / Opened / Zone / Chart / Session</th><th>Strategy / Side / Result / Trend / Gate</th><th>Zone / Entry (✓ filled) / Stop</th><th>Take Profit</th><th>P/L {demo ? "1 lot" : "0.1 lot"}: Run / Strike / Split · Exit</th>{!demo && <><th>Golden Map exit</th><th>Golden Map result (0.1 lot)</th></>}{!demo && <th>Demo account (MT5)</th>}<th>Max Move for / against</th><th>Other results (virtual, {demo ? "1 lot" : "0.1 lot"})</th><th>Details</th></tr></thead>
        <tbody>{shown.length === 0 ? <tr><td className="empty" colSpan={demo ? 8 : 11}>{loading ? "Loading…" : demo ? "No demo account trades yet - the EA sends its trades from the day it runs." : "No script results for these filters yet - they come when the strategy's TradingView alerts run."}</td></tr> : pageRows.map((r) => { const dm = demo ? [] : demoOf(r); return <tr key={r.key}>
          <td><b>{r.tLabel ? `${r.tLabel}: ` : ""}{pktText(r.t)}</b>{r.times.filter(([, v]) => v).map(([k, v]) => <span key={k} className="entry-sub tv-opened">{k}: {pktText(v)}</span>)}<span className="entry-sub">XAUUSD · {tfLabel(r.tf)}</span><span className="entry-sub tv-session">{SESSION_LABELS[sessionOf(r.t)]} session</span></td>
          <td><span className="entry-sub"><b>{PLAYS[r.play]}</b></span>{!demo && labelOf(r) && <span className="entry-sub tv-gate" title="Label: grade (Bounce), win rate of its group (closed trades with the rules since 2 Nov, after $17 cost, recalculated at 17:00 New York), recommended lot (paper)">{labelOf(r)}</span>}<span className={`pill ${r.side.toLowerCase() === "buy" ? "gain" : "loss"}`}>{r.side.toUpperCase()}</span><span className="cell-stack"><span className={`pill ${RES_TONE[r.res]}`}>{RES_LABEL[r.res]}</span></span>
            {!demo && r.v1 && <span className="entry-sub tv-gate positive"><b>GOLDEN FLOW V1: WITH DAILY TREND</b></span>}{!demo && r.dtr && <span className="entry-sub">{r.dtr}</span>}{!demo && r.h1s && <span className="entry-sub" title={`18 Dec: the dot (the last H1 candle closed before the entry: Range when H1 ADX 14 is under 20, else Bull / Bear by the structure; X→Y when one of the 6 candles before had another base), the H1 structure (${dtN} H1 candles) at the entry and its last turn before the entry`}>{r.h1s.dot ? `Dot ${r.h1s.dot} · ` : ""}H1 structure {r.h1s.st > 0 ? "UP" : r.h1s.st < 0 ? "DOWN" : "not yet"}{r.h1s.turnT ? ` · last turn to ${r.h1s.turnDir > 0 ? "UP" : "DOWN"} ${r.h1s.turnT.slice(8, 10)}-${r.h1s.turnT.slice(5, 7)} ${r.h1s.turnT.slice(11, 16)} UTC` : ""}{r.rl?.marks.includes("Double turn pause") ? " · held back by the Double turn pause" : ""}{r.rl?.marks.includes("Bull→Bear Asia only") ? " · held back by Bull→Bear Asia only" : ""}{r.nyr === "rel" ? " · taken by NY first hour release" : ""}{r.b24 ? ` · 24-hour position ${r.b24.p.toFixed(2)}${b24 ? ` · lot x${r.b24.m}` : ""}` : ""}{r.a1?.on ? ` · exit Rebound 3-zone target (${r.a1.why}${r.a1.was != null ? `, Golden Map was ${r.a1.was >= 0 ? "+" : ""}${r.a1.was.toFixed(2)}` : ""})` : ""}</span>}{!demo && r.swTag && <span className={`entry-sub tv-gate ${r.swTag.startsWith("Release") ? "positive" : "negative"}`}><b>{r.swTag}</b></span>}{!demo && chg22(r) && <span className="entry-sub" title="22 Dec: the new Golden Grid switch that changed this trade (paper = the switch is off, what it would do; 1 lot, before cost)">{chg22(r)}</span>}{r.trend && <span className={`entry-sub ${r.trend === "with" ? "positive" : "negative"}`}>{r.trend === "with" ? "With trend" : "Against trend"}</span>}{r.market && <span className="entry-sub">{r.market}</span>}
            {r.pot && <span className={`entry-sub tv-pot tv-pot-${r.pot.toLowerCase()}`}>{r.pot === "P1" ? "P1 · with trend" : r.pot === "P2" ? "P2 · fade weak trend" : r.pot === "P3" ? "P3 · exhaustion fade" : r.pot === "P4" ? "P4 · weak trend" : `Pot ${r.pot}`}</span>}{r.gate && <span className="entry-sub tv-gate">{r.gate}</span>}</td>
          <td className="tv-levels">{r.levels.filter(([, v]) => v).map(([k, v, on]) => <span key={k} className={`entry-sub ${on ? "tv-lvl-on" : k.startsWith("SL") || k.startsWith("Stop") || k === "Zone SL" ? "negative" : ""}`}>{on ? "✓ " : ""}{k} {v}</span>)}</td>
          <td className={`tv-tps ${r.tps.length ? "positive" : ""}`}>{r.tps.length ? r.tps.map((p) => <span key={p} className="entry-sub">{p}</span>) : "—"}</td>
          <td><b className={cls(r.usd ?? 0)}>Run {money(lm(r.usd))}</b>{r.res !== "notraded" && !demo && <><span className={`entry-sub ${cls(r.strike ?? 0)}`}>Strike {money(lm(r.strike))}</span><span className={`entry-sub ${cls(r.split ?? 0)}`}>Split {money(lm(r.split))}</span>{r.guard != null && <span className={`entry-sub ${cls(r.guard)}`}>Guard {money(lm(r.guard))}</span>}</>}{!demo && r.selHow && <span className={`entry-sub ${cls(r.sel ?? 0)}`} title="15 Dec: Selected exit (paper, 0.1 lot)">Selected {r.sel != null ? money(lm(r.sel)) : "—"} ({r.selHow})</span>}{!demo && r.mapHow && r.rl?.inR && <span className={`entry-sub ${cls(r.map ?? 0)}`} title="15 Dec: Golden Map (display only, 0.1 lot, before cost)">Golden Map {money(lm(r.map))} · {r.mapHow}</span>}<span className="entry-sub" style={{ whiteSpace: "normal", minWidth: 150 }}>{r.exit || "—"}</span>{r.exitSub.map((x, k) => <span key={k} className="entry-sub">{x}</span>)}</td>
          {!demo && <><td>{r.mapHow ? <><b>{r.mapHow.split(" (")[0]}</b>{r.mapHow.includes(" (") && <span className="entry-sub">{r.mapHow.slice(r.mapHow.indexOf(" (") + 2, -1)}</span>}</> : r.mx ? <b>{r.mx.used}</b> : "—"}
            {r.mx && <span className="entry-sub" title="16 Dec: the exit point of the exit the Golden Map chose (Run without a Golden Map choice)">Exit point ({r.mx.used.split(" (")[0]}): {pktText(r.mx.t)}{r.mx.px != null ? ` · ${r.mx.px}` : " · price not in the script data"}{r.mx.fix ? ` · ${r.mx.used.startsWith("Strike") ? TP1_FIX_NOTE : "time recalculated on 1-minute candles"}` : ""}{r.mx.late ? ` · ${RUN_LATE_NOTE}` : ""}</span>}
            {r.f4 && (r.f4.x13 || r.f4.hit.length > 0) && <span className={`entry-sub tv-gate ${r.f4.hit.length ? "negative" : "positive"}`} title="17 Dec four switches"><b>{r.f4.hit.length ? `SKIP: ${r.f4.hit.join(" + ")}` : "aligned x1.3"}</b>{r.f4.hit.includes("Pause: move stalled") && r.f4.move != null ? ` · move ${r.f4.move.toFixed(2)} ATR · ${r.f4.mins != null ? r.f4.mins.toFixed(1) : "—"} min since the day's ${r.side.toLowerCase() === "buy" ? "high" : "low"}` : ""}{r.f4.x13 && !r.f4.hit.length ? ` · lot ${lotOf(r).toFixed(2)} (was ${lotBase(r).toFixed(2)})` : ""}</span>}
            {r.f4?.tide && <span className="entry-sub" title="switch 6: the four signs at the entry (on the trade's side = yes)">Tide {r.f4.tide.n} · daily trend {r.f4.tide.daily == null ? "—" : r.f4.tide.daily ? "yes" : "no"} · day run {r.f4.tide.dayRun == null ? "—" : r.f4.tide.dayRun ? "yes" : "no"}{r.f4.tide.run != null ? ` (${r.f4.tide.run >= 0 ? "+" : ""}${r.f4.tide.run.toFixed(2)} ATR)` : ""} · H1 {r.f4.tide.h1 == null ? "—" : r.f4.tide.h1 ? "yes" : "no"} · M15 {r.f4.tide.m15 == null ? "—" : r.f4.tide.m15 ? "yes" : "no"}{r.rl?.inR && r.f4.tide.n === 4 ? (r.f4.x113 ? ` · lot x1.13: ${lotOf(r).toFixed(2)}` : " · would get lot x1.13 (switch 6b off)") : ""}</span>}
            {r.f4 && r.f4.pre && r.rl?.inR && r.f4.would.length > 0 && <span className="entry-sub" title="a switch that is off: this trade is still taken; its paper figure is in the switches table">Would skip (switch off): {r.f4.would.join(" + ")}</span>}
            {r.f4?.fedClose != null && <span className="entry-sub negative" title="switch 5a safety close">closed before Fed: {isoT(new Date(r.f4.fedClose - 10 * 60000).toISOString()).slice(0, 16).replace("T", " ")} UTC (10 minutes before the decision)</span>}
            {zlOn && r.zl && <span className="entry-sub" title="16 Dec addendum: Reclaim lot by zone size">Stop {r.zl.dist.toFixed(2)} USD · zone-size lot {r.zl.lot.toFixed(2)} · replaces lot used {r.zl.was}</span>}
            {r.rl && !r.rl.inR && r.rl.pl != null && <span className="entry-sub" title="Not taken: its paper results, 0.1 lot">Paper: Run {money(lm(r.rl.pl))} · Strike {money(lm(r.rl.sk))} · Split {money(lm(g.spAll(r)))}{r.play === 0 ? ` · Guard ${money(lm(r.rl.gd))}` : ""}</span>}</td>
            <td>{r.rl?.inR && r.map != null ? <><b className={cls(r.map)}>{money(lm(r.map))}</b><span className="entry-sub">after cost {money(lm(r.map - COST))}</span>{r.q && <span className="entry-sub" title={`hold a quarter: at the first target ${qLotOf(lotOf(r), r.q.bk).toFixed(2)} of the lot stayed, stop at the entry; the result holds it`}>quarter {qLotOf(lotOf(r), r.q.bk).toFixed(2)} {r.q.why === "open" ? "still held" : `out ${utc(new Date(r.q.m * 60000).toISOString())} at ${r.q.px.toFixed(2)}`}</span>}</> : r.map != null ? <span className="entry-sub">not taken · paper {money(lm(r.map))}</span> : "—"}</td></>}
          {!demo && <td>{dm.length ? dm.map((t) => <span key={t.id} className="entry-sub"><b className={cls(t.usd ?? 0)}>{t.result === "open" ? "Running" : money(t.usd)}</b> · {t.result.toUpperCase()}{t.pips != null ? ` · ${t.pips}p` : ""}</span>) : <span className="entry-sub">not traded</span>}</td>}
          <td>{r.moveFor ? <span className="entry-sub positive">{r.moveFor}</span> : null}{r.moveAgainst ? <span className="entry-sub negative">{r.moveAgainst}</span> : null}{!r.moveFor && !r.moveAgainst ? "—" : null}</td>
          <td>{r.other.map(([k, v]) => <span key={k} className="entry-sub">{k}: {typeof v === "number" ? <span className={cls(v)}>{usd(demo ? v : v * ONE_LOT)}</span> : v == null || v === "" ? "—" : v}</span>)}</td>
          <td style={{ whiteSpace: "normal", minWidth: 220 }}>{r.details.length ? r.details.map((x, k) => <span key={k} className="entry-sub">{x}</span>) : "—"}</td></tr>; })}</tbody></table></div>
      {shown.length > PAGE && <div className="pagination">
        <button type="button" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>← Previous</button>
        <span>Page {Math.min(page, pages - 1) + 1} of {pages} · rows {Math.min(page, pages - 1) * PAGE + 1}–{Math.min(shown.length, (Math.min(page, pages - 1) + 1) * PAGE)} of {shown.length}</span>
        <button type="button" disabled={page >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>Next →</button>
      </div>}
    </section>

    <section className="table-card">
      <div className="table-title"><h2>Every chart · {SRC}</h2><span className="tv-title-right">{demo ? "" : "with the skips on · "}Golden Run / Strike / Split · trades · win rate ({demo ? "1 lot" : "0.1 lot"})</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Chart</th>{tfTable.ps.map((i) => <th key={i}>{PLAYS[i]}</th>)}</tr></thead>
        <tbody>{tfTable.rows.length === 0 ? <tr><td className="empty" colSpan={1 + tfTable.ps.length}>{loading ? "Loading…" : "No results for these filters yet."}</td></tr> : <>
          {tfTable.rows.map((r) => <tr key={r.tf}><td><b>{tfLabel(r.tf)}</b></td>{r.cells.map((c, k) => <td key={k}>{c.closed ? <><b className={cls(c.usd)}>Run {usd(c.usd)}</b>{c.hasTargets && <><span className={`entry-sub ${cls(c.strike)}`}>Strike {usd(c.strike)}</span><span className={`entry-sub ${cls(c.split)}`}>Split {usd(c.split)}</span></>}{c.gN > 0 && <span className={`entry-sub ${cls(c.guard)}`}>Guard {usd(c.guard)} ({c.gN})</span>}<span className="entry-sub">{c.closed} trades · {pct(c.wins, c.closed)} wins{c.skipped ? ` · ${c.skipped} not ${demo ? "traded" : "taken"}` : ""}</span></> : c.skipped ? <span className="entry-sub">{c.skipped} not {demo ? "traded" : "taken"}</span> : "—"}</td>)}</tr>)}
          <tr><td><b>Total</b></td>{tfTable.total.map((c, k) => <td key={k}><b className={cls(c.usd)}>{c.closed ? `Run ${usd(c.usd)}` : "—"}</b>{c.hasTargets && <><span className={`entry-sub ${cls(c.strike)}`}>Strike {usd(c.strike)}</span><span className={`entry-sub ${cls(c.split)}`}>Split {usd(c.split)}</span></>}{c.gN > 0 && <span className={`entry-sub ${cls(c.guard)}`}>Guard {usd(c.guard)} ({c.gN})</span>}<span className="entry-sub">{c.closed} trades · {pct(c.wins, c.closed)} wins{c.skipped ? ` · ${c.skipped} not ${demo ? "traded" : "taken"}` : ""}</span></td>)}</tr></>}</tbody></table></div>
    </section>


    {!demo && !loading && <section className="table-card">
      <div className="table-title"><h2>Win rate by group · label</h2><span className="tv-title-right">trades taken with the rules since 2 Nov, closed before {pktText(new Date(lab.cut).toISOString())} (17:00 New York) · a win = above $17 cost · under 30 trades: count only · inside = touch 05:00-18:00 PKT</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr>{lab.groups.map(([k]) => <th key={k}>{k}</th>)}</tr></thead>
        <tbody><tr>{lab.groups.map(([k, v]) => <td key={k}><b>{v}</b>{k === "Bounce TOP inside" && <span className="entry-sub">recommended lot 1.5 (paper)</span>}</td>)}</tr></tbody></table></div>
    </section>}

    {!demo && !loading && <section className="table-card">
      <div className="table-title"><h2>Rules · script</h2><span className="tv-title-right">a rule marks YES = not taken (the moving day: taken) · 0.1 lot, before cost · this week = New York week of {thisWeek}</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Rule</th><th>Strategy</th><th>On from (UTC)</th><th>This week: trades</th><th>This week: made / would have made</th><th>All time: trades</th><th>All time: made / would have made</th></tr></thead>
        <tbody>{RULE_GROUPS.flatMap(([grp, rs]) => [<tr key={grp}><td colSpan={7}><b>{grp}</b></td></tr>,
          ...rulesTable.filter((r) => rs.includes(r.rule) && (sw || !NEW_SWITCHES.has(r.rule))).map((r) => <tr key={r.rule}><td><b>{RULE_LABEL[r.rule] ?? r.rule}</b><span className="entry-sub">{RULE_INFO[r.rule][1]}</span></td><td>{RULE_INFO[r.rule][0]}</td><td style={{ whiteSpace: "normal", minWidth: 180 }}>{RULE_INFO[r.rule][2]}</td>
          <td>{r.wkN}</td><td className={cls(r.wkUsd)}>{r.wkN ? usd(r.wkUsd) : "—"}</td><td>{r.n}</td><td className={cls(r.usd)}>{r.n ? usd(r.usd) : "—"}{r.n > 0 && <span className="entry-sub" title="17 Dec: the same rows with the Golden Map result, 1 lot">Golden Map {usd(r.map)}</span>}</td></tr>)])}
          {zlOn && zlStat && <><tr><td colSpan={7}><b>Lot</b></td></tr>
          <tr><td><b>Reclaim lot by zone size</b><span className="entry-sub">every Reclaim taken at {ZL_K} / stop distance (entry to stop, USD), never above {ZL_MAX}, rounded down to 0.01, in place of the lot used · result = Golden Map after $17 cost, zone-size lot minus lot used</span>
            <span className="entry-sub">All time: zone-size lot {usd(zlStat.zone)} · lot used {usd(zlStat.used)}</span></td><td>Reclaim</td><td style={{ whiteSpace: "normal", minWidth: 180 }}>demo accounts 4-7 (16 Dec addendum)</td>
            <td>{zlStat.wkN}</td><td className={cls(zlStat.wkDiff)}>{zlStat.wkN ? usd(zlStat.wkDiff) : "—"}</td><td>{zlStat.n}</td><td className={cls(zlStat.diff)}>{zlStat.n ? usd(zlStat.diff) : "—"}</td></tr></>}
          {c1On && c1Stat && <><tr><td colSpan={7}><b>Golden Map</b></td></tr>
          <tr><td><b>C1 trend day</b><span className="entry-sub">Reclaim M1-M6: the Golden Map&apos;s &quot;Strike (quiet day)&quot; becomes Run when the last closed H1 close is the day&apos;s extreme in the trade&apos;s direction (3+ H1 candles closed) and 1 x H1 ATR(14) or more beyond the day&apos;s open · result = Run minus Strike on the same trades, 0.1 lot</span>
            <span className="entry-sub">Won: this week {c1Stat.wkWon} of {c1Stat.wkN} · all time {c1Stat.won} of {c1Stat.n} · all time Run {usd(c1Stat.run)} · Strike {usd(c1Stat.strike)}</span></td><td>Reclaim</td><td style={{ whiteSpace: "normal", minWidth: 180 }}>all demo accounts that trade Reclaims (17 Dec)</td>
            <td>{c1Stat.wkN}</td><td className={cls(c1Stat.wkDiff)}>{c1Stat.wkN ? usd(c1Stat.wkDiff) : "—"}</td><td>{c1Stat.n}</td><td className={cls(c1Stat.diff)}>{c1Stat.n ? usd(c1Stat.diff) : "—"}</td></tr></>}</tbody></table></div>
    </section>}

    {!demo && <QuarterSwitch data={data} />}
    {!demo && <PartsCard data={data} ready={!loading} k={swKey} label={dayLabel} f={{ ...swF, days, dFrom, dTo, demo, loading: false, hl, ss, qt, qtP, sch, schP, schH, schO, bo2, af } as GoldenFilters} />}

    {!demo && <QuarterCard name="Golden Grid" k={String(data.readAt)} data={data} ready={!loading} forms={Q_FORMS} lots="the lot used"
      make={() => { const x = computeGolden(data, { days: "all", dFrom: "", dTo: "", tf: [], session: "all", side: "all", res: "all", strat: -1, demo: false, loading: false, ...gridSw(data), lp: null, qz: null }), P = qInPeriod(gridAcctTrades(x.shown, x.lotOf, x.lotLc)); return { P, T: sizeTrades(P, 1, 0, "none").T, line: (p) => acctLine(p, GRID_SPEC, "ladder", data.four) }; }}
      position={<>Every form on paper beside the page without a quarter; the form that is <b>on</b> is the one of the switch above.</>}
      note="A form on paper leaves the skips as they are without a quarter (what it changes in the Side stop is in the page and in the lines above). Worked out with the switch settings the demo account and the connector use, whatever is chosen on this page." />}

    {!demo && byDay.weeks.length > 0 && <section className="table-card">
      <div className="table-title"><h2>By week and trading day · script</h2><span className="tv-title-right">trading day to 17:00 New York (02:45 PKT flat) · 0.1 lot · cost $17 a lot</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Week of / day</th><th>Trades with the rules</th><th>With the rules (Run)</th><th>With the rules (Run), after cost</th><th>Golden Map</th><th>Golden Map, after cost</th><th>Trades without</th><th>Without the rules</th><th>Without, after cost</th></tr></thead>
        <tbody>{byDay.weeks.map(([w, o]) => <Fragment key={w}>
          <tr><td><b>Week of {w}</b></td><td>{o.n}</td><td className={cls(o.usd)}><b>{usd(o.usd)}</b></td><td className={cls(o.usd - COST * ONE_LOT * o.n)}>{usd(o.usd - COST * ONE_LOT * o.n)}</td><td className={cls(o.map)}><b>{usd(o.map)}</b></td><td className={cls(o.map - COST * ONE_LOT * o.mn)}>{usd(o.map - COST * ONE_LOT * o.mn)}</td><td>{o.rn}</td><td className={cls(o.rusd)}>{usd(o.rusd)}</td><td className={cls(o.rusd - COST * ONE_LOT * o.rn)}>{usd(o.rusd - COST * ONE_LOT * o.rn)}</td></tr>
          {byDay.days.filter(([d]) => nyWeekOf(d) === w).map(([d, x]) => <tr key={d}><td style={{ paddingLeft: 24 }}>{d}</td><td>{x.n}</td><td className={cls(x.usd)}>{usd(x.usd)}</td><td className={cls(x.usd - COST * ONE_LOT * x.n)}>{usd(x.usd - COST * ONE_LOT * x.n)}</td><td className={cls(x.map)}>{usd(x.map)}</td><td className={cls(x.map - COST * ONE_LOT * x.mn)}>{usd(x.map - COST * ONE_LOT * x.mn)}</td><td>{x.rn}</td><td className={cls(x.rusd)}>{usd(x.rusd)}</td><td className={cls(x.rusd - COST * ONE_LOT * x.rn)}>{usd(x.rusd - COST * ONE_LOT * x.rn)}</td></tr>)}
        </Fragment>)}</tbody></table></div>
    </section>}

    {!demo && (strat === 0 || strat < 0) && weeks.length > 0 && <section className="table-card">
      <div className="table-title"><h2>Golden Bounce from the script, by week</h2></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Week of</th><th>Zones</th><th>Golden Run</th><th>Golden Strike</th><th>Golden Split</th><th>Golden Guard (M1-M6 zones)</th><th>Golden Run on the same zones</th></tr></thead>
        <tbody>{weeks.map(([w, o]) => <tr key={w}><td>{w}</td><td>{o.n}</td><td className={cls(o.run)}><b>{usd(o.run)}</b></td><td className={cls(o.strike)}>{usd(o.strike)}</td><td className={cls(o.split)}>{usd(o.split)}</td><td className={o.gn ? cls(o.guard) : ""}>{o.gn ? `${usd(o.guard)} (${o.gn})` : "—"}</td><td className={o.gn ? cls(o.grun) : ""}>{o.gn ? usd(o.grun) : "—"}</td></tr>)}</tbody></table></div>
    </section>}

    {!demo && exitWeeks.weeks.length > 0 && <section className="table-card">
      <div className="table-title"><h2>Every exit by week · Selected exit</h2><span className="tv-title-right">{strat < 0 ? "all four plays" : PLAYS[strat]} · trades taken with the rules · paper, 0.1 lot, before cost · trading weeks</span></div>
      <p className="news-source">Selected exit (15 Dec, paper only): Rebound and Break Run; Reclaim M10–M15 Strike, other charts Run; Bounce M10+ Run, M1–M6 Strike after a quiet day (yesterday&apos;s trading-day range below 0.9 × the 20-day average, read at the restart), otherwise Guard. Strike / Split / Guard count only the trades that have them (number in brackets).</p>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Week of</th><th>Trades</th><th>Golden Run</th><th>Golden Strike</th><th>Golden Split</th><th>Golden Guard (M1-M6)</th><th>Selected exit</th></tr></thead>
        <tbody>{[...exitWeeks.weeks, ["Total", exitWeeks.total] as const].map(([w, o]) => <tr key={w}><td>{w === "Total" ? <b>Total</b> : w}</td><td>{o.n}</td><td className={cls(o.run)}>{usd(o.run)}</td><td className={cls(o.strike)}>{usd(o.strike)} ({o.sn})</td><td className={cls(o.split)}>{usd(o.split)} ({o.pn})</td><td className={o.gn ? cls(o.guard) : ""}>{o.gn ? `${usd(o.guard)} (${o.gn})` : "—"}</td><td className={cls(o.sel)}><b>{usd(o.sel)}</b> ({o.seln})</td></tr>)}</tbody></table></div>
    </section>}

    {!demo && fourTable.weeks.length > 0 && <section className="table-card">
      <div className="table-title"><h2>Switches 1-6 by week (17 Dec)</h2><span className="tv-title-right">{strat < 0 ? "all four plays" : PLAYS[strat]} · trades with the rules · Golden Map after $17 cost, at the lot used</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Week of</th>{fourTable.lines.map((l, k) => <th key={l}>{l} {fourTable.on[k] ? "(on)" : "(off: paper)"}</th>)}</tr></thead>
        <tbody>{[...fourTable.weeks, ["Total", fourTable.total] as const].map(([w, o]) => <tr key={w}><td>{w === "Total" ? <b>Total</b> : w}</td>
          {o.map((a, k) => <td key={k}><b className={cls(a.usd)}>{a.n ? usd(a.usd) : "—"}</b><span className="entry-sub">{a.n} {k === 1 ? "trades at x1.3" : k === 7 ? "trades at x1.13" : "skipped"}</span></td>)}</tr>)}</tbody></table></div>
      <p className="news-source">Switches 1, 3, 4: the trades they skip and what skipping them made (minus their Golden Map result after cost, at the lot they would have had). Switch 2: the aligned trades raised to x1.3 and what the extra lot made. Switch 5 (Fed rule): the trades it skips on top of switches 1-4. Switch 6a: the Reclaims at tide 0 it skips on top of switches 1-5; 6b: the tide 4 trades and what the extra x1.13 lot made. A trade skipped by two of switches 1-4 is counted in both lines. A switch that is off shows its paper figure.</p>
    </section>}

    {!demo && fourTable.days.length > 0 && <section className="table-card">
      <div className="table-title"><h2>New switches by day (22 Dec)</h2><span className="tv-title-right">{strat < 0 ? "all four plays" : PLAYS[strat]} · what each line changed (or would, paper) · Golden Map after $17 cost, at the lot used</span></div>
      <div className="table-wrap"><table className="entries-table"><thead><tr><th>Trading day</th>{fourTable.lines.slice(19).map((l, k) => <th key={l}>{l} {fourTable.on[k + 19] ? "(on)" : "(off: paper)"}</th>)}</tr></thead>
        <tbody>{[["Total", fourTable.total] as const, ...fourTable.days.filter(([, o]) => o.slice(19).some((a) => a.n))].map(([w, o]) => <tr key={w}><td>{w === "Total" ? <b>Total</b> : dayName(w)}</td>
          {o.slice(19).map((a, k) => <td key={k}><b className={cls(a.usd)}>{a.n ? usd(a.usd) : "—"}</b>{a.n ? <span className="entry-sub">{a.n} {k + 19 === 30 || k + 19 === 31 ? "skipped" : `changed (${a.won} better / ${a.lost} worse)`}</span> : null}</td>)}</tr>)}</tbody></table></div>
      <p className="news-source">Quiet-day lines: the new Golden Map label minus the old, at the lot. Second close and Bounce target: the new exit minus today&apos;s, worked out on the 1-minute candles (a trade whose replay does not give today&apos;s result is kept as it is). W and NA 11: the trades they skip (their result, sign turned: a loss skipped = saved). Q1a at tide 4 is part of the Q1a line. Only days where a line changed something are listed.</p>
    </section>}

    {!demo && goldenMap.total.n > 0 && <section className="table-card">
      <div className="table-title"><h2>Golden Map against Run</h2><span className="tv-title-right">{strat < 0 ? "all four plays" : PLAYS[strat]} · display only · trades taken with the rules · after the $17 cost · trading weeks</span></div>
      <p className="news-source">Golden Map (15 Dec, display only: the bots keep their exits). {MAP_RULE} Quiet day: yesterday&apos;s trading-day range below 0.9 × the average of the 20 closed trading days up to yesterday. Lot used = the Move-score lot (1, 1.5 or 2); $17 cost a lot.</p>
      {([["Week of", [...goldenMap.weeks, ["Total", goldenMap.total], ["Total without the moving-day trades", goldenMap.noMd]]], ["Play", goldenMap.plays], ["Chart", goldenMap.charts]] as [string, [string, typeof goldenMap.total][]][]).map(([h, list]) =>
        <div key={h} className="table-wrap"><table className="entries-table"><thead><tr><th>{h}</th><th>Trades</th><th>Run, 0.1 lot</th><th>Golden Map, 0.1 lot</th><th>Difference</th><th>Run, lot used</th><th>Golden Map, lot used</th><th>Difference</th>{h === "Week of" && <><th>Worst drawdown</th><th>Worst day</th></>}</tr></thead>
          <tbody>{list.map(([k, o]) => <tr key={k}><td>{k.startsWith("Total") ? <b>{k}</b> : k}</td><td>{o.n}</td><td className={cls(o.run1)}>{usd(o.run1)}</td><td className={cls(o.map1)}><b>{usd(o.map1)}</b></td><td className={cls(o.map1 - o.run1)}>{usd(o.map1 - o.run1)}</td><td className={cls(o.runL)}>{usd(o.runL)}</td><td className={cls(o.mapL)}><b>{usd(o.mapL)}</b></td><td className={cls(o.mapL - o.runL)}>{usd(o.mapL - o.runL)}</td>{h === "Week of" && (() => { const x = k === "Total" ? ddAll : k.startsWith("Total") ? null : ddWeeks.get(k); return x && x.n ? <><td className={cls(x.dd.usd)} title={x.dd.peak ? `peak ${ddTime(x.dd.peak)} → bottom ${ddTime(x.dd.bottom)} UTC` : ""}>{usd(x.dd.usd)}</td><td className={x.lowDay ? cls(x.lowDay.usd) : ""}>{x.lowDay ? `${x.lowDay.usd > 0 ? "+" : ""}${usd(x.lowDay.usd)} (${x.lowDay.day})` : "—"}</td></> : <><td>—</td><td>—</td></>; })()}</tr>)}</tbody></table></div>)}
      <p className="news-source">Exit the map chose: {goldenMap.how.map(([k, n]) => `${k} ${n}`).join(" · ")}</p>
    </section>}
  </main></LotsCtx.Provider>;
}
