// Golden Compass: the total check (31 Dec, team note, point 6). It goes through every zone of a strategy since 26 October and every switch of it
// and sorts what it finds into Must be done, Consider, Watch and Works. Only advice: nothing here changes a switch or a rule. The same code
// runs on the server after each close (that result is kept with its day) and on the page when it is open.
import { addTo, blank, CHARTS, PLAYS, type Booked, type CheckOut, type CP, type Line3, type SwItem, type SwRow, type Sum, type TestCard, type ZRow } from "./shape";
import { longDay, monday, nameOf, plus, type Period, type Periods } from "./period";

export const PKT_MS = 5 * 3600000;
export const hourOf = (min: number) => String(new Date(min * 60000 + PKT_MS).getUTCHours()).padStart(2, "0");
export const money = (v: number | null | undefined) => (v == null ? "—" : `${v >= 0.5 ? "+$" : v <= -0.5 ? "−$" : "$"}${Math.abs(Math.round(v)).toLocaleString("en-US")}`);
export const count = (v: number) => Number(v || 0).toLocaleString("en-US");
export const record = (won: number, lost: number) => `${count(won)} / ${count(lost)}${won + lost ? ` · ${Math.round((100 * won) / (won + lost))}%` : ""}`;
/** the plays of a strategy, by their place in PLAYS */
export const PLAYS_OF: Record<CP, number[]> = { grid: [0, 1, 2, 3], signals: [0, 2], harvest: [0, 1, 2, 3, 7], breakout: [4, 5, 6] };
export const sideName = (d: number) => (d === 1 ? "buy" : "sell");
export const chartName = (p: CP, c: number) => (p === "breakout" ? `${c} point${c === 1 ? "" : "s"}` : CHARTS[c] ?? "");

/** the sums of a list of zones: taken / skipped, each also by side, play, play and side, and part */
export type Sums = (id: string) => Sum;
export function sumsOf(rows: Iterable<ZRow>): Sums {
  const m = new Map<string, Sum>(), at = (k: string) => { let g = m.get(k); if (!g) m.set(k, (g = blank())); return g; };
  for (const z of rows) { const k = z[4] === 1 ? "taken" : "skipped", never = z[4] === 0; for (const x of [k, `${k}|${z[2]}`, `${k}|${z[1]}`, `${k}|${z[1]}|${z[2]}`]) addTo(at(x), z[5], never); if (z[8] >= 0) addTo(at(`${k}|part|${z[8]}`), z[5], never); }
  const none = blank(); return (id) => m.get(id) ?? none;
}
/** what was really traded from one day to another */
export function tradedIn(b: Booked, from: string, to: string) { const q = { n: 0, usd: 0, days: 0, won: 0 }; for (const [d, v] of Object.entries(b)) if (d >= from && d <= to) { q.n += v[0]; q.usd += v[3]; if (v[0]) { q.days++; if (v[3] > 0) q.won++; } } return q; }

export type CheckIn = {
  p: CP; per: Periods; today: string; first: string;
  /** the zones by trading day, their skip reasons' plain names, and what was really traded */
  days: Map<string, ZRow[]>; ruleOf: (z: ZRow) => string; booked: Booked;
  /** the switches with their figures since 26 October; null = not known (yet) */
  sw: { item: SwItem; row: SwRow }[] | null; tests: TestCard[]; gaps: string[];
};
type Cell = Sum & { name: string; kind: "taken" | "skipped"; sign: number; what: "chart" | "hour" | "rule"; d: Map<number, number>; good: number; weeks: number };
const HOURS = (h: string) => `${h}:00 to ${h}:59 PKT`;

/** the combinations: a play and side on a chart, in an hour, or a skip rule */
function scan(x: CheckIn, all: [string, ZRow][]) {
  const days = [...new Set(all.map(([d]) => d))].sort(), at = new Map(days.map((d, i) => [d, i])), weekOf = days.map(monday), who = (z: ZRow) => `${PLAYS[z[1]]} ${sideName(z[2])}s`;
  const chart = (z: ZRow) => `${who(z)} on ${chartName(x.p, z[3])}`, hour = (z: ZRow) => `${who(z)} entered ${HOURS(hourOf(z[0]))}`;
  const scans: ["taken" | "skipped", number, Cell["what"], (z: ZRow) => string][] = [["taken", -1, "chart", chart], ["taken", -1, "hour", hour], ["skipped", 1, "chart", chart], ["skipped", 1, "hour", hour], ["skipped", 1, "rule", x.ruleOf]];
  const cells: Cell[] = [];
  for (const [kind, sign, what, key] of scans) {
    const g = new Map<string, Cell>();
    for (const [day, z] of all) {
      if (z[5] == null || (z[4] === 1) !== (kind === "taken")) continue; const k = key(z); let c = g.get(k);
      if (!c) g.set(k, (c = { ...blank(), name: k, kind, sign, what, d: new Map(), good: 0, weeks: 0 })); addTo(c, z[5], false); const i = at.get(day)!; c.d.set(i, (c.d.get(i) ?? 0) + z[5]);
    }
    cells.push(...g.values());
  }
  // 30 zones on 8 days, $500, the same sign in 6 of 10 weeks, and a day-by-day result at least twice its usual error
  const judge = (c: Cell, flip?: number[]) => {
    const v = [...c.d].map(([i, u]): [number, number] => [i, flip ? u * flip[i] : u]), n = v.length, sum = v.reduce((a, [, u]) => a + u, 0), mean = sum / n, sd = Math.sqrt(v.reduce((a, [, u]) => a + (u - mean) ** 2, 0) / (n - 1)) || 1e9, w = new Map<string, number>();
    for (const [i, u] of v) w.set(weekOf[i], (w.get(weekOf[i]) ?? 0) + u);
    const good = [...w.values()].filter((u) => u * c.sign > 0).length;
    return { good, weeks: w.size, pass: sum * c.sign >= 500 && (c.sign * mean) / (sd / Math.sqrt(n)) >= 2 && good / w.size >= 0.6 };
  };
  const wide = cells.filter((c) => c.n >= 30 && c.d.size >= 8), found: Cell[] = [];
  for (const c of wide) { const j = judge(c); c.good = j.good; c.weeks = j.weeks; if (j.pass) found.push(c); }
  // by luck: the sign of whole days turned at random, 100 times (always the same numbers)
  let seed = 1977, luck = 0; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let k = 0; k < 100; k++) { const flip = days.map(() => (rnd() < 0.5 ? -1 : 1)); for (const c of wide) if (judge(c, flip).pass) luck++; }
  const near = cells.filter((c) => !found.includes(c) && c.n >= 15 && c.usd * c.sign >= 500).sort((a, b) => b.usd * b.sign - a.usd * a.sign);
  return { looked: wide.length, found, luck: luck / 100, near };
}

export function runCheck(x: CheckIn): CheckOut {
  const { p, per, today: t, first, booked } = x, all: [string, ZRow][] = []; for (const [d, l] of x.days) if (d >= first && d <= t) for (const z of l) all.push([d, z]);
  const c = scan(x, all), must: Line3[] = [], watch: Line3[] = [], good: Line3[] = [], maybe: [...Line3, number][] = [], plays = PLAYS_OF[p];
  const test = (f: "switch" | "rule", v: string) => { const q = p === "grid" ? x.tests.find((y) => y[f] && y[f].split(",").map((s) => s.trim()).includes(v) && y.verdict) : undefined; return q ? ` Our test says: ${q.verdict}` : ""; };
  const D = per.D.filter((d) => d >= first && d <= t), daySum = new Map(D.map((d) => [d, sumsOf(x.days.get(d) ?? [])])), so = (d: string) => (d === t ? " so far" : "");
  const last = D.filter((d) => booked[d]?.[0]).map((d) => ({ name: longDay(d) + so(d), usd: booked[d][3] })).slice(-2);
  if (last.length === 2 && last.every((d) => d.usd < 0)) must.push(["Two losing days in a row", `${last.map((d) => `${d.name} ${money(d.usd)}`).join(", ")}.`, "Go through both days together and look for the same cause."]);
  for (const [name, d] of [["This week", t], ["Last week", plus(monday(t), -7)]] as const) {
    const r: Period = per.period("week", d); if (name === "Last week" && monday(r.to) !== monday(d)) continue;
    const q = tradedIn(booked, r.from, r.to); if (q.usd < 0) must.push([`${name} is losing${so(r.to)}`, `${nameOf(r)}: ${money(q.usd)} on ${count(q.n)} trades.`, "Find the plays and hours that lost and what the market did."]);
  }
  for (const pl of plays) for (const s of [-1, 1]) {
    const v = D.map((d) => ({ name: longDay(d) + so(d), ...daySum.get(d)!(`taken|${pl}|${s}`) })).filter((d) => d.won + d.lost).slice(-3), sum = v.reduce((a, d) => a + d.usd, 0);
    if (v.length === 3 && v.every((d) => d.usd < 0) && sum <= -1000) must.push([`${PLAYS[pl]} ${sideName(s)}s lost three times in a row`, `${v.map((d) => `${d.name} ${money(d.usd)}`).join(", ")}.`, "Check whether the losses have one cause. If they do, it may need a switch."]);
  }
  if (x.gaps.length) must.push(["Data is missing", `No zones for ${x.gaps.map(longDay).join(", ")}.`, "Add the day to the list before you read the figures."]);
  for (const { item: s, row: w } of x.sw ?? []) {
    const [on, off, fOn, fOff, , , sk, tk, ch] = w, v = on - off, deeper = fOff - fOn, did = `${count(sk)} skipped, ${count(tk)} taken, ${count(ch)} changed`;
    const fall = Math.abs(deeper) < 100 ? "The fall from the highest point stays the same." : `The fall from the highest point would go from ${money(s.now ? fOn : fOff)} to ${money(s.now ? fOff : fOn)}.`;
    if (s.now && v <= -1000) must.push([`Switch "${s.name}" costs money`, `${money(v)} since 26 October: ${did}. Without it: ${fall.charAt(0).toLowerCase()}${fall.slice(1)}`, `Decide whether it goes off.${test("switch", s.k)}`]);
    else if (!s.now && v >= 5000) maybe.push([`Switch "${s.name}" is off`, `It would have made ${money(v)} since 26 October: ${did}. ${fall}`,
      `${deeper > 100 ? "More profit for a deeper fall, so weigh both." : "More profit without a deeper fall. Test it on the older years."}${sk + tk + ch < 30 ? " It touched very few trades, so it can be luck." : ""}${s.lots ? " It changes the lots, so part of the gain is only size: compare at the same total lots." : ""}${test("switch", s.k)}`, v]);
  }
  if (p === "grid") for (const y of x.tests) {
    if (!y.decided || !x.sw) continue; const ks = y.switch.split(",").map((s) => s.trim()), s = x.sw.find((q) => ks.includes(q.item.k))?.item;
    if (s && s.now !== (y.decided === "on")) must.push([`Switch "${s.name}" is still ${s.now ? "on" : "off"}`, y.note || y.verdict, `Decided: it goes ${y.decided}. Waiting for the change on the site.`]);
  }
  for (const f of c.found) maybe.push(f.kind === "taken" ? [`New switch: skip ${f.name}`, `${money(f.usd)} on ${count(f.n)} taken zones, losing in ${f.good} of ${f.weeks} weeks.`, "Test a switch that skips them.", -f.usd]
    : f.what === "rule" ? [`Skip rule "${f.name}" costs money`, `The ${count(f.n)} zones it kept out would have made ${money(f.usd)}, in ${f.good} of ${f.weeks} weeks.`, `Test the rule looser or off, with real exits.${test("rule", f.name)}`, f.usd]
      : [`Take more: ${f.name}`, `Skipped so far. The ${count(f.n)} zones would have made ${money(f.usd)}, in ${f.good} of ${f.weeks} weeks.`, "Find the rule that keeps them out and test it looser.", f.usd]);
  maybe.sort((a, b) => b[3] - a[3]);
  for (const f of c.near.filter((q) => q.kind === "taken").slice(0, 3)) watch.push([`Taken and losing: ${f.name}`, `${money(f.usd)} on ${count(f.n)} zones, ${f.won} won and ${f.lost} lost.`, "Too few or too unsteady for a switch."]);
  for (const f of c.near.filter((q) => q.what === "rule").slice(0, 3)) watch.push([`Skip rule "${f.name}"`, `Its zones would have made ${money(f.usd)} on ${count(f.n)} zones.`, "Not steady enough yet."]);
  const worth = (w: SwRow) => w[0] - w[1], idle = (x.sw ?? []).filter((s) => s.item.now && Math.abs(worth(s.row)) < 1000);
  if (idle.length) watch.push([idle.length === 1 ? "One switch does almost nothing" : `${idle.length} switches do almost nothing`, `${idle.map((s) => `${s.item.name} ${money(worth(s.row))}`).join(" · ")}.`, "Less than $1,000 either way since 26 October. Keep them only if the older years need them."]);
  for (const s of (x.sw ?? []).filter((q) => q.item.now && worth(q.row) >= 1000).sort((a, b) => worth(b.row) - worth(a.row)).slice(0, 5)) good.push([`Switch "${s.item.name}"`, `${money(worth(s.row))} since 26 October.`, ""]);
  const g = sumsOf(all.map(([, z]) => z)), pl = plays.flatMap((k) => [-1, 1].map((s) => ({ name: `${PLAYS[k]} ${sideName(s)}s`, ...g(`taken|${k}|${s}`) }))).filter((q) => q.n).sort((a, b) => b.usd - a.usd);
  for (const q of pl.slice(0, 3)) good.push([q.name, `${money(q.usd)} on ${count(q.n)} taken zones, ${record(q.won, q.lost)}.`, ""]);
  const rules = new Map<string, Sum>(); for (const [, z] of all) if (z[4] !== 1) { const n = x.ruleOf(z); let q = rules.get(n); if (!q) rules.set(n, (q = blank())); addTo(q, z[5], z[4] === 0); }
  for (const [name, q] of [...rules].filter(([, r]) => r.usd < 0).sort((a, b) => a[1].usd - b[1].usd).slice(0, 3)) good.push([`Skip rule "${name}"`, `It saved about ${money(-q.usd)} on ${count(q.n)} zones.`, ""]);
  return { must, maybe: maybe.map((l): Line3 => [l[0], l[1], l[2]]), watch, good, n: all.length, looked: c.looked, found: c.found.length, luck: c.luck, switches: x.sw ? x.sw.length : null };
}
