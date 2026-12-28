// 24 Dec (demo accounts): the text /api/demo-feed sends a demo account EA (format in app/api/demo-feed/route.ts)
import { DEFAULT_FILTERS, closedOf, gridOf, openOf, planProds, productOf, type Product } from "./model";
import { tradingDayOf, tradingDayStart } from "../trading-day";
import { addSeen } from "../golden-demos/seen";
import { waitRows, type Waits } from "../golden-demos/waiting";
import { addKm, type GoldenData, type LiveBar, type Row } from "../golden-demos/engine";
import type { AcctMode } from "../golden-demos/acct-lines";

const f2 = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? "" : v.toFixed(d));
const clean = (s: string) => s.replace(/[|\n\r]/g, " ");
const sd = (dir: number) => (dir === 1 ? "b" : "s");

// the part of the lot closed at the target and that target, as the page's Golden Map exit works
function targetOf(r: Row, t1: number | null): [number, number | null] {
  if (r.play === 4) return [0, null];
  if (r.play === 2 && r.a1?.on) return [1, t1];
  const h = r.mapHow ?? "";
  if (h.startsWith("Strike")) return [1, t1];
  if (h.startsWith("Guard")) return [0.3, t1];
  return [0.5, t1];
}

// 28 Dec (faster): the same data with only the rows from RECENT_DAYS days before the start day on. A trade of the start day or later
// needs no older row (the candles stay whole), and the old ones took nine tenths of the time: checked against every row since October
// (4 products, start days 30 Nov to 28 Dec: the same text), and checked again on the server while it runs (scripts/demo-feed.ts)
export const RECENT_DAYS = 7;
export function recentRows(data: GoldenData, from: string, days = RECENT_DAYS): GoldenData {
  const a = tradingDayStart(from) - days * 86400000, on = (t: string) => !(Date.parse(t) < a);
  return { ...data, script: data.script.filter((x) => on(x.touch)), skipped: data.skipped.filter((x) => on(x.touch)), brk: data.brk.filter((x) => on(x.t)),
    rr: { ...data.rr, rb: data.rr.rb.filter((x) => on(x.trig)), rc: data.rr.rc.filter((x) => on(x.trig)) } };
}

export function demoFeedText(data: GoldenData, live: LiveBar[], product: Product, from: string, mode: AcctMode): string {
  const grid = gridOf(data, false), p0 = productOf(product, data, grid, false);
  const a = tradingDayStart(from), b = Date.now() + 2 * 86400000;
  const p = planProds({ [product]: p0 }, data, mode, a, b, {}, false)[product]!;
  const f = { ...DEFAULT_FILTERS, product };
  const bk = openOf(p, f, live), L = p.plan?.line;
  const out: string[] = [`H|1|${Date.now()}|${clean(data.readAt ?? "")}|${bk.pxT ? Date.parse(bk.pxT) : ""}|${f2(bk.px, 3)}|${product}|${mode}|${from}|${L?.n ?? 0}|${f2(L?.profit)}|${L?.fNow ?? ""}`];
  for (const x of bk.rows) {
    const r = x.r, t0 = Date.parse(r.rl?.t0 ?? r.t); if (!(t0 >= a)) continue;
    const [part, tp] = targetOf(r, x.t1);
    out.push(["O", clean(r.tk ?? r.key), sd(x.dir), f2(x.lot), f2(x.e, 3), f2(x.stopMin ?? x.stop, 3), f2(tp, 3), String(part), x.hit ? "1" : "0", f2(x.openLot), String(t0), String(r.play), clean(r.tf)].join("|"));
  }
  for (const c of closedOf(p, f, a, b)) {
    const r = c.r, e = Number(r.entry), px = r.mx?.px ?? (r.play === 4 && r.map != null && Number.isFinite(e) ? e + (c.dir * r.map) / 100 : null);
    out.push(["C", clean(r.tk ?? r.key), sd(c.dir), f2(c.lot), String(c.t0), f2(Number.isFinite(e) ? e : null, 3), String(c.x), f2(px, 3), f2(c.v)].join("|"));
  }
  if (L) {
    for (const x of L.refused) out.push(["S", clean(x.t.key), sd(x.t.dir), String(x.t.s0 * 60000), "7% side limit"].join("|"));
    for (const t of L.noStop) out.push(["S", clean(t.key), sd(t.dir), String(t.s0 * 60000), "no stop"].join("|"));
    for (const t of L.stopped) out.push(["S", clean(t.key), sd(t.dir), String(t.s0 * 60000), "Account stop"].join("|"));
  }
  out.push("E|end");
  return out.join("\n") + "\n";
}

// 28 Dec (waiting orders, on PAPER; scripts/demo-feed.ts "wait"): the levels near the price as the page would take them now, each with
// its lot, stop and target ("wait"), or why the line refuses it. A level the rules skip is not in the list
export type WaitLine = { key: string; st: string; play: number; tf: string; side: string; type: string; level: string; stop: string; lot: string; target: string; part: string };
export function waitList(data: GoldenData, w: Waits, product: Product, from: string, mode: AcctMode): { px: number; near: number; list: WaitLine[]; have: Set<string> } {
  const rows = recentRows(data, from), now = Date.now(), have = new Set<string>([...rows.script, ...rows.skipped, ...rows.brk, ...rows.rr.rb, ...rows.rr.rc].map((x) => x.key));
  const o = waitRows(w, data.four, (k) => have.has(k), { dTrend: (data.quiet?.[tradingDayOf(now)] as { t?: number } | undefined)?.t }), list: WaitLine[] = [];
  if (!o.list.length) return { px: o.px, near: 0, list, have };
  // the nearest level counts first in the 7% side limit, and all of them after the trades already there
  addKm(o.km); addSeen(Object.fromEntries([...o.list].sort((a, b) => Math.abs(a.level - o.px) - Math.abs(b.level - o.px)).map((x, i) => [x.key, now + i])));
  const text = demoFeedText({ ...rows, script: [...rows.script, ...o.script], skipped: [...rows.skipped, ...o.skipped], brk: [...rows.brk, ...o.brk], rr: { ...rows.rr, rb: [...rows.rr.rb, ...o.rb], rc: [...rows.rr.rc, ...o.rc] } }, [], product, from, mode);
  const line = new Map(text.split("\n").filter((l) => /^[OS]\|/.test(l)).map((l) => [l.split("|")[1], l.split("|")]));
  for (const x of o.list) {
    const l = line.get(x.key.replace(/\|/g, " ")); if (!l) continue;
    const on = l[0] === "O";
    list.push({ key: x.key, st: on ? "wait" : l[4], play: x.play, tf: x.tf, side: x.dir === 1 ? "buy" : "sell", type: x.type, level: x.level.toFixed(3), stop: on ? l[5] : x.stop.toFixed(3), lot: on ? l[3] : "", target: on ? l[6] : "", part: on ? l[7] : "" });
  }
  return { px: o.px, near: o.list.length, list, have };
}
