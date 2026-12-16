// Kaiser 16 Dec "DEMO ACCOUNTS" point 5: the figures of the 7 MT5 demo accounts, from the EA's demo record (trade_entries.demo_info,
// sent by the Golden EAs: OB_TV_GoldenBounce_EA v1.43 / OB_TV_GoldenRR_EA v1.92) and the guard events (demo_guard_events).
// demo_info = account|play|chart|tier|lots|signal unix|entry unix|entry price (average)|first fill|planned price|stop|exit unix|exit price|
//             net USD (broker costs in)|spread at entry|login|lot used|open 1/0|Golden Map exit|switch tag|zone-size lot tag (EA v1.95)
// Trading day = from 22:00 UTC (the accounts' daily stop day); week = Monday's trading day.

// Kaiser DEMO V1 (16 Dec): risk cap 1,500 USD a trade on every account; daily / equity stops in USD (equity: below the highest closed balance)
export const CAP_USD = 1500;
export const ACCOUNTS: { n: number; name: string; balance: number; takes: string; lots: string; daily: number; equity: number }[] = [
  { n: 1, name: "Golden Bounce", balance: 50000, takes: "only the Bounce trades of the Golden Gate", lots: "base 0.2 x lot used (1 / 1.5 / 2)", daily: 3000, equity: 10000 },
  { n: 2, name: "Golden Break", balance: 50000, takes: "only the Break trades", lots: "base 0.2 x lot used (1 / 1.5)", daily: 3000, equity: 10000 },
  { n: 3, name: "Golden Rebound", balance: 50000, takes: "only the Rebound trades", lots: "base 0.2 x lot used (1 / 1.5 / 2)", daily: 3000, equity: 10000 },
  { n: 4, name: "Golden Reclaim", balance: 50000, takes: "only the Reclaim trades", lots: "base 0.2 x zone-size lot (5.42 / stop distance, max 3)", daily: 3000, equity: 10000 },
  { n: 5, name: "Golden Gate combined", balance: 100000, takes: "all four plays together", lots: "base 0.2 x lot used; Reclaim: base 0.2 x zone-size lot", daily: 6000, equity: 20000 },
  { n: 6, name: "Golden Signals", balance: 60000, takes: "Top, Core, Wide signals and the three tagged tests", lots: "Top 0.4, Core 0.2, Wide 0.1, each test 0.1; Reclaim: x zone-size lot", daily: 3600, equity: 12000 },
  { n: 7, name: "Golden Harvest", balance: 50000, takes: "every Golden Gate trade at 0.05; a signal once at its signal lot", lots: "0.05; Top 0.5, Core 0.2, Wide 0.1, test 0.1; Reclaim: x zone-size lot", daily: 2000, equity: 6000 },
];
export const COST = 17;   // the page's cost a lot (script results)
export const BASE_LOT = 0.2;   // accounts 1-5: base lot (x lot used, or x zone-size lot for a Reclaim)
export type GuardEvent = { id: number; t: string; account: string; login: number | null; kind: string; detail: string; ticket: number | null };
export type DemoTrade = {
  key: string; acct: number; account: string; play: string; tf: string; side: string; zone: string; tier: string; lots: number;
  sig: number | null; entry: number | null; entryPx: number | null; fill1: number | null; planned: number | null; stop: number | null;
  exit: number | null; exitPx: number | null; net: number | null; spread: number | null; login: string; lotUsed: number | null; open: boolean; mapHow: string; swTag: string;
  zl: { dist: number; lot: number; today: number; tag: string } | null;   // Kaiser 16 Dec addendum: stop distance, zone-size lot, the lot it would use today   // mapHow: the Golden Map exit the EA chose (EA v1.44 / v1.93)
};
export type EntryRow = { ea_key: string; side: string; demo_info: string | null };

const num = (s: string | undefined) => { if (s == null || s === "") return null; const v = Number(s); return Number.isFinite(v) ? v : null; };
export const tfMin = (tf: string) => { const m = /^([MH])(\d+)$/.exec(tf); return m ? String(Number(m[2]) * (m[1] === "H" ? 60 : 1)) : tf; };
export const PLAY_N: Record<string, number> = { Bounce: 0, Break: 1, Rebound: 2, Reclaim: 3 };

// EA v1.95 tag: "stop 2.71 USD, zone-size lot 2.00, replaced lot used 1.5" (accounts 4/5: today = base 0.2 x lot used)
// or "... replaced lot 0.40" (accounts 6/7: the lot it has today); rounded down to 0.01, never under 0.01
const floor2 = (v: number) => Math.max(0.01, Math.floor(v * 100 + 1e-9) / 100);
function zlOf(tag: string): DemoTrade["zl"] {
  const m = /stop ([\d.]+) USD, zone-size lot ([\d.]+), replaced lot (used )?([\d.]+)/.exec(tag);
  if (!m) return null;
  return { dist: Number(m[1]), lot: Number(m[2]), today: floor2(m[3] ? BASE_LOT * Number(m[4]) : Number(m[4])), tag };
}
// the lots a trade counts in the script comparison: as placed (zone-size lot) or the lot it would use today
export const lotsOf = (t: DemoTrade, today = false) => (today && t.zl ? t.zl.today : t.lots);

export function parseDemo(r: EntryRow): DemoTrade | null {
  if (!r.demo_info) return null;
  const p = r.demo_info.split("|");
  if (p.length < 18) return null;
  const a = ACCOUNTS.find((x) => x.name === p[0]);
  const k = r.ea_key.split("_");
  return { key: r.ea_key, acct: a?.n ?? 0, account: p[0], play: p[1], tf: p[2], side: r.side, zone: k[3] ?? "", tier: p[3], lots: num(p[4]) ?? 0,
    sig: num(p[5]), entry: num(p[6]), entryPx: num(p[7]), fill1: num(p[8]), planned: num(p[9]), stop: num(p[10]), exit: num(p[11]), exitPx: num(p[12]),
    net: p[17] === "1" ? null : num(p[13]), spread: num(p[14]), login: p[15], lotUsed: num(p[16]), open: p[17] === "1", mapHow: p[18] ?? "", swTag: p[19] ?? "", zl: zlOf(p[20] ?? "") };   // swTag: Release E / Skip D (EA v1.94)
}
// price worse than planned = positive (USD a unit of price)
export const slipOf = (t: DemoTrade) => (t.fill1 == null || t.planned == null ? null : (t.fill1 - t.planned) * (t.side === "sell" ? -1 : 1));
export const dayOf = (unix: number) => new Date(unix * 1000 + 2 * 3600000).toISOString().slice(0, 10);
export const weekOf = (unix: number) => { const d = new Date(unix * 1000 + 2 * 3600000), w = d.getUTCDay() || 7; return new Date(d.getTime() - (w - 1) * 86400000).toISOString().slice(0, 10); };
export const periodOf = (unix: number, by: "day" | "week") => (by === "day" ? dayOf(unix) : weekOf(unix));
export const timeOf = (t: DemoTrade) => t.exit ?? t.entry ?? t.sig ?? 0;

export type AccStat = { n: number; wins: number; losses: number; winRate: number | null; net: number; open: number; drop: number; worstOpen: number; worstOpenT: string;
  maxN: number; maxLots: number; scriptN: number; scriptNet: number; demoSame: number; capped: number; guards: number; lots: number };

// script = the page's result at 1 lot for a trade (play|chart minutes|zone id), or undefined
export function statOf(trades: DemoTrade[], events: GuardEvent[], script?: Map<string, number | null>, today = false): AccStat {
  const closed = trades.filter((t) => !t.open && t.net != null).sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0));
  let cum = 0, peak = 0, drop = 0;
  for (const t of closed) { cum += t.net!; peak = Math.max(peak, cum); drop = Math.max(drop, peak - cum); }
  const ev: [number, number, number][] = [];
  for (const t of trades) if (t.entry != null) { ev.push([t.entry, 1, t.lots]); if (!t.open && t.exit != null) ev.push([Math.max(t.exit, t.entry), -1, -t.lots]); }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let n = 0, lots = 0, maxN = 0, maxLots = 0;
  for (const [, d, l] of ev) { n += d; lots += l; maxN = Math.max(maxN, n); maxLots = Math.max(maxLots, lots); }
  let worstOpen = 0, worstOpenT = "";
  for (const e of events) if (e.kind === "WORST OPEN") { const m = /worst open ([\d.]+) USD/.exec(e.detail), v = m ? Number(m[1]) : 0; if (v > worstOpen) { worstOpen = v; worstOpenT = e.t; } }
  let scriptN = 0, scriptNet = 0, demoSame = 0;
  if (script) for (const t of closed) {
    const pl = script.get(`${PLAY_N[t.play]}|${tfMin(t.tf)}|${t.zone}`);
    if (pl == null) continue;
    scriptN++; scriptNet += (pl - COST) * lotsOf(t, today); demoSame += t.net!;
  }
  const wins = closed.filter((t) => t.net! > 0).length, losses = closed.filter((t) => t.net! < 0).length;
  return { n: closed.length, wins, losses, winRate: closed.length ? (wins / closed.length) * 100 : null, net: cum, open: trades.filter((t) => t.open).length, drop,
    worstOpen, worstOpenT, maxN, maxLots, scriptN, scriptNet, demoSame, capped: events.filter((e) => e.kind === "LOT CAPPED").length,
    guards: events.filter((e) => e.kind !== "WORST OPEN").length, lots: trades.reduce((s, t) => s + t.lots, 0) };
}

// rows of one account (or "combined 1-4") by trading day / week, newest first
export function byPeriod(trades: DemoTrade[], events: GuardEvent[], by: "day" | "week", script?: Map<string, number | null>, today = false) {
  const keys = new Set<string>();
  for (const t of trades) keys.add(periodOf(timeOf(t), by));
  for (const e of events) keys.add(periodOf(Date.parse(e.t) / 1000, by));
  return [...keys].sort().reverse().map((k) => ({ period: k,
    st: statOf(trades.filter((t) => periodOf(timeOf(t), by) === k), events.filter((e) => periodOf(Date.parse(e.t) / 1000, by) === k), script, today) }));
}

// the page's result at 1 lot of every Golden Gate script row: "play|chart minutes|zone id" -> result (paper result if not taken)
export function scriptMap(rows: { tk?: string; key: string; play: number; rl?: { pl: number | null } }[]) {
  const m = new Map<string, number | null>();
  for (const r of rows) { const p = (r.tk ?? r.key).split("|"); if (p.length >= 4) m.set(`${r.play}|${p[2]}|${p[3]}`, r.rl?.pl ?? null); }
  return m;
}
