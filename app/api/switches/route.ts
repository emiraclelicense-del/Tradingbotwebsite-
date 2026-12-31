// 30 Dec (team note, point 4): turning a card or a part of the short board on or off, only with a login named in switch-users.txt.
// POST {"p":"grid","card":"releases","on":false} or {"p":"grid","part":"sw","on":true}. 31 Dec: the pages work out
// every day since 26 October with it at once; the demo accounts follow it for new trades from this minute on (switch-log.ts). Every change
// is kept with its time.
// Hold a quarter goes into its own file and counts from the next trading day, as before.
import { canStoreSw, quarterSw, storeSw } from "../../quarter-store";
import { addChanges, canStoreChanges, switchChanges } from "../../switch-store";
import { changed, nextSet, setOf } from "../../golden-demos/quarter-switch";
import { type SwChange, type SwProduct } from "../../golden-demos/switch-log";
import { cardSet, PRODUCTS3, shortBoard, stateOf, type Set1 } from "../../switch-cards/short";
import { mayChange } from "../../switch-cards/server";
import { isOn } from "../../dashboard/switch-fams";
import { tradingDayOf } from "../../trading-day";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" }, no = (error: string, status = 400) => Response.json({ error }, { status, headers: H });

export async function POST(request: Request) {
  if (!mayChange(request)) return no("This login can not turn a switch on or off.", 401);
  let b: Record<string, unknown>; try { b = JSON.parse(await request.text()); } catch { return no("invalid JSON"); }
  const p = b.p as SwProduct, on = b.on; if (!PRODUCTS3.includes(p) || typeof on !== "boolean" || (typeof b.card === "string") === (typeof b.part === "string")) return no("p, on and one of card or part");
  if (!canStoreChanges() || !canStoreSw()) return no("the server has no folder to keep the switches in", 500);
  const own = switchChanges(), q = quarterSw(), B = shortBoard(p, own, q);
  // Hold a quarter: a change still to come counts as its position, so it can be taken back before it starts
  const nq = p === "grid" ? nextSet(q.grid, tradingDayOf(Date.now())) : null, is = (k: string, now: boolean) => (k === "quarter" && nq ? nq.pos !== "off" : now), already = (v: boolean) => no(`it is ${v ? "on" : "off"} already`, 409);
  let set: Set1, c: string | undefined, fix: string | undefined;
  if (typeof b.card === "string") { const x = B.cards.find((y) => y.k === b.card); if (!x) return no("no such card"); if (is(x.k, x.now) === on) return already(on); set = x.k === "quarter" ? { quarter: on } : cardSet(x, on, own, p); c = x.k; fix = on ? x.parts.find((y) => y.fix)?.fix : undefined; }
  else { const x = [...B.cards.flatMap((y) => y.parts), ...B.off].find((y) => y.k === b.part); if (!x) return no("no such switch"); if (is(x.k, x.now) === on) return already(on); set = on ? x.on : x.off; fix = on ? x.fix : undefined; }
  if (fix) return no(fix);
  const at = new Date(Math.floor(Date.now() / 60000) * 60000 + 60000).toISOString(), { quarter, ...sw } = set, f = stateOf(p, own, q), add: SwChange[] = Object.entries(sw).filter(([k, v]) => isOn(f, k) !== v).map(([k, v]) => ({ at, p, k, on: v, ...(c ? { c } : {}) }));
  try {
    if (quarter !== undefined && p === "grid") { const l = q.grid, was = [...l].reverse().find((x) => x.pos !== "off"), now = setOf(l, tradingDayOf(Date.now())); storeSw({ ...q, grid: changed(l, quarter ? { pos: was?.pos ?? "6h", g: was?.g ?? true, h: was?.h ?? true } : { pos: "off", g: now?.g ?? false, h: now?.h ?? false }) }); }
    if (quarter !== undefined && p === "grid") add.push({ at, p, k: "quarter", on: quarter, ...(c ? { c } : {}) });   // for the log
    if (add.length) addChanges(add);
  } catch { return no("the change could not be stored", 500); }
  return Response.json({ ok: true, at, changes: add.length }, { headers: H });
}
