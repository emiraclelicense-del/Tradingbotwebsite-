// 30 Dec (team note, point 3): the figures of every card, part and switched-off switch of one product, worked out on the server outside the
// website's own process (the VPS task GoldenSwitchSnap bundles this file from the running site's folder and runs the three products one after
// the other every few minutes). Reads the Golden data from the site and works out the product as it is and with each switch the other way;
// writes <out>/stat_<product>.json.gz (the rows) and <out>/stat_<product>/<card or part>.json.gz (its days and trades), which
// /api/switch-stats serves.
// The past days of a run are kept (<out>/runs_<product>/) and only the last days are worked out again; a kept run counts only while the
// product as it is still has the same trades up to that day, and it is worked out whole again once a day, the oldest first.
// usage: node switch-snap.mjs <grid|harvest|signals> <out dir> [data url]
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { addKm, dropRowCache, type GoldenData } from "../app/golden-demos/engine";
import type { PTrade } from "../app/golden-demos/planner";
import { boardOf, compare, dayTopsNow, itemsOf, lineOf, planTrades, recentTrades, STAT_FROM, todayOf, type Line } from "../app/switch-cards/stats";
import { PRODUCTS3 } from "../app/switch-cards/short";
import { detailName, type StatDetail, type StatFile } from "../app/switch-cards/stat-file";
import { keysTo, spanOf } from "../app/golden-compass/period";
import type { SwFile, SwRow } from "../app/golden-compass/shape";
import type { SwProduct } from "../app/golden-demos/switch-log";
import { addDay, tradingDayStart } from "../app/trading-day";

(globalThis as { WebSocket?: unknown }).WebSocket ??= class {};
const [p, out, url = "http://127.0.0.1:3000/api/golden-data"] = process.argv.slice(2) as [SwProduct, string, string?];
if (!PRODUCTS3.includes(p) || !out) { console.error("usage: switch-snap <grid|harvest|signals> <out dir> [data url]"); process.exit(2); }
// seconds from the start in which another whole run may still begin (the task stops a product after 400 s)
const WHOLE_UNTIL = Number(process.env.WHOLE_UNTIL || 200);

const t0 = Date.now(), secs = () => (Date.now() - t0) / 1000;
const res = await fetch(url, { headers: { "accept-encoding": "gzip" } });
if (!res.ok) { console.error(`golden-data ${res.status}`); process.exit(1); }
const at = res.headers.get("x-read-at") || new Date().toISOString(), data = (await res.json()) as GoldenData;
if (!Array.isArray(data.script) || !data.script.length) { console.error("golden-data: no rows"); process.exit(1); }
addKm(data.km, data.seen); data.live = [];

const RUNS = `${out}/runs_${p}`, DET = `${out}/stat_${p}`; for (const d of [RUNS, DET]) mkdirSync(d, { recursive: true });
const put = (f: string, x: unknown) => { writeFileSync(`${f}.tmp`, gzipSync(Buffer.from(JSON.stringify(x)), { level: 4 })); renameSync(`${f}.tmp`, f); };
const get = <T,>(f: string): T | null => { try { return existsSync(f) ? (JSON.parse(gunzipSync(readFileSync(f)).toString()) as T) : null; } catch { return null; } };
const day = todayOf(), dayMs = tradingDayStart(day), FROM = tradingDayStart(STAT_FROM);
type Kept = { id: string; day: string; base: string; P: PTrade[] };

const base = planTrades(p, data, {});
// 31 Dec: the day tops of that run, for the pages (quarter-store.ts)
if (p === "grid") { const t = dayTopsNow(data), f = `${out}/quarter-tops-now.json`; if (t && Object.keys(t).length) { writeFileSync(`${f}.tmp`, JSON.stringify(t)); renameSync(`${f}.tmp`, f); } }
dropRowCache(data);
const before = (P: PTrade[], d: string) => { const m = tradingDayStart(d); return P.filter((t) => t.s0 * 60000 < m); };
const hashes = new Map<string, string>(), baseHash = (d: string) => { let h = hashes.get(d); if (!h) hashes.set(d, (h = createHash("sha1").update(JSON.stringify(before(base, d))).digest("hex"))); return h; };
const items = itemsOf(boardOf(p, data)), kept = new Map<string, Kept>(), whole = new Set<string>();
const name = (id: string) => createHash("sha1").update(id).digest("hex").slice(0, 16);
// one run for every different set (a card of one part and the part are the same set)
const sets = new Map(items.map((x) => [x.id, x.set]));
for (const id of sets.keys()) { const k = get<Kept>(`${RUNS}/${name(id)}.json.gz`); if (k && k.id === id && k.day <= day && dayMs - tradingDayStart(k.day) <= 4 * 86400000 && k.base === baseHash(k.day)) kept.set(id, k); }
const now = new Map<string, PTrade[]>();
for (const id of [...sets.keys()].filter((x) => kept.get(x)?.day !== day).sort((a, b) => (kept.get(a)?.day ?? "").localeCompare(kept.get(b)?.day ?? ""))) {
  if (secs() > WHOLE_UNTIL) break;
  const P = planTrades(p, data, sets.get(id)!); dropRowCache(data); now.set(id, P); whole.add(id);
  const k: Kept = { id, day, base: baseHash(day), P: before(P, day) }; put(`${RUNS}/${name(id)}.json.gz`, k);
}
for (const [id, k] of kept) if (!now.has(id)) { now.set(id, [...k.P, ...recentTrades(p, data, sets.get(id)!, k.day)]); dropRowCache(data); k.P = []; }

const LB = lineOf(p, base, data, FROM, Infinity), TB = lineOf(p, base, data, dayMs, Infinity), lines = new Map<string, [Line, Line]>();
const old = get<StatFile>(`${out}/stat_${p}.json.gz`), file: StatFile = { p, at, day, from: STAT_FROM, items: {} };
for (const x of items) {
  const P = now.get(x.id); if (!P) { const o = old?.items[x.k]; if (o) file.items[x.k] = o; continue; }
  let L = lines.get(x.id); if (!L) lines.set(x.id, (L = [lineOf(p, P, data, FROM, Infinity), lineOf(p, P, data, dayMs, Infinity)]));
  const since = x.now ? compare(LB, L[0]) : compare(L[0], LB), today = x.now ? compare(TB, L[1]) : compare(L[1], TB);
  file.items[x.k] = { today: today.row, since: since.row, at }; put(`${DET}/${detailName(x.k)}.json.gz`, { k: x.k, at, today: today.days, since: since.days } satisfies StatDetail);
}
put(`${out}/stat_${p}.json.gz`, file);
// 31 Dec (Golden Compass): every card and switched-off switch in every day, week and month since 26 October, each period worked out from its own
// start as the cards' Today. A period that is over is kept while the product's trades up to its end are the same
{
  const f = `${out}/per_${p}.json.gz`, was = get<SwFile & { marks: Record<string, Record<string, string>> }>(f), b = boardOf(p, data), PER_UNTIL = Number(process.env.PER_UNTIL || 330);
  const LOTS = new Set(["trend_lots", "time_lots", "b24", "bo2", "harvest_plan", "s2", "s6b", "hl", "af", "day4", "omd", "room", "size", "bsz", "zl", "hp1", "hp2", "hp3", "hp4", "htop", "hcw", "hrm45", "hbo5", "r24", "bo3", "m4l", "gx"]);
  const list = [...b.cards.map((c) => ({ k: c.k, name: c.label, now: c.now, id: `c:${c.k}` })), ...b.off.map((c) => ({ k: c.k, name: c.label, now: false, id: `p:${c.k}` }))];
  const per: SwFile["per"] = {}, marks: Record<string, Record<string, string>> = {}, byK = new Map(items.map((x) => [x.k, x])); let made = 0, left = 0;
  const worst = (l: Line) => { let v = 0; for (const u of l.day.values()) if (u < v) v = u; return r2(v); }, r2 = (v: number) => Math.round(v * 100) / 100;
  for (const key of keysTo(day).reverse()) {
    const [a, z] = spanOf(key), over = z < day, from = tradingDayStart(a), to = key === "all" ? Infinity : tradingDayStart(addDay(z, 1)); let BL: Line | null = null; per[key] = {}; marks[key] = {};
    for (const x of list) {
      const it = byK.get(x.id), P = it && now.get(it.id), mark = it && over ? createHash("sha1").update(`1|${it.id}|${it.now}|${baseHash(addDay(z, 1))}`).digest("hex").slice(0, 12) : "", old1 = was?.per[key]?.[x.k];
      if (over && old1 && was.marks[key]?.[x.k] === mark) { per[key][x.k] = old1; marks[key][x.k] = mark; continue; }
      if (!it || !P || secs() > PER_UNTIL) { left++; if (old1) per[key][x.k] = old1; continue; }
      const pair = lines.get(it.id), L: Line = pair && key === "all" ? pair[0] : pair && key === day ? pair[1] : lineOf(p, P, data, from, to), M: Line = BL ?? (key === "all" ? LB : key === day ? TB : lineOf(p, base, data, from, to)); BL = M;
      const [on, off] = it.now ? [M, L] : [L, M], c = compare(on, off).row; made++;
      per[key][x.k] = [c.on.usd, c.off.usd, c.on.fall, c.off.fall, worst(on), worst(off), c.skipped, c.taken, c.changed] satisfies SwRow; if (over) marks[key][x.k] = mark;
    }
  }
  put(f, { p, at, items: list.map(({ k, name, now: n }) => ({ k, name, now: n, ...(LOTS.has(k) ? { lots: true } : {}) })), per, marks });
  console.log(`periods: ${made} worked out, ${left} left`);
}
// runs of sets that are on no card any more
const names = new Set([...sets.keys()].map((id) => `${name(id)}.json.gz`)); for (const f of readdirSync(RUNS)) if (!names.has(f)) unlinkSync(`${RUNS}/${f}`);
console.log(`${new Date().toISOString()} ${p}: ${items.length} cards and switches, ${Object.keys(file.items).length} with figures, ${whole.size} whole runs, ${now.size - whole.size} from kept days, data ${at}, ${Math.round(secs())} s, ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
