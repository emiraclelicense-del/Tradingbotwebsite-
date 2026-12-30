// 15 Dec 2026: every day statistic uses the TRADING DAY - from the restart (05:00 PKT Monday, 04:15 PKT Tuesday to
// Friday) to the daily flat at 02:45 PKT the next morning. That is the New York day ending 17:00 New York (22:00 UTC in winter,
// 21:00 UTC in the US summer), named by the New York date it ends on: Friday-night trades (after midnight PKT) stay on Friday.
// A trading week runs from Sunday 17:00 New York and is named by its Monday.

const NY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
// New York minus UTC at a moment, in minutes (-300 winter, -240 summer)
// (Intl is slow and New York's offset only changes on a whole hour: each value is worked out once per UTC hour and kept - same result)
const OFF_CACHE = new Map<number, number>();
const nyOff = (ms: number) => {
  const hk = Math.floor(ms / 3600000), c = OFF_CACHE.get(hk);
  if (c !== undefined) return c;
  const p = Object.fromEntries(NY.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const v = Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(ms / 60000) * 60000) / 60000);
  if (Number.isFinite(ms)) OFF_CACHE.set(hk, v);
  return v;
};
// minute of the New York day (0-1439) of a moment
export const nyMinuteOfDay = (ms: number) => { const m = Math.floor(ms / 60000) + nyOff(ms); return ((m % 1440) + 1440) % 1440; };
// 17 Dec (switch 3 / C1, version 2): the day's open is the 1-minute candle at 18:05 New York; 17:00-18:04 New York is
// before the open (the first candles after the daily break come late in the feed, from another source)
export const DAY_OPEN_NY = 18 * 60 + 5;
export const beforeDayOpen = (ms: number) => { const m = nyMinuteOfDay(ms); return m >= 17 * 60 && m < DAY_OPEN_NY; };
// "YYYY-MM-DD" plus n days
export const addDay = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
// the trading day of a moment
// (the New York date changes only on a whole UTC hour: worked out once per hour and kept - same result, much faster)
const TD_CACHE = new Map<number, string>();
export const tradingDayOf = (ms: number) => {
  if (!Number.isFinite(ms)) return new Date(ms + 7 * 3600000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const hk = Math.floor(ms / 3600000), c = TD_CACHE.get(hk);
  if (c !== undefined) return c;
  const v = new Date(ms + 7 * 3600000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  TD_CACHE.set(hk, v);
  return v;
};
// UTC ms of a New York wall time
export const nyWall = (day: string, h: number) => { const w = Date.parse(`${day}T00:00:00Z`) + h * 3600000; return w - nyOff(w + 5 * 3600000) * 60000; };
// when the trading day `day` starts (17:00 New York the evening before) / ends
export const tradingDayStart = (day: string) => nyWall(addDay(day, -1), 17);
export const tradingDayEnd = (day: string) => tradingDayStart(addDay(day, 1));
// the Monday that names the trading week of a trading day
export const tradingWeekOf = (day: string) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
export const tradingToday = () => tradingDayOf(Date.now());
export const TRADING_DAY_NOTE = "A day is the trading day: from the restart (05:00 PKT Monday, 04:15 PKT Tuesday to Friday) to the daily flat 02:45 PKT, i.e. the New York day ending 17:00 New York (22:00 UTC in winter, 21:00 UTC in summer), named by the date it ends on; a week runs from Sunday 17:00 New York, named by its Monday.";

// the gold market is shut on Friday 17:00 to Sunday 18:00 New York and every day 17:00-18:00 New York
export function marketOpen(ms: number) {
  const m = nyMinuteOfDay(ms), d = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(new Date(ms));
  if (m >= 17 * 60 && m < 18 * 60) return false;
  if (d === "Sat") return false; if (d === "Fri" && m >= 17 * 60) return false; if (d === "Sun" && m < 18 * 60) return false;
  return true;
}
