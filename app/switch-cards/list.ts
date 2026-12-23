// Kaiser 23 Dec note 6 (switch cards): every switch in the groups and order of the Golden Grid page's "Rules and switches" panel,
// with what kind it is (gate / lot / exit / data) and the line of the engine's switch table (FOUR_LINES) that says what it did.
import { GRID_SW } from "../golden-demos/engine";
import { ALL_FILTERS as SIG_SW } from "../golden-signals/report";
import { HV_SW } from "../golden-harvest/harvest";
import { isOn } from "../dashboard/switch-fams";

export type CardProduct = "grid" | "harvest" | "signals";
export type CardKind = "gate" | "lot" | "exit" | "data";
export type CardSw = { k: string; label: string; li: number | null; kind: CardKind };
const G = (kind: CardKind, l: [string, string, number | null][]): CardSw[] => l.map(([k, label, li]) => ({ k, label, li, kind }));
export const CARD_FAMILIES: [string, string, CardSw[]][] = [
  ["Gate", "the entry filter", G("gate", [["v1", "Golden Flow V1 (Reclaim)", null], ["sw", "New switches B / C / D / E", null], ["s1", "1 · No Reclaim H1-H4", 0], ["nyr", "NY first hour release", 16],
    ["wsw", "W · No Reclaim against the daily trend 05:45-06:15 PKT", 30], ["na11", "NA 11 · No new trade at tide 4 while the side is $11 against", 31]])],
  ["a) Dot switches", "the market condition", G("gate", [["dtp", "Double turn pause", 13], ["s3", "3 · Pause after a stalled move", 2], ["s6a", "6a · No Reclaim at tide 0", 6],
    ["s6c", "6c · 6a only when the day ran 2 ATR against", 8], ["t4r", "Tide 4 release", 9], ["c1", "C1 trend day (Reclaim M1-M6)", null], ["bba", "Bull→Bear Asia only", 15], ["q1", "Q1 Quiet day holds Strike", 12]])],
  ["b) Event switches", "the calendar and the sessions", G("gate", [["s5a", "5a · Fed day New York", 4], ["s5b", "5b · Day after Fed", 5], ["s4", "4 · No Rebound 06:00 PKT", 3],
    ["v1s", "V1 Shanghai volume", 10], ["nyl", "New York lock", 38], ["n1", "N1 New York lock", 11], ["gbl", "Give-back lock", 14]])],
  ["c) Lot switches", "size only", G("lot", [["s2", "2 · Lot x1.3 aligned", 1], ["s6b", "6b · Tide 4 lot x1.13", 7], ["zl", "Reclaim lot by zone size", null], ["b24", "Bounce with the 24-hour move (on trial)", 18]])],
  ["Data", "rows rebuilt by the website", G("data", [["d2", "D2 · 14 M1 Bounce zones 9-13 Nov (rebuilt)", null]])],
  ["Quiet-day lines", "the Golden Map label", G("exit", [["qa", "Q1a · Reclaim Run to Strike after the trigger", 19], ["qa4", "Q1a at tide 4", 20], ["qb", "Q1b · Break Run to Strike after the trigger", 21],
    ["qc", "Q1c · Reclaim M20 / M30 Run to Strike after the trigger", 22], ["qd", "Q1d · Reclaim Strike to Run at tide 4, 04:00-12:59 UTC", 23], ["qe", "Q1e · Weak H1 ADX, day against: Run to Strike before the trigger", 24]])],
  ["Exit", "Golden Map, with its exit switch", G("exit", [["sc", "Second close (M5-close stop)", 25], ["sc15", "Second close · the $15 line (first stop close)", null], ["scF", "Second close · further against", 26],
    ["bt", "Bounce target at tide 4", 27], ["rt", "Reclaim target at tide 4", 35], ["btL", "Bounce target · the $7 lock", null], ["rtc", "Rebound two-close stop", 42], ["md", "Move-day targets", 43],
    ["gm", "Good-morning Bounces", 44], ["a1s", "Rebound 3-zone target", 17]])],
];
export const CARD_KEYS = CARD_FAMILIES.flatMap(([, , l]) => l.map((s) => s.k));
// the switches that act on the lot only: not used on the signals (each signal has its tier lot)
export const LOT_KEYS = new Set(CARD_FAMILIES.flatMap(([, , l]) => l.filter((s) => s.kind === "lot").map((s) => s.k)));

export const PRODUCT_NAME: Record<CardProduct, string> = { grid: "Golden Grid", harvest: "Golden Harvest", signals: "Golden Signals" };
// the switches of each product as it runs (its own board / the lists' fixed set)
export const PRODUCT_SW: Record<CardProduct, Record<string, unknown>> = { grid: GRID_SW as unknown as Record<string, unknown>, harvest: HV_SW, signals: SIG_SW as unknown as Record<string, unknown> };
// the switches of a product with the what-if changes on top
export const swOf = (p: CardProduct, chg: Record<string, boolean> = {}) => ({ ...PRODUCT_SW[p], ...chg });
export const onOf = (f: object, k: string) => isOn(f, k);
// "paper": off, but worked out and shown (Move-day targets / Good-morning Bounces with their paper switch)
export const paperOf = (f: object, k: string) => (k === "md" || k === "gm") && !isOn(f, k) && (f as Record<string, unknown>)[`${k}P`] === true;
// the filters a switch flip uses: the switch the other way (a paper switch turned on is simply on)
export const flipOf = (f: Record<string, unknown>, k: string) => ({ ...f, [k]: !isOn(f, k) });
