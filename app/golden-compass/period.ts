// Golden Compass: days, weeks and months of the page. A trading day is a day with zones (a day without rows is none), and today.
import { FIRST } from "./shape";
export type Span = "day" | "week" | "month" | "all";
export type Period = { span: Span; from: string; to: string };
const noon = (d: string) => new Date(`${d}T12:00:00Z`);
export const plus = (d: string, n: number) => { const x = noon(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const monday = (d: string) => plus(d, -((noon(d).getUTCDay() + 6) % 7));
export const monthEnd = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0, 12)).toISOString().slice(0, 10);
const fmt = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }); return (d: string) => f.format(noon(d)); };
export const longDay = fmt({ weekday: "short", day: "numeric", month: "short" }), dm = fmt({ day: "numeric", month: "short" }), monthName = fmt({ month: "long", year: "numeric" }), monShort = fmt({ month: "short" });
/** the trading days known to the page, oldest first (today last) */
export function periods(days: string[]) {
  const D = [...new Set(days)].sort(), last = D[D.length - 1] ?? FIRST;
  const from = (d: string) => D.find((x) => x >= d) ?? last, to = (d: string) => { for (let i = D.length - 1; i >= 0; i--) if (D[i] <= d) return D[i]; return D[0] ?? FIRST; };
  /** n trading days later (n below 0: earlier); stays inside the list */
  const step = (d: string, n: number) => { let i = D.indexOf(to(d)); if (n > 0 && to(d) !== d) i = D.indexOf(from(d)) - 1; if (n < 0 && to(d) !== d) i++; return D[Math.max(0, Math.min(D.length - 1, i + n))] ?? last; };
  /** the first and the last trading day of the day, week or month that holds a date */
  const period = (span: Span, d0: string): Period => {
    const d = d0 < FIRST ? FIRST : d0; if (span === "all") return { span, from: D[0] ?? FIRST, to: last };
    if (span === "day") { const x = to(d); return { span, from: x, to: x }; }
    const a = span === "week" ? monday(d) : `${d.slice(0, 8)}01`, b = span === "week" ? plus(a, 6) : monthEnd(d), f = from(a), t = to(b);
    return f > t ? { span, from: t, to: t } : { span, from: f, to: t };
  };
  /** every day, week or month since 26 October, oldest first */
  const list = (span: Span): Period[] => { const m = new Map<string, Period>(); for (const d of D) { const r = period(span, d); if (!m.has(r.from)) m.set(r.from, r); } return [...m.values()]; };
  return { D, last, step, period, list };
}
export type Periods = ReturnType<typeof periods>;
export const nameOf = (r: Period) => (r.span === "day" ? longDay(r.to) : r.span === "all" ? "Since 26 Oct" : r.span === "month" ? monthName(r.to) : r.from.slice(5, 7) === r.to.slice(5, 7) ? `${Number(r.from.slice(8))} – ${dm(r.to)}` : `${dm(r.from)} – ${dm(r.to)}`);
/** the name a period has in the server's files: the day, its week's Monday, its month, or all */
export const keyOf = (span: Span, day: string) => (span === "day" ? day : span === "week" ? `w${monday(day)}` : span === "month" ? `m${day.slice(0, 7)}` : "all");
/** the first and the last calendar day of such a name */
export const spanOf = (key: string): [string, string] => (key === "all" ? [FIRST, "9999-12-31"] : key[0] === "w" ? [key.slice(1), plus(key.slice(1), 6)] : key[0] === "m" ? [`${key.slice(1)}-01`, monthEnd(`${key.slice(1)}-01`)] : [key, key]);
/** every period since 26 October up to a day, the days without Saturday and Sunday */
export function keysTo(last: string): string[] { const s = new Set<string>(); for (let d = FIRST; d <= last; d = plus(d, 1)) if (noon(d).getUTCDay() % 6 !== 0) for (const x of ["day", "week", "month"] as Span[]) s.add(keyOf(x, d)); return [...s, "all"]; }
