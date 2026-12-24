// 24 Dec (team, message 3): days when gold closes early. On such a day every open trade of Golden Grid, Golden Signals and Golden
// Harvest is closed 15 minutes before the end of trading (at the open of that minute) in place of 16:45 New York, and no new trade
// is taken from that minute until the market opens again. A day not in the list keeps 16:45.
//
// THE LIST (edit here): the trading day (named by the date it ends on) -> the end of trading, New York time (the first minute with
// no trading). Filled from the gold 1-minute candles the pages use (the last candle + 1 minute); the broker of the demo accounts
// can differ by some minutes, so check its gold hours before an early-close day and change the time here.
import { tradingDayStart } from "./trading-day";

export const EARLY_CLOSE: Record<string, string> = {
  "2026-11-26": "14:30",   // Thanksgiving (last 1-minute candle 14:29 New York)
  "2026-11-27": "14:45",   // the day after Thanksgiving (last candle 14:44 New York)
  "2026-12-24": "13:45",   // Christmas Eve (Dukascopy gold 2024 and 2025: last candle 13:43 New York); check against today's feed
};

// minutes before the end of trading at which everything is closed
export const EARLY_CUT_MIN = 15;

// the end of trading of an early-close day (ms, UTC) or null
export const earlyEndMs = (day: string): number | null => {
  const t = EARLY_CLOSE[day]; if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  // the trading day starts 17:00 New York the evening before: + 7 hours = 00:00 New York of the day
  return tradingDayStart(day) + (7 * 60 + h * 60 + m) * 60000;
};
// the minute every trade of the day leaves (ms): 15 minutes before an early close, else 16:45 New York
export const dayCutMs = (day: string): number => {
  const e = earlyEndMs(day);
  return e != null ? e - EARLY_CUT_MIN * 60000 : tradingDayStart(day) + 24 * 3600000 - 15 * 60000;
};
// the early-close cut of a day (ms) or null when the day closes as usual
export const earlyCutMs = (day: string): number | null => { const e = earlyEndMs(day); return e != null ? e - EARLY_CUT_MIN * 60000 : null; };
