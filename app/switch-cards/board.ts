// 23 Dec open list, A1-A2: the switches of each product in the board's layout after the clean-up (list.ts LAYOUT: the merged
// pairs as one switch with their other settings as paper lines, the quiet-day lines and the four lot switches each one card,
// "Off, on paper" folded at the bottom), with each line's state on Golden Grid, Golden Signals and Golden Harvest, and the
// Golden Signals M15 filter (a Golden Signals list switch). For the dashboard card "The switches of each product" and the
// connector's product_switches tool (the same rows).
import { GRID_BASE_LOT } from "../golden-demos/engine";
import { HV_LOTS } from "../golden-demos/planner";
import { M15_DEFAULT } from "../golden-signals/signals";
import { nextSet, posText, setOf, type QSw } from "../golden-demos/quarter-switch";
import type { SwChange } from "../golden-demos/switch-log";
import { tradingDayOf } from "../trading-day";
import { CARD_FAMILIES, LAYOUT, PP_SW, notUsed, lineOn, paperOf, swOf, type CardProduct, type Line } from "./list";

export type BoardState = "on" | "off" | "paper" | "not used";
export type BoardLine = { k: string; label: string; parts: string[]; paper: string[]; state: Record<CardProduct, BoardState>; note?: Partial<Record<CardProduct, string>> };
export type BoardCard = { title?: string; lines: BoardLine[] };
export type BoardFam = { fam: string; what: string; fold: boolean; cards: BoardCard[] };
export const BOARD_PRODUCTS: CardProduct[] = ["grid", "signals", "harvest"];

const SW_LABEL = new Map(CARD_FAMILIES.flatMap(([, , l]) => l.map((s) => [s.k, s.label] as const)));
export const LOT_WHAT = `size only · base lot: Golden Grid ${GRID_BASE_LOT} · Golden Harvest its own lot plan (${HV_LOTS.gate} a Golden Grid trade) · Golden Signals the tier lots (not used there)`;

export function board(gridSw: Record<string, boolean> = {}, qsw?: QSw, own?: SwChange[]): BoardFam[] {
  const F: Record<CardProduct, object> = { grid: swOf("grid", gridSw, own), signals: swOf("signals", {}, own), harvest: swOf("harvest", {}, own) };
  const st = (p: CardProduct, l: Line): BoardState => (notUsed(p, l.k) ? "not used" : paperOf(F[p], l.k) || (PP_SW.has(l.k) && !lineOn(F[p], l)) ? "paper" : lineOn(F[p], l) ? "on" : "off");
  const line = (l: Line): BoardLine => ({ k: l.k, label: l.label, parts: l.merge ? [...l.merge.main, ...l.merge.cond].map((k) => SW_LABEL.get(k) ?? k) : [], paper: l.merge ? l.merge.paper.map(([lab]) => lab) : [],
    state: { grid: st("grid", l), signals: st("signals", l), harvest: st("harvest", l) } });
  const fams: BoardFam[] = LAYOUT.map((fm) => ({ fam: fm.fam, what: fm.fam === "c) Lot switches" ? LOT_WHAT : fm.what, fold: !!fm.fold, cards: fm.cards.map((c) => ({ title: c.title, lines: c.lines.map(line) })) }));
  // the Golden Signals M15 filter: a switch of the lists (Wide tier), not of the Golden Grid rows
  const tests = [M15_DEFAULT.rny ? null : "Reclaim New York", M15_DEFAULT.bm5 ? null : "Break M5"].filter(Boolean).join(" and ");
  const m15: BoardLine = { k: "m15", label: "Signals M15 filter", parts: [], paper: tests ? [`${tests} tests with the filter (paper)`] : [],
    state: { grid: "not used", signals: M15_DEFAULT.wide ? "on" : "off", harvest: "not used" },
    note: { grid: "a Golden Signals list switch", signals: `on for the Wide tier${tests ? `; ${tests} on paper` : ""}`, harvest: "Harvest keeps every signal" } };
  // 28 Dec note, part 2: hold a quarter (kept on the server, a change counts from the next trading day)
  const day = tradingDayOf(Date.now()), l = qsw?.grid ?? [], now = setOf(l, day), next = nextSet(l, day), on = !!now && now.pos !== "off";
  const quarter: BoardLine = { k: "quarter", label: "Hold a quarter", parts: [], paper: ["6 hours without the Day guard, by the clock alone, day's end, running day"],
    state: { grid: on ? "on" : next && next.pos !== "off" ? "paper" : "off", signals: "paper", harvest: "paper" },
    note: { grid: `${on ? posText(now) : "off today"}${next ? `; from trading day ${next.from}: ${posText(next)}` : ""}`, signals: "6 hours by the clock, on paper", harvest: "on paper for now" } };
  const i = fams.findIndex((f) => f.fold);
  fams.splice(i < 0 ? fams.length : i, 0, { fam: "Golden Signals list", what: "acts on the signal lists only", fold: false, cards: [{ lines: [m15] }] }, { fam: "Exit after the first target", what: "a quarter of the lot stays, its stop at the entry (Golden Grid page, Hold a quarter)", fold: false, cards: [{ lines: [quarter] }] });
  return fams;
}
export const boardLines = (b: BoardFam[]) => b.flatMap((f) => f.cards.flatMap((c) => c.lines));
