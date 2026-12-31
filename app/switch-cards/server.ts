// 30 Dec (team note, points 2 to 6): what the server knows about the short boards: the switches as they are now, the figures the program
// scripts/switch-snap.ts wrote, and the team's file of the years before. Read by /api/switch-stats (the pages) and by the connector. Server only.
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { signedIn } from "../local-stack";
import { nextTradingDay } from "../golden-demos/quarter-switch";
import { quarterSw } from "../quarter-store";
import { switchChanges } from "../switch-store";
import { tradingDayOf } from "../trading-day";
import { allChanges, type SwProduct } from "../golden-demos/switch-log";
import { cardLabel, keyLabel, partSince, shortBoard, type PartNow } from "./short";
import { detailName, okKey, pastOf, readPast, type BoardOut, type LogRow, type Past, type PartOut, type StatDetail, type StatFile } from "./stat-file";

const SNAP = process.env.SWITCH_SNAP_DIR || "C:\\sites\\data\\swsnap", DATA = process.env.QUARTER_DIR || join(process.cwd(), "..", "data");
const PAST = join(DATA, "past-years", "past_years_switches.csv"), USERS = join(DATA, "switch-users.txt");
const kept = new Map<string, { at: number; size: number; v: unknown }>();
/** a file, read again only when it has changed */
function file<T>(f: string, make: (b: Buffer) => T): T | null {
  try { const s = statSync(f), k = kept.get(f); if (k && k.at === s.mtimeMs && k.size === s.size) return k.v as T;
    const v = make(readFileSync(f)); kept.set(f, { at: s.mtimeMs, size: s.size, v }); return v; } catch { return null; }
}
export const statFile = (p: SwProduct) => file(`${SNAP}/stat_${p}.json.gz`, (b) => JSON.parse(gunzipSync(b).toString()) as StatFile);
export function statDetail(p: SwProduct, k: string): StatDetail | null { if (!okKey(k)) return null; try { return JSON.parse(gunzipSync(readFileSync(`${SNAP}/stat_${p}/${detailName(k)}.json.gz`)).toString()) as StatDetail; } catch { return null; } }

/** the logins that may turn a switch on or off and give a newer file of the past years: one e-mail address a line in switch-users.txt. No file = nobody */
export function mayChange(request: Request): string | null {
  try { const c = signedIn(request), mail = typeof c?.email === "string" ? c.email.trim().toLowerCase() : "", l = readFileSync(USERS, "utf8").split(/\r?\n/).map((x) => x.trim().toLowerCase()).filter(Boolean); return mail && l.includes(mail) ? mail : null; } catch { return null; }
}

export const pastFile = (): Past | null => file(PAST, (b) => { const r = readPast(b.toString("utf8")); return "past" in r ? r.past : null; });
export const pastAt = () => { try { return new Date(statSync(PAST).mtimeMs).toISOString(); } catch { return null; } };
/** a newer file takes the place of the one in use, which is kept beside it with its time */
export function storePast(text: string) {
  mkdirSync(dirname(PAST), { recursive: true }); writeFileSync(`${PAST}.tmp`, text); if (existsSync(PAST)) renameSync(PAST, PAST.replace(/\.csv$/, `_until_${new Date().toISOString().slice(0, 19).replace(/[-:]/g, "")}.csv`)); renameSync(`${PAST}.tmp`, PAST);
}

/** the short board of a product with the figures behind every card and part. next = a change of Hold a quarter still to come (it counts from the next trading day) */
export function boardOut(p: SwProduct): BoardOut {
  const own = switchChanges(), q = quarterSw(), b = shortBoard(p, own, q), past = pastFile(), today = new Date().toISOString().slice(0, 10);
  const part = (x: PartNow, single: boolean): PartOut => ({ k: x.k, label: x.label, what: x.what, now: x.now, since: partSince(p, own, x, q), ...(x.fix ? { fix: x.fix } : {}), ...(x.tests?.[p] ? { tests: x.tests[p] } : {}), past: pastOf(past, p, `p:${x.k}`, single) });
  // a card turned as a whole is one line, a part its own
  const log: LogRow[] = []; for (const c of allChanges(own).filter((x) => x.p === p).reverse()) { const r: LogRow = { at: c.at, what: c.c ? cardLabel(c.c) : keyLabel(c.k), on: c.on, ...(c.note ? { note: c.note } : {}), ...(c.k === "quarter" ? { from: nextTradingDay(tradingDayOf(Date.parse(c.at))) } : {}) }; if (!log.some((x) => x.at === r.at && x.what === r.what)) log.push(r); }
  for (const c of p === "grid" ? q.grid : []) if (c.at && !own.some((x) => x.k === "quarter" && Math.abs(Date.parse(x.at) - Date.parse(c.at!)) <= 60000)) log.push({ at: c.at, what: "Hold a quarter", on: c.pos !== "off", from: c.from }); log.sort((x, y) => y.at.localeCompare(x.at));
  const n = p === "grid" ? q.grid.filter((c) => c.from > today).pop() : undefined;
  return { p, cards: b.cards.map((c) => { const parts = c.parts.map((x) => part(x, c.parts.length === 1)); return { k: c.k, label: c.label, now: c.now, since: parts.filter((x) => x.now === c.now).map((x) => x.since).sort().pop() ?? "", ...(c.tests ? { tests: c.tests } : {}), parts, past: pastOf(past, p, `c:${c.k}`, c.parts.length === 1) }; }),
    off: b.off.map((x) => part(x, true)), next: n ? { from: n.from, on: n.pos !== "off" } : null, stats: statFile(p), pastAt: pastAt(), log };
}
