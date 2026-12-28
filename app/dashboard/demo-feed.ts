// 24 Dec (demo accounts): the text /api/demo-feed sends a demo account EA (format in app/api/demo-feed/route.ts)
import { DEFAULT_FILTERS, closedOf, gridOf, openOf, planProds, productOf, type Product } from "./model";
import { tradingDayStart } from "../trading-day";
import type { GoldenData, LiveBar, Row } from "../golden-demos/engine";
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

