// Results TradingView could not follow on 1-minute candles (it keeps them only from 16 Nov: Bounce NO 1-MIN DATA / blank /
// CLOSED 02:45 = $0 / rows of old script versions on M1-M6, Break M5 before 16 Nov) recalculated on 1-minute candles with the
// Golden_Break / Golden_Bounce v1.31 rules (checked against the script: same result to the cent); zones + levels + gate
// decisions from the stored rows; every touched zone (traded or not). src O = OANDA candles exported from TradingView
// (from 9 Nov), G = another feed; gap = the feed never reached E1 inside the chart candle, the closest minute (gap in pips)
// counts as the touch. Used by Golden Demos and the Golden Gate history, so both show the same result and fill time.
import RECALC_JSON from "./recalc.json";

export type BounceRecalc = { v: string; touch: string; src: string; gap?: number };
type Recalc = { break: Record<string, { v: string; src: string; gap?: number }>; bounce: Record<string, BounceRecalc> };
export const RECALC = RECALC_JSON as unknown as Recalc;

export const recalcNote = (src: string, gap?: number) => `Recalculated on 1-minute candles (${src === "O" ? "OANDA, the same candles as TradingView" : src === "G" ? "another feed close to OANDA, before 9 Nov" : "OANDA + another feed"}): TradingView had no 1-minute candles for this result${gap != null ? `; that feed came within ${gap} pips of E1 in this candle, that minute counts as the touch` : ""}`;
export const recalcSource = (src: string, gap?: number) => `recalculated, ${src === "O" ? "OANDA 1-min" : src === "G" ? "other feed 1-min" : "OANDA + other feed 1-min"}${gap != null ? `, touch = closest minute (${gap}p)` : ""}`;

const num = (x?: string) => (x != null && x !== "" && Number.isFinite(Number(x)) ? Number(x) : null);
// charts M1..M6 (Kaiser 2b: the Golden Bounce virtual results use the 100-pip M5-close stop there)
export const low6 = (tf: string) => /^[1-6]$/.test(tf);
// Data check 7 Dec: M5 charts had NO 1-minute candles from TradingView before the week of 16 Nov
export const NO_1MIN_BEFORE: Record<string, number> = { "5": Date.parse("2026-11-15T23:00:00Z") };
export const no1min = (tf: string, iso: string, vres = "") => { const c = NO_1MIN_BEFORE[tf]; const t = Date.parse(iso); return vres === "NO 1-MIN DATA" || (c != null && Number.isFinite(t) && t < c); };
// Golden Bounce M1-M6: rows of the old script (before the 2b virtual results: zone SL / zone TP1) that no alert resent
export const bounceOld = (tf: string, iso: string, vres: string, strike: number | null) =>
  low6(tf) && (Date.parse(iso) < Date.parse("2026-10-28T00:00:00Z") || vres === "FAIL (SL)" || ((vres === "TARGET" || vres === "BE after TP") && strike != null && Math.abs(strike - 700) > 1));
// the recalculated result of a Golden Bounce row (traded or not), only where the script has none of its own; null = the script's result counts
export function bounceRecalc(key: string, tf: string, touchIso: string, virtualInfo: string | null): BounceRecalc | null {
  const rc = RECALC.bounce[key];
  if (!rc) return null;
  const v = (virtualInfo ?? "").split("|"), vres = v[1] ?? "", strike = num(v[2]);
  return no1min(tf, touchIso, vres) || vres === "" || (vres === "CLOSED 02:45" && strike === 0) || bounceOld(tf, touchIso, vres, strike) ? rc : null;
}

// Kaiser 9 Dec: a M1-M6 row with a script result of its own but no Golden Guard (older script version, not re-sent): the
// recalculated Guard (and the run's exit time if missing) is added; the script's own Run / Strike / Split stay.
export function bounceGuard(key: string, tf: string, virtualInfo: string | null): { v: string; src: string; gap?: number } | null {
  if (!low6(tf)) return null;
  const rc = RECALC.bounce[key];
  if (!rc) return null;
  const v = (virtualInfo ?? "").split("|"), vres = v[1] ?? "";
  if (vres === "" || vres === "OPEN" || vres === "NO 1-MIN DATA" || (v[6] ?? "") !== "") return null;
  const r = rc.v.split("|");
  if ((r[6] ?? "") === "") return null;
  const out = v.slice(0, 6);
  while (out.length < 6) out.push("");
  if (out[5] === "") out[5] = r[5] ?? "";
  return { v: [...out, r[6], r[7] ?? ""].join("|"), src: rc.src, gap: rc.gap };
}
// a row the current script version did not send again (its result has no Guard / exit-time fields)
export const olderVersion = (virtualInfo: string | null) => { const v = (virtualInfo ?? "").split("|"); return (v[1] ?? "") !== "OPEN" && v.length < 8; };
const feedOf = (src: string) => (src === "O" ? "OANDA 1-min" : src === "G" ? "other feed 1-min" : "OANDA + other feed 1-min");
// "Result source" text: where the Run / Strike / Split and the Guard come from
export const bounceSource = (x: { recalc?: string; recalcGap?: number; guardSrc?: string; oldVer?: boolean }) =>
  [x.oldVer ? "older script version" : "script (TradingView)",
   x.recalc ? `result ${recalcSource(x.recalc, x.recalcGap)}` : x.guardSrc ? `Guard recalculated, ${feedOf(x.guardSrc)}` : ""].filter(Boolean).join("; ");
