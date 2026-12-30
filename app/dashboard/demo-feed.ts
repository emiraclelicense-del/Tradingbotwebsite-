// 24 Dec (demo accounts): the text /api/demo-feed sends a demo account EA (format in app/api/demo-feed/route.ts)
import { DEFAULT_FILTERS, closedOf, gridOf, openOf, planProds, productOf, type Product } from "./model";
import { tradingDayOf, tradingDayStart, tradingDayEnd } from "../trading-day";
import { qAt, qEnd, qLotOf } from "../golden-demos/quarter";
import { qzOf } from "../golden-demos/quarter-switch";
import { addSeen } from "../golden-demos/seen";
import { waitRows, type Waits } from "../golden-demos/waiting";
import { COST, addKm, emergencyOf, rowMapExitMs, type BookRow, type GoldenData, type LiveBar, type Row } from "../golden-demos/engine";
import type { AcctMode } from "../golden-demos/acct-lines";
import { boKey } from "../golden-breakout/breakout";

const f2 = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? "" : v.toFixed(d));
const clean = (s: string) => s.replace(/[|\n\r]/g, " ");
const sd = (dir: number) => (dir === 1 ? "b" : "s");

// the part of the lot closed at the target and that target, as the page's Golden Map exit works
export function targetOf(r: Row, t1: number | null): [number, number | null] {
  if (r.play === 4) return [0, null];
  if (r.play === 2 && r.a1?.on) return [1, t1];
  const h = r.mapHow ?? "";
  if (h.startsWith("Strike")) return [1, t1];
  if (h.startsWith("Guard")) return [0.3, t1];
  return [0.5, t1];
}

// 29 Dec: the stop that waits at the broker. A trade whose stop is the close of an M5 candle $10 against it is not out when that price is
// touched, only at its emergency stop $20 from the entry (Guard $15): the accounts had the $10 as a stop on touch, so a Bounce could be
// closed there while the page still held it (127 of 4,509 Grid trades since 26 Oct). The page's M5 close reaches them as a closed trade
const brokerStop = (x: BookRow): number | null => (x.m5 ? emergencyOf(x) : x.stopMin ?? x.stop);

// 29 Dec: a target waits at the broker $0.09 before the page's target (as the limit orders of the entries do: half the spread, the page's
// candles are mid prices). At the exact price the broker's bid / ask missed 14 of 114 targets the page had reached, 6 of them at 0.09: such
// a trade then left at market a minute later, about $1.40 worse
export const TARGET_BEFORE = 0.09;
const brokerTarget = (tp: number | null, dir: number) => (tp == null ? null : tp - dir * TARGET_BEFORE);

// 28 Dec (faster): the same data with only the rows from RECENT_DAYS days before the start day on. A trade of the start day or later
// needs no older row (the candles stay whole), and the old ones took nine tenths of the time: checked against every row since October
// (4 products, start days 30 Nov to 28 Dec: the same text), and checked again on the server while it runs (scripts/demo-feed.ts)
export const RECENT_DAYS = 7;
export function recentRows(data: GoldenData, from: string, days = RECENT_DAYS): GoldenData {
  const a = tradingDayStart(from) - days * 86400000, on = (t: string) => !(Date.parse(t) < a);
  return { ...data, qtOn: true, script: data.script.filter((x) => on(x.touch)), skipped: data.skipped.filter((x) => on(x.touch)), brk: data.brk.filter((x) => on(x.t)),
    rr: { ...data.rr, rb: data.rr.rb.filter((x) => on(x.trig)), rc: data.rr.rc.filter((x) => on(x.trig)) } };
}

// 30 Dec (speed): the rows for ONE past trading day: as recentRows, and without the rows of the days after the next one
export function dayRows(data: GoldenData, day: string): GoldenData {
  const d = recentRows(data, day), b = tradingDayEnd(day) + 86400000, on = (t: string) => !(Date.parse(t) >= b);
  return { ...d, script: d.script.filter((x) => on(x.touch)), skipped: d.skipped.filter((x) => on(x.touch)), brk: d.brk.filter((x) => on(x.t)), rr: { ...d.rr, rb: d.rr.rb.filter((x) => on(x.trig)), rc: d.rr.rc.filter((x) => on(x.trig)) } };
}

export function demoFeedText(data: GoldenData, live: LiveBar[], product: Product, from: string, mode: AcctMode): string {
  // 28 Dec note, part 2 (hold a quarter): each trading day with the position of the switch that was on that day
  const grid = gridOf(data, false, {}, null, "demo"), p0 = productOf(product, data, grid, false), now = Date.now();
  const a = tradingDayStart(from), b = now + 2 * 86400000;
  const p = planProds({ [product]: p0 }, data, mode, a, b, {}, false, "demo")[product]!;
  const f = { ...DEFAULT_FILTERS, product };
  const bk = openOf(p, f, live), L = p.plan?.line;
  const out: string[] = [`H|1|${now}|${clean(data.readAt ?? "")}|${bk.pxT ? Date.parse(bk.pxT) : ""}|${f2(bk.px, 3)}|${product}|${mode}|${from}|${L?.n ?? 0}|${f2(L?.profit)}|${L?.fNow ?? ""}`];
  const form = product === "grid" ? qzOf(data, "demo", now)?.form(tradingDayOf(now)) ?? null : null, keep = p.g.quarter?.now?.keep ? "1" : "0";
  const key = (r: Row) => clean(r.tk ?? r.key), Q: string[] = [];
  // 28 Dec: a signal is one trade of its minute (the higher chart first), so it is only known when that minute is over: M6 was the
  // signal at 11:03:18 and M12 at 11:03:26, and Golden Signals had already sold M6 (Golden Harvest at the signal's lot). A signal or a
  // test trade is given to the accounts once its entry minute has ended (and its rows had 3 seconds to arrive)
  // 29 Dec: a level that only waits (r.alone) is never given at a signal's lot: its minute is still to come. Its row carries the minute after
  // the newest candle, so with that candle some seconds late the minute looked over and Reclaim M6 stood in Harvest's list at 0.28
  // 29 Dec (EA v1.16, sets a lot to the page's): on Golden Harvest such a level waits with an order too, at the signal's lot. When another chart
  // is the signal of that minute, or the page does not take it, the account sets the lot or closes it as soon as the page has the minute
  const inMinute = (t: number) => now < (Math.floor(t / 60000) + 1) * 60000 + 3000, pickOf = (r: Row) => product === "signals" || (product === "harvest" && !["Grid", "Breakout"].includes(p0.tier.get(r.tk ?? r.key) ?? "Grid"));
  for (const x of bk.rows) {
    const r = x.r, t0 = Date.parse(r.rl?.t0 ?? r.t); if (!(t0 >= a) || ((r.alone ? product !== "harvest" : inMinute(t0)) && pickOf(r))) continue;
    // a quarter held: its stop is the entry, it leaves at `until` at the latest
    if (x.q) { const t1 = r.q!.t1, F = p.g.quarter ? qzOf(data, "demo", now)?.form(tradingDayOf(t1 * 60000)) : null, end = F ? qEnd(t1, F.clock) : null; Q.push(["Q", key(r), sd(x.dir), f2(x.lot), "H", f2(x.e, 3), String(t1 * 60000), end == null ? "" : String(end * 60000), String(t0), f2(x.e, 3)].join("|")); continue; }
    const [part, tp] = targetOf(r, x.t1), whole = x.whole ?? x.lot;
    out.push(["O", key(r), sd(x.dir), f2(whole), f2(x.e, 3), f2(brokerStop(x), 3), f2(brokerTarget(tp, x.dir), 3), String(part), x.hit ? "1" : "0", f2(x.openLot), String(t0), String(r.play), clean(r.tf)].join("|"));
    // before its first target: the quarter it would keep, and whether it would be kept if the target were reached now
    if (form && !x.hit && tp != null && part > 0 && r.play !== 2 && r.play !== 4) Q.push(["Q", key(r), sd(x.dir), f2(qLotOf(whole, part)), keep, "", "", "", String(t0), f2(x.e, 3)].join("|"));
  }
  for (const c of closedOf(p, f, a, b, false)) {
    const r = c.r, e = Number(r.entry), px = r.mx?.px ?? (r.play === 4 && r.map != null && Number.isFinite(e) ? e + (c.dir * r.map) / 100 : null), q = r.q && r.map0 != null ? qAt(r.q, e, c.dir, c.lot, COST) : null;
    // (with a quarter: this line is the rest without it, the quarter has a line of its own)
    out.push(["C", key(r), sd(c.dir), f2(c.lot), String(c.t0), f2(Number.isFinite(e) ? e : null, 3), String(q ? rowMapExitMs(r) : c.x), f2(px, 3), f2(q ? c.v - (q.made ?? 0) : c.v)].join("|"));
  }
  // the quarters that have closed (of closed trades, and of those whose rest still runs)
  for (const r of p.rows) {
    const t0 = Date.parse(r.rl?.t0 ?? r.t), e = Number(r.entry), lot = r.q ? p.lotOf(r) : 0, dir = r.side.toLowerCase() === "buy" ? 1 : -1; if (!r.q || !(lot > 0) || !(t0 >= a) || r.q.why === "open") continue;
    const q = qAt(r.q, e, dir, lot, COST); out.push(["R", key(r), sd(dir), f2(q.l), String(r.q.t1 * 60000), f2(e, 3), String(r.q.m * 60000), f2(r.q.px, 3), f2(q.made)].join("|"));
  }
  out.push(...Q);
  if (L) {
    for (const x of L.refused) out.push(["S", clean(x.t.key), sd(x.t.dir), String(x.t.s0 * 60000), "7% side limit"].join("|"));
    for (const t of L.noStop) out.push(["S", clean(t.key), sd(t.dir), String(t.s0 * 60000), "no stop"].join("|"));
    for (const t of L.stopped) out.push(["S", clean(t.key), sd(t.dir), String(t.s0 * 60000), "Account stop"].join("|"));
  }
  out.push("E|end");
  return out.join("\n") + "\n";
}

/** the keys (as the feed writes them) of every row the data holds, whatever the page decides about it */
export function rowKeys(data: GoldenData): Set<string> {
  const all = [...data.script, ...data.skipped, ...data.brk, ...data.rr.rb, ...data.rr.rc].map((x) => clean(x.key));
  return new Set([...all, ...(data.bo ?? []).map((c) => clean(boKey(c)))]);
}

// 30 Dec (team note: a missing row must never close a trade): an account closes what is no longer among the open trades. A trade that was
// open in the last text and is now in no line at all, and whose row is not in the data either, has lost its row (a read that failed, a row
// taken away): its line stays as it was, until its trading day is over, so the account holds it with its stop at the broker. A row that is
// there and no longer taken is the page's own decision and is followed as before
export function keepMissing(before: string, text: string, have: Set<string>, now: number): { text: string; kept: string[] } {
  if (!text.endsWith("E|end\n") || !before.endsWith("E|end\n")) return { text, kept: [] };
  const said = new Set(text.split("\n").filter((l) => /^[OCQRS]\|/.test(l)).map((l) => l.split("|")[1])), kept: string[] = [];
  const row = (k: string) => have.has(k) || have.has(k.split(" ").slice(0, 4).join(" "));
  for (const l of before.split("\n")) {
    const f = l.split("|"); if ((f[0] !== "O" && f[0] !== "Q") || said.has(f[1]) || row(f[1])) continue;
    if (f[0] === "Q" && f[4] === "H" ? Number(f[7]) > now : tradingDayOf(Number(f[0] === "O" ? f[10] : f[8])) === tradingDayOf(now)) kept.push(l);
  }
  return kept.length ? { text: `${text.slice(0, -6)}${kept.join("\n")}\nE|end\n`, kept } : { text, kept };
}

// 28 Dec (waiting orders, on PAPER; scripts/demo-feed.ts "wait"): the levels near the price as the page would take them now, each with
// its lot, stop and target ("wait"), or why the line refuses it. A level the rules skip is not in the list
export type WaitLine = { key: string; st: string; play: number; tf: string; side: string; type: string; level: string; stop: string; lot: string; target: string; part: string; q: string; keep: string };
export function waitList(data: GoldenData, w: Waits, product: Product, from: string, mode: AcctMode): { px: number; near: number; list: WaitLine[]; due: { key: string; until: number }[]; have: Set<string>; young: Set<string> } {
  const rows = recentRows(data, from), now = Date.now(), all = [...rows.script, ...rows.skipped, ...rows.brk, ...rows.rr.rb, ...rows.rr.rc], have = new Set<string>(all.map((x) => x.key));
  // 29 Dec: the rows whose entry minute is not over (+ 3 seconds): a signal's trade is not among the open trades yet (demoFeedText), so its row
  // being there does not mean that the rules skip it
  const utc = (s: string) => Date.parse(/Z$|\+00:?0?0?$/.test(s) ? s : `${s.replace(" ", "T")}Z`);
  const young = new Set<string>(all.filter((x) => { const y = x as { touch?: string; limits?: unknown; trig?: unknown; t?: string }, t = utc(String((y.limits ? y.touch : "") || (typeof y.trig === "string" ? y.trig : "") || y.t || y.touch || "").trim()); return now < (Math.floor(t / 60000) + 1) * 60000 + 3000; }).map((x) => x.key));
  const o = waitRows(w, data.four, (k) => have.has(k), { dTrend: (data.quiet?.[tradingDayOf(now)] as { t?: number } | undefined)?.t, dayOpen: data.d1?.[tradingDayOf(now)]?.[0] }), list: WaitLine[] = [];
  if (!o.list.length) return { px: o.px, near: 0, list, due: o.due, have, young };
  // the nearest level counts first in the 7% side limit, and all of them after the trades already there
  addKm(o.km); addSeen(Object.fromEntries([...o.list].sort((a, b) => Math.abs(a.level - o.px) - Math.abs(b.level - o.px)).map((x, i) => [x.key, now + i])));
  const text = demoFeedText({ ...rows, script: [...rows.script, ...o.script], skipped: [...rows.skipped, ...o.skipped], brk: [...rows.brk, ...o.brk], rr: { ...rows.rr, rb: [...rows.rr.rb, ...o.rb], rc: [...rows.rr.rc, ...o.rc] } }, [], product, from, mode);
  const line = new Map(text.split("\n").filter((l) => /^[OS]\|/.test(l)).map((l) => [l.split("|")[1], l.split("|")]));
  const quarter = new Map(text.split("\n").filter((l) => l.startsWith("Q|")).map((l) => [l.split("|")[1], l.split("|")]));
  // 29 Dec: a Rebound waits in two halves, also for the 3-zone target (the whole lot at one target): when its row comes the account sets
  // both halves as the page has it, the whole lot at that target, or one half at the first target and the other running
  for (const x of o.list) {
    const l = line.get(x.key.replace(/\|/g, " ")); if (!l) continue;
    const on = l[0] === "O", q = on ? quarter.get(l[1]) : undefined;
    list.push({ key: x.key, st: on ? "wait" : l[4], play: x.play, tf: x.tf, side: x.dir === 1 ? "buy" : "sell", type: x.type, level: x.level.toFixed(3), stop: on ? l[5] : x.stop.toFixed(3), lot: on ? l[3] : "", target: on ? l[6] : "", part: on ? (x.play === 2 ? "0.5" : l[7]) : "", q: q?.[3] ?? "", keep: q?.[4] ?? "" });
  }
  return { px: o.px, near: o.list.length, list, due: o.due, have, young };
}
