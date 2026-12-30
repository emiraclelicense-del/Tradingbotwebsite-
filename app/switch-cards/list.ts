// 23 Dec note 6 (switch cards): every switch in the groups and order of the Golden Grid page's "Rules and switches" panel,
// with what kind it is (gate / lot / exit / data) and the line of the engine's switch table (FOUR_LINES) that says what it did.
import { GRID_SW, SWITCH_LOG, type SwitchLogRow } from "../golden-demos/engine";
import { nowSw, type SwChange } from "../golden-demos/switch-log";
import { ALL_FILTERS as SIG_SW } from "../golden-signals/report";
import { HV_SW } from "../golden-harvest/harvest";
import { isOn } from "../dashboard/switch-fams";

export type CardProduct = "grid" | "harvest" | "signals";
export type CardKind = "gate" | "lot" | "exit" | "data";
export type CardSw = { k: string; label: string; li: number | null; kind: CardKind };
const G = (kind: CardKind, l: [string, string, number | null][]): CardSw[] => l.map(([k, label, li]) => ({ k, label, li, kind }));
export const CARD_FAMILIES: [string, string, CardSw[]][] = [
  ["Gate", "the entry filter", G("gate", [["v1", "Golden Flow V1 (Reclaim)", null], ["sw", "New switches B / C / D / E", null], ["s1", "1 · No Reclaim H1-H4", 0], ["nyr", "NY first hour release", 16],
    ["wsw", "W · No Reclaim against the daily trend 05:45-06:15 PKT", 30], ["na11", "NA 11 · No new trade at tide 4 while the side is $11 against", 31],
    // 24 Dec (team, message 1): Golden Grid only, on paper
    ["qt", "Quiet Tide · H1 ADX under 20, tide 0-1, the other side open", 51]])],
  ["a) Dot switches", "the market condition", G("gate", [["dtp", "Double turn pause", 13], ["s3", "3 · Pause after a stalled move", 2], ["s6a", "6a · No Reclaim at tide 0", 6],
    ["s6c", "6c · 6a only when the day ran 2 ATR against", 8], ["t4r", "Tide 4 release", 9], ["c1", "C1 trend day (Reclaim M1-M6)", null], ["bba", "Bull→Bear Asia only", 15], ["mt", "Market turn", 55], ["rw", "Wait for the retracement", 56], ["q1", "Q1 Quiet day holds Strike", 12]])],
  ["b) Event switches", "the calendar and the sessions", G("gate", [["s5a", "5a · Fed day New York", 4], ["s5b", "5b · Day after Fed", 5], ["s4", "4 · No Rebound 06:00 PKT", 3],
    ["v1s", "V1 Shanghai volume", 10], ["nyl", "New York lock", 38], ["n1", "N1 New York lock", 11], ["gbl", "Give-back lock", 14],
    // 24 Dec (team, Part 3 B): Golden Grid only
    ["ss", "Side stop (a side's closed day at -$3,000 at 0.1)", 50],
    // 24 Dec (team, message 1): Golden Grid only, paper only (not booked yet)
    ["sch", "Second chance · a losing quiet-market trade entered again (paper)", 52]])],
  ["c) Lot switches", "size only", G("lot", [["s2", "2 · Lot x1.3 aligned", 1], ["s6b", "6b · Tide 4 lot x1.13", 7], ["zl", "Reclaim lot by zone size", null], ["b24", "Bounce with the 24-hour move (on trial)", 18],
    // 24 Dec (team, Part 3 A): Golden Grid and Golden Harvest
    ["hl", "Hour lots (x1.25 entered 01:00-10:59 New York, else x0.75)", 49],
    // 28 Dec setup (2A / 2B): Golden Grid and the Golden Grid trades of Golden Harvest
    ["bo2", "Two breakouts open (x1.25)", 53], ["af", "Afternoon lots (from 13:00 PKT x1.5 with the five readings, else x0.75)", 54]])],
  ["Data", "rows rebuilt by the website", G("data", [["d2", "D2 · 14 M1 Bounce zones 9-13 Nov (rebuilt)", null]])],
  ["Quiet-day lines", "the Golden Map label", G("exit", [["qa", "Q1a · Reclaim Run to Strike after the trigger", 19], ["qa4", "Q1a at tide 4", 20], ["qb", "Q1b · Break Run to Strike after the trigger", 21],
    ["qc", "Q1c · Reclaim M20 / M30 Run to Strike after the trigger", 22], ["qd", "Q1d · Reclaim Strike to Run at tide 4, 04:00-12:59 UTC", 23], ["qe", "Q1e · Weak H1 ADX, day against: Run to Strike before the trigger", 24]])],
  ["Exit", "Golden Map, with its exit switch", G("exit", [["sc", "Second close (M5-close stop)", 25], ["sc15", "Second close · the $15 line (first stop close)", null], ["scF", "Second close · further against", 26],
    ["bt", "Bounce target at tide 4", 27], ["rt", "Reclaim target at tide 4", 35], ["btL", "Bounce target · the $7 lock", null], ["rtc", "Rebound two-close stop", 42], ["md", "Move-day targets", 43],
    ["gm", "Good-morning Bounces", 44], ["a1s", "Rebound 3-zone target", 17]])],
  // 24 Dec new Harvest lot plan: Golden Harvest only (its own lots)
  ["Harvest lot plan", "Golden Harvest only", G("lot", [["hp1", "1 · Top signals at 0.25", null], ["hp2", "2 · Reclaim M5-M6 line at 0.3", null], ["hp3", "3 · Reclaim New York: no extra lot", null], ["hp4", "4 · A signal steers the lots for 120 minutes", null],
    // 28 Dec setup (4d / 4e)
    ["htop", "Top 0.33 from H1 ADX 20 (under 20 not taken)", null], ["hcw", "Core 05:00-08:59 PKT, Wide outside it", null]])],
  // 23 Dec paper lines (Golden Grid and Golden Harvest, on paper only; pp3 = the three together, a trade once)
  ["Paper lines", "on paper only, no trade changes", G("gate", [["t2", "T2 · Reclaim against the daily trend at tide 2", 45], ["rm", "RM · Rising market", 46], ["tg", "TG · Turn guard", 47], ["pp3", "All three together", 48]])],
];
// 31 Dec: the switch log with the changes kept on the server (switch-store.ts), the newest first
const LOG_WHERE = { grid: "Golden Grid", harvest: "Harvest", signals: "Golden Signals" } as const;
export const switchLog = (own: SwChange[] | undefined): SwitchLogRow[] => [...SWITCH_LOG, ...(own ?? []).map((c): SwitchLogRow => ({ at: c.at, where: LOG_WHERE[c.p], to: c.on ? "on" : "off", note: c.note ?? "",
  sw: CARD_FAMILIES.flatMap(([, , l]) => l).find((s) => s.k === c.k)?.label.split(" (")[0] ?? c.k }))].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
export const CARD_KEYS = CARD_FAMILIES.flatMap(([, , l]) => l.map((s) => s.k));
const SW_BY = new Map(CARD_FAMILIES.flatMap(([, , l]) => l.map((s) => [s.k, s] as const)));

// 23 Dec note 7 (switch clean-up, no trade changes): five pairs on one switch each. The engine keeps both parts (old rows keep
// their skip reasons): On = every part on, Off = the main part(s) off (the condition part as it is, so Off gives the same trades as
// before). Each keeps today's other settings as paper lines.
export type Merge = { k: string; label: string; main: string[]; cond: string[]; li: number[]; paper: [string, Record<string, boolean>][] };
export const MERGES: Merge[] = [
  { k: "s6a", label: "No Reclaim at tide 0", main: ["s6a"], cond: ["s6c"], li: [6, 8], paper: [["tide 0 without the 2 ATR condition", { s6a: true, s6c: false }]] },
  { k: "qa", label: "Q1a quiet day", main: ["qa"], cond: ["qa4"], li: [19, 20], paper: [["Q1a without tide 4", { qa: true, qa4: false }]] },
  { k: "sc", label: "Second close", main: ["sc"], cond: ["sc15"], li: [25], paper: [["the second close without the $15 line", { sc: true, sc15: false }]] },
  // 28 Dec setup (3c / 4b): the $7 lock off on the board; the form with the lock on paper
  { k: "bt", label: "Bounce target at tide 4", main: ["bt"], cond: [], li: [27], paper: [["the Bounce target with the $7 lock", { bt: true, btL: true }]] },
  { k: "s5a", label: "Fed", main: ["s5a", "s5b"], cond: [], li: [4, 5], paper: [["the Fed day alone", { s5a: true, s5b: false }], ["the day after alone", { s5a: false, s5b: true }]] },
  // 23 Dec paper lines: "all three together" = T2, RM and TG at once (a trade marked by more than one is left out once)
  { k: "pp3", label: "All three together (T2 + RM + TG, a trade once)", main: ["t2", "rm", "tg"], cond: [], li: [48], paper: [] },
];
export const MERGE_OF = new Map(MERGES.map((m) => [m.k, m]));
// a worker key that sets switches ("s6a=1,s6c=0") in place of turning one the other way
export const setKey = (set: Record<string, boolean>) => Object.entries(set).map(([k, v]) => `${k}=${v ? 1 : 0}`).join(",");
export const mergedOn = (f: object, m: Merge) => m.main.every((k) => isOn(f, k)) && m.cond.every((k) => isOn(f, k));
// what the merged buttons set
export const mergedSet = (m: Merge, v: boolean): Record<string, boolean> => Object.fromEntries(v ? [...m.main, ...m.cond].map((k) => [k, true]) : m.main.map((k) => [k, false]));
export const mergedKey = (f: object, m: Merge) => setKey(mergedSet(m, !mergedOn(f, m)));

// the board after the clean-up: families, cards, lines (a merged line is named by its main key)
export type Line = CardSw & { merge?: Merge; lis: number[] };
export type CardBox = { title?: string; lines: Line[] };
export type Family = { fam: string; what: string; fold?: boolean; cards: CardBox[] };
const L = (k: string): Line => { const m = MERGE_OF.get(k), s = SW_BY.get(k)!; return m ? { ...s, label: m.label, merge: m, lis: m.li } : { ...s, label: k === "n1" ? "Old N1 lock (10k)" : s.label, lis: s.li == null ? [] : [s.li] }; };
const one = (...ks: string[]): CardBox[] => ks.map((k) => ({ lines: [L(k)] }));
export const LAYOUT: Family[] = [
  { fam: "Gate", what: "the entry filter", cards: one("v1", "sw", "s1", "nyr", "wsw", "na11", "qt") },
  { fam: "a) Dot switches", what: "the market condition", cards: one("rw", "mt", "dtp", "s3", "s6a", "t4r", "bba") },
  { fam: "b) Event switches", what: "the calendar and the sessions", cards: one("s5a", "s4", "v1s", "nyl", "ss", "sch") },
  { fam: "c) Lot switches", what: "size only", cards: [{ title: "Lot switches", lines: ["s2", "s6b", "zl", "b24"].map(L) }, ...one("hl", "bo2", "af")] },
  { fam: "Data", what: "rows rebuilt by the website", cards: one("d2") },
  { fam: "Harvest lot plan", what: "Golden Harvest only (24 Dec)", cards: one("hp1", "hp2", "hp3", "hp4", "htop", "hcw") },
  { fam: "Quiet-day lines", what: "the Golden Map label", cards: [{ title: "Quiet-day lines Q1a to Q1d", lines: ["qa", "qb", "qc", "qd"].map(L) }, ...one("qe")] },
  { fam: "Exit", what: "Golden Map, with its exit switch", cards: one("sc", "scF", "bt", "rt", "rtc", "md", "gm", "a1s") },
  { fam: "Off, on paper", what: "off on the board, worked out on paper every day", fold: true, cards: [...one("gbl", "n1", "c1", "q1"),
    // 23 Dec: T2 / RM / TG, paper only (from six years of back-test zones; RM and TG have not met one live day)
    { title: "Paper lines T2 · RM · TG (23 Dec)", lines: ["t2", "rm", "tg", "pp3"].map(L) }] },
];
export const LINES = LAYOUT.flatMap((f) => f.cards.flatMap((c) => c.lines));
// the line is on (a merged line: every part on)
export const lineOn = (f: object, l: Line) => (l.merge ? mergedOn(f, l.merge) : isOn(f, l.k));
// what a line's buttons set
export const lineSet = (l: Line, v: boolean): Record<string, boolean> => (l.merge ? mergedSet(l.merge, v) : { [l.k]: v });
// the worker keys of a product's board: each line the other way, and each merged line's paper lines
export const cardKeys = (p: CardProduct, f: object) => LINES.flatMap((l) => (notUsed(p, l.k) || PAPER_ONLY.has(l.k) ? [] : l.merge ? [mergedKey(f, l.merge), ...l.merge.paper.map(([, set]) => setKey(set))] : [l.k]));
// the switches that act on the lot only: not used on the signals (each signal has its tier lot)
export const LOT_KEYS = new Set(CARD_FAMILIES.flatMap(([, , l]) => l.filter((s) => s.kind === "lot").map((s) => s.k)));
// 23 Dec: the paper lines T2 / RM / TG are for Golden Grid and Golden Harvest only (not used on the signals)
export const PP_SW = new Set(["t2", "rm", "tg", "pp3"]);
export const SIG_UNUSED = new Set([...LOT_KEYS, ...PP_SW]);
// 24 Dec: the Harvest lot plan switches act on Golden Harvest only
export const HV_ONLY = new Set(["hp1", "hp2", "hp3", "hp4", "htop", "hcw"]);
// 24 Dec (team, Part 3 B): the side stop acts on Golden Grid only
export const GRID_ONLY = new Set(["ss", "qt", "sch"]);
// 30 Dec (team note): not on the signals
export const NOT_SIG = new Set(["rw", "mt"]);
// 24 Dec (team, message 1): Second chance is worked out on paper only (no trade is booked), so it has no on / off what-if
export const PAPER_ONLY = new Set(["sch"]);
// a switch a product does not use (not worked out there) and why
export const notUsed = (p: CardProduct, k: string) => (p === "signals" && (SIG_UNUSED.has(k) || NOT_SIG.has(k))) || (p !== "harvest" && HV_ONLY.has(k)) || (p !== "grid" && GRID_ONLY.has(k));
export const notUsedWhy = (p: CardProduct, k: string) => (HV_ONLY.has(k) ? `Not used on ${PRODUCT_NAME[p]} (Golden Harvest's own lot plan).` : GRID_ONLY.has(k) ? `Not used on ${PRODUCT_NAME[p]} (a Golden Grid switch).` : NOT_SIG.has(k) ? "Not used on Golden Signals (Golden Grid and Golden Harvest)." : PP_SW.has(k) ? "Not used on signals (a Golden Grid and Golden Harvest paper line)." : "Not used on signals (each signal has its tier lot).");

export const PRODUCT_NAME: Record<CardProduct, string> = { grid: "Golden Grid", harvest: "Golden Harvest", signals: "Golden Signals" };
// the switches of each product as it runs (its own board / the lists' fixed set)
export const PRODUCT_SW: Record<CardProduct, Record<string, unknown>> = { grid: GRID_SW as unknown as Record<string, unknown>, harvest: HV_SW, signals: SIG_SW as unknown as Record<string, unknown> };
// the switches of a product with the what-if changes on top
// own = the changes kept on the server (31 Dec): a switch turned there stands as it is now
export const swOf = (p: CardProduct, chg: Record<string, boolean> = {}, own?: SwChange[]) => ({ ...nowSw(p, own, PRODUCT_SW[p]), ...chg });
export const onOf = (f: object, k: string) => isOn(f, k);
// "paper": off, but worked out and shown (Move-day targets / Good-morning Bounces with their paper switch)
export const paperOf = (f: object, k: string) => (k === "md" || k === "gm" || k === "qt" || k === "sch") && !isOn(f, k) && (f as Record<string, unknown>)[`${k}P`] === true;
// the filters a worker key uses: the switch the other way (a paper switch turned on is simply on), or "a=1,b=0" set
export const flipOf = (f: Record<string, unknown>, k: string) => (k.includes("=")
  ? { ...f, ...Object.fromEntries(k.split(",").map((x) => { const [a, b] = x.split("="); return [a, b === "1"]; })) } : { ...f, [k]: !isOn(f, k) });
