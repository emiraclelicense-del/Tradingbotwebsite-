// Golden Compass (31 Dec, team note): the figures of the page, worked out on the server outside the website's own process (the VPS task
// GoldenCompass bundles this file from the running site's folder). /api/compass only serves what stands in <out>.
//   whole   the closed days of the four strategies since 26 October: zones_<p>.json.gz, traded_<p>.json.gz. Worked out only when a row of
//           a closed day, a switch, the day or the code has changed (else it ends at once), and once more after the close with the total check of that
//           day (checks/<day>_<p>.json), which is kept
//   today   the day now from the light copy, every minute: head.json.gz (the day's zones, what was traded, the account on the way)
// usage: node compass-snap.mjs <whole|today> <out dir> [site url] [switch figures' dir]
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { addKm, dropRowCache, type GoldenData } from "../app/golden-demos/engine";
import { minutePx } from "../app/golden-demos/four";
import type { PTrade } from "../app/golden-demos/planner";
import { asBookedData, buildOne, fallsOf } from "../app/golden-compass/build";
import { runCheck } from "../app/golden-compass/check";
import { keysTo, keyOf, periods, plus, spanOf } from "../app/golden-compass/period";
import { readRules, ruleFinder } from "../app/golden-compass/rule-names";
import { CPS, FIRST, type Booked, type CP, type Falls, type Head, type KeptCheck, type SwFile, type TestCard, type Zones } from "../app/golden-compass/shape";
import { tradingDayEnd, tradingDayOf, tradingDayStart } from "../app/trading-day";
import { putFile } from "./put-file";

(globalThis as { WebSocket?: unknown }).WebSocket ??= class {};
const [how, out, site = "http://127.0.0.1:3000", swDir = "C:\\sites\\data\\swsnap"] = process.argv.slice(2);
if ((how !== "whole" && how !== "today") || !out) { console.error("usage: compass-snap <whole|today> <out dir> [site url] [switch dir]"); process.exit(2); }
mkdirSync(`${out}/checks`, { recursive: true });
const t0 = performance.now(), secs = () => Math.round((performance.now() - t0) / 100) / 10;
const put = (f: string, x: unknown) => putFile(`${out}/${f}`, gzipSync(Buffer.from(JSON.stringify(x)), { level: 6 }));
const get = <T,>(f: string): T | null => { try { return existsSync(f) ? (JSON.parse(gunzipSync(readFileSync(f)).toString()) as T) : null; } catch { return null; } };
const json = <T,>(f: string, none: T): T => { try { return JSON.parse(readFileSync(`${out}/${f}`, "utf8")) as T; } catch { return none; } };
type Traded = { booked: Booked; T: PTrade[]; falls: Falls };
type Mark = { mark: string; at: string; day: string; zones: Record<CP, string> };

async function read(path: string): Promise<{ data: GoldenData; at: string }> {
  const r = await fetch(`${site}/api/golden-data${path}`, { headers: { "accept-encoding": "gzip" } }); if (!r.ok) throw new Error(`golden-data ${r.status}`);
  const at = r.headers.get("x-read-at") || new Date().toISOString(), data = (await r.json()) as GoldenData; if (!Array.isArray(data.script)) throw new Error("golden-data: no rows");
  addKm(data.km, data.seen); data.live = []; return { data, at };
}
const sha = (x: unknown) => createHash("sha1").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex").slice(0, 16);

async function whole() {
  const { data, at } = await read(""), day = tradingDayOf(Date.parse(at)), end = tradingDayStart(day), old = json<Mark | null>("whole.json", null);
  // the rows of the closed days, the switches and the day: the same = nothing to work out
  const before = <T,>(l: T[], t: (x: T) => string) => l.filter((x) => Date.parse(t(x)) < end), h = createHash("sha1");
  for (const l of [before(data.script, (x) => x.touch), before(data.skipped, (x) => x.touch), before(data.brk, (x) => x.t), before(data.rr.rb, (x) => x.trig), before(data.rr.rc, (x) => x.trig), (data.bo ?? []).filter((x) => x.t * 1000 < end)]) h.update(JSON.stringify(l));
  // a new version of the code (this bundle) works the closed days out again too
  h.update(JSON.stringify([sha(readFileSync(process.argv[1], "utf8")), day, data.swl ?? null, data.qsw ?? null, data.pc ?? null])); const mark = h.digest("hex");
  let zones: Record<CP, string> | null = old && old.mark === mark ? old.zones : null;
  if (!zones) {
    const B = asBookedData(data), clear = () => { dropRowCache(data); dropRowCache(B); }, keys = keysTo(day).filter((k) => spanOf(k)[1] < day), z = {} as Record<CP, string>, took: string[] = [];
    for (const p of CPS) {
      const t1 = performance.now(), b = buildOne(p, data, B, FIRST, clear), days: Zones["days"] = {}; for (const [d, l] of Object.entries(b.zones.days)) if (d < day) days[d] = l;
      const zs: Zones = { ...b.zones, days }, name = sha(zs), booked: Booked = {}; for (const [d, v] of Object.entries(b.booked)) if (d < day) booked[d] = v; z[p] = name;
      const T = b.T.filter((t) => t.day < day); if (old?.zones[p] !== name || !existsSync(`${out}/zones_${p}.json.gz`)) put(`zones_${p}.json.gz`, zs);
      put(`traded_${p}.json.gz`, { booked, T, falls: fallsOf(T, data.four, keys) } satisfies Traded); took.push(`${p} ${Math.round((performance.now() - t1) / 100) / 10}`);
    }
    zones = z; putFile(`${out}/whole.json`, JSON.stringify({ mark, at, day, zones } satisfies Mark));
    console.log(`${new Date().toISOString()} whole: ${took.join(", ")} s, data ${at}, all ${secs()} s, ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
  }
  // the total check of the last closed day, once: when the switch figures of a time after its close are there (or two hours after it)
  const g = get<Zones>(`${out}/zones_grid.json.gz`), last = g && Object.keys(g.days).sort().pop(); if (!last || last >= day) return;
  const rules = ruleFinder(readRules((() => { try { return readFileSync(`${out}/rule_names.csv`, "utf8"); } catch { return ""; } })())), tests = json<TestCard[]>("tests.json", []), shut = tradingDayEnd(last);
  for (const p of CPS) {
    const f = `checks/${last}_${p}.json`; if (existsSync(`${out}/${f}`)) continue;
    const sw = p === "breakout" ? null : get<SwFile>(`${swDir}/per_${p}.json.gz`); if (p !== "breakout" && (!sw || Date.parse(sw.at) < shut) && Date.now() < shut + 2 * 3600000) continue;
    const zs = p === "grid" ? g : get<Zones>(`${out}/zones_${p}.json.gz`), t = get<Traded>(`${out}/traded_${p}.json.gz`); if (!zs || !t) continue;
    const res = runCheck({ p, per: periods(Object.keys(g.days)), today: last, first: FIRST, days: new Map(Object.entries(zs.days)), ruleOf: (r) => rules(zs.reasons[r[7]] ?? "").name, booked: t.booked,
      sw: p === "breakout" ? [] : sw ? sw.items.flatMap((item) => (sw.per.all?.[item.k] ? [{ item, row: sw.per.all[item.k] }] : [])) : null, tests, gaps: gapsOf(data, Object.keys(g.days)) });
    putFile(`${out}/${f}`, JSON.stringify({ day: last, at: new Date().toISOString(), out: res } satisfies KeptCheck)); console.log(`${new Date().toISOString()} check of ${last}, ${p}: ${res.must.length} to do, ${res.maybe.length} to consider`);
  }
}
/** the weekdays on which gold was traded (1-minute candles) and no zone is there */
function gapsOf(data: GoldenData, have: string[]): string[] {
  const px = minutePx(data.four), H = new Set(have), n = new Map<string, number>(); if (!px) return [];
  for (let i = 0; i < px.c.length; i++) if (!Number.isNaN(px.c[i])) { const d = tradingDayOf((px.pb + i) * 60000); n.set(d, (n.get(d) ?? 0) + 1); }
  const last = [...H].sort().pop() ?? FIRST; return [...n].filter(([d, k]) => d >= FIRST && d < last && k >= 300 && !H.has(d)).map(([d]) => d).sort();
}

async function today() {
  const w = json<Mark | null>("whole.json", null); if (!w) { console.log("today: the closed days are not there yet"); return; }
  const { data, at } = await read("?page=today"), day = tradingDayOf(Date.parse(at)), B = asBookedData(data), clear = () => { dropRowCache(data); dropRowCache(B); };
  if (w.day !== day) { console.log(`today: the closed days are of ${w.day}, waiting for ${day}`); }
  // right after the close the day before still comes from this copy, until its closed days are worked out
  const from = w.day < day ? w.day : day, px = minutePx(data.four); let price: Head["price"] = null; if (px) for (let i = px.c.length - 1; i >= 0; i--) if (!Number.isNaN(px.c[i])) { price = [px.c[i], px.pb + i + 1]; break; }
  const head: Partial<Head> & Pick<Head, "booked" | "falls" | "now" | "marks"> = { booked: {} as Head["booked"], falls: {} as Head["falls"], now: {} as Head["now"], marks: w.zones }, have = new Set<string>(), took: string[] = [];
  const run = new Set<string>(); for (let d = from; d <= day; d = plus(d, 1)) for (const s of ["day", "week", "month", "all"] as const) run.add(keyOf(s, d));
  for (const p of CPS) {
    const t1 = performance.now(), c = get<Traded>(`${out}/traded_${p}.json.gz`), b = buildOne(p, data, B, from, clear); if (!c) throw new Error(`no traded_${p}`);
    const booked: Booked = {}; for (const [d, v] of [...Object.entries(c.booked).filter(([d]) => d < from), ...Object.entries(b.booked)]) { booked[d] = v; }
    head.booked[p] = booked; head.now[p] = { reasons: b.zones.reasons, days: b.zones.days };
    head.falls[p] = { ...c.falls, ...fallsOf([...c.T.filter((t) => t.day < from), ...b.T], data.four, [...run]) }; took.push(`${p} ${Math.round((performance.now() - t1) / 100) / 10}`);
    if (p === "grid") for (const d of Object.keys(b.zones.days)) have.add(d);
  }
  const closed = Object.keys(get<Zones>(`${out}/zones_grid.json.gz`)?.days ?? {}), traded = !!px && price != null && tradingDayOf((price[1] - 1) * 60000) === day;
  // today is the trading day now when it has zones or gold is traded in it; else the last day with zones
  const days = [...new Set([...closed, ...have, ...(traded ? [day] : [])])].sort();
  put("head.json.gz", { ...head, at, closedAt: w.at, today: days[days.length - 1] ?? day, days, gaps: gapsOf(data, days), price } as Head);
  console.log(`${new Date().toISOString()} today ${day}: ${took.join(", ")} s, data ${at}, all ${secs()} s, ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
}
await (how === "whole" ? whole() : today());
