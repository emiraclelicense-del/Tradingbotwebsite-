// The Golden rows (Golden Bounce / Break / Rebound / Reclaim from tv_trades with the same fixes, Part K readings, quiet days, H4 ADX,
// C1 bars, 1-minute and daily candles) read ONCE on this server and kept in memory: /api/golden-data sends this copy to the pages,
// and the connector (/api/mcp) uses the same copy (22 Dec, speed: before, each connector call read about 12 MB again, about 4 s).
// Kept on globalThis, so every route of this server process shares the one copy.
import { AsyncLocalStorage } from "node:async_hooks";
import { createClient } from "@supabase/supabase-js";
import { promisify } from "node:util";
import { brotliCompress, constants, gunzipSync, gzip } from "zlib";
import { addKm, computeGolden, gridForBo, gridSw, lastCandle, loadGolden, loadLive, type GoldenData } from "./golden-demos/engine";
import { boKeepable, boKey, boRows, gridTaken, type BoKeep } from "./golden-breakout/breakout";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { dayRanges } from "./day-ranges";
import { RECENT_DAYS, recentRows } from "./dashboard/demo-feed";
import { addDay, tradingDayOf, tradingDayStart } from "./trading-day";
import { qzOf } from "./golden-demos/quarter-switch";
import { quarterSw, quarterTops, storeTops } from "./quarter-store";
import { switchChanges } from "./switch-store";
import { pageCloses } from "./page-closes";
import { tvMark } from "./tv-mark";
import { dayStarts } from "./day-starts";

// 24 Dec (team, message 2, point 3): the Golden Grid point and taken / not taken of every Golden Breakout signal, stored at the
// minute of the signal in one file beside the two site folders (C:\sites\data\bo-points.json on the server), never worked out
// again. The first run stores every signal up to then as it is. Written only by the production server.
const BO_KEEP = process.env.BO_KEEP_FILE || join(process.cwd(), "..", "data", "bo-points.json");
function boKeep(d: GoldenData, gt: [number, number][] | undefined): BoKeep | undefined {
  if (!d.bo?.length || !gt) return undefined;
  let keep: BoKeep = {};
  try { if (existsSync(BO_KEEP)) keep = JSON.parse(readFileSync(BO_KEEP, "utf8")) as BoKeep; } catch { return undefined; }   // unreadable: work out as before, write nothing
  const rows = boRows(d.bo, gt, keep), now = Date.now();
  let add = 0;
  for (const r of rows) { const k = boKey(r); if (keep[k] || !boKeepable(r, now)) continue; keep[k] = [r.gp, r.taken ? 1 : 0]; add++; }
  if (add && process.env.NODE_ENV === "production" && existsSync(dirname(BO_KEEP))) {
    try { writeFileSync(BO_KEEP + ".tmp", JSON.stringify(keep)); renameSync(BO_KEEP + ".tmp", BO_KEEP); } catch { /* kept in memory for this copy; tried again next read */ }
  }
  return keep;
}

/** gz = gzip of the JSON; br = brotli of the same JSON (about 30 % smaller), made in the background after the copy is read */
export type Snap = { at: number; c?: number; v: string; body: Uint8Array; br?: Uint8Array; readAt: string };
type Store = { last: Snap | null; building: Promise<Snap> | null; buildingV?: string; brBusy: boolean };
const store: Store = ((globalThis as { __goldenSnap?: Store }).__goldenSnap ??= { last: null, building: null, brBusy: false });

export const SNAP_FRESH_MS = 60_000;

/** the time of the kept copy ("" = none yet): an answer worked out from an older copy is not reused */
export const goldenSnapReadAt = () => store.last?.readAt ?? "";

/** connector timing log (22 Dec): the time a tool call spends getting the Golden data */
export const toolTimer = new AsyncLocalStorage<{ dataMs: number }>();

const gz = promisify(gzip);   // on a worker thread: the server answers meanwhile

// 30 Dec (speed): the taken Golden Grid trades (gt) and the day tops (qt) of the whole copy took an engine run over every row since
// October at each read: the server stood still for about five seconds, every minute. The days before yesterday do not change: they are
// kept from the last run over every row (again after six hours, on a new trading day, another position of the quarter switch or
// any change in an old row), and only the rows of the last days are worked out (recentRows, as the demo feed).
type GridPart = { gt: [number, number][]; gb: [number, number][]; qt?: Record<string, number> };
const whole: { key: string; at: number; part: GridPart } = ((globalThis as { __goldenWhole?: { key: string; at: number; part: GridPart } }).__goldenWhole ??= { key: "", at: 0, part: { gt: [], gb: [] } });
// 31 Dec: worked out as the demo accounts book (asBooked: each trade with the switches of its own minute): the day tops qt are theirs, and the
// Golden Breakouts' Golden Grid point does not move with a switch turned today. The pages have their own day tops (qn)
const gridOne = (d0: GoldenData, how: "ahead" | "demo", d: GoldenData = { ...d0, asBooked: true }) => computeGolden(d, { days: "all", dFrom: "", dTo: "", tf: [], session: "all", side: "all", res: "all", strat: -1, demo: false, loading: false, ...gridSw(d), lp: null, qz: qzOf(d, how) });
const gbSend = (gt: [number, number][] | undefined, gb: [number, number][] | undefined) => (gt && gb && JSON.stringify(gb) !== JSON.stringify(gt) ? { gb } : {});
const gridRun = (d: GoldenData): GridPart => { const g = gridOne(d, "ahead"); return { gt: gridTaken(g.all), gb: gridTaken(gridForBo(g.all)), qt: g.quarter?.tops }; };
export function gridPart(d: GoldenData, keep = whole, now = Date.now()): GridPart {
  const day = addDay(tradingDayOf(now), -1), a = tradingDayStart(day);
  let h = 0, k = 0;   // a sum over every text and number of the old rows: a corrected old row starts the whole run again
  const add = (r: object) => { k++; for (const v of Object.values(r)) { const x = typeof v === "string" ? v : typeof v === "number" ? String(v) : ""; for (let i = 0; i < x.length; i++) h = (Math.imul(h, 31) + x.charCodeAt(i)) | 0; h = (Math.imul(h, 31) + 7) | 0; } };
  const sum = <T extends object>(L: T[], t: (x: T) => string) => { for (const x of L) if (Date.parse(t(x)) < a) add(x); };
  sum(d.script, (x) => x.touch); sum(d.skipped, (x) => x.touch); sum(d.brk, (x) => x.t); sum(d.rr.rb, (x) => x.trig); sum(d.rr.rc, (x) => x.trig);
  const key = JSON.stringify([day, d.qsw ?? null, d.swl ?? null, d.pc ?? null, k, h]);
  if (key !== keep.key || now - keep.at > 6 * 3600000) { const part = gridRun(d); keep.key = key; keep.at = now; keep.part = part; return part; }
  const r = gridRun({ ...recentRows(d, day), qt: keep.part.qt }), s = a / 1000, qt: Record<string, number> = {};
  for (const [k, v] of Object.entries(keep.part.qt ?? {})) if (k < day) qt[k] = v;
  for (const [k, v] of Object.entries(r.qt ?? {})) if (k >= day) qt[k] = v;
  return { gt: [...keep.part.gt.filter((x) => x[0] < s), ...r.gt.filter((x) => x[0] >= s)], gb: [...keep.part.gb.filter((x) => x[0] < s), ...r.gb.filter((x) => x[0] >= s)], qt };
}

async function build(v: string): Promise<Snap> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("no database settings");
  // the publishable key: exactly what a visitor's browser may read (no demo account trades)
  // 30 Dec: the candles' readings worked out here with the older candles from memory, as the light copy (the same answer), instead of a request to
  // /api/day-ranges that read all 130,000 candles again each time
  const o = { auth: { persistSession: false } }, svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const d = await loadGolden(createClient(url, key, o), { live: false, ...(svc ? { dayApi: () => dayRanges(createClient(url, svc, o), true).catch(() => null) } : {}) });
  if (d.error) throw new Error(d.error);
  // about 15 MB of JSON, about 2 MB gzip / 1.4 MB brotli
  // without the 1-minute and daily candles (/api/day-ranges failed): served, but not kept for a ?v= mark, so the next read tries again
  // 24 Dec Golden Breakout: the taken Golden Grid trades (Golden Grid as it runs) for the Golden Grid point, once here
  // 28 Dec note, part 2: with the position of the quarter switch (its money counts in the Side stop), and the day tops of that run
  let gt: [number, number][] | undefined, gb: [number, number][] | undefined;
  d.qsw = quarterSw(); d.swl = switchChanges(); d.pc = pageCloses();
  try {
    const g = gridPart(d);
    gt = d.bo?.length ? g.gt : undefined; gb = g.gb; d.qt = g.qt; storeTops(d.qt);
  } catch { gt = undefined; }
  d.qn = quarterTops(true);
  let bk: BoKeep | undefined;
  try { bk = boKeep(d, gt && (gb ?? gt)); } catch { bk = undefined; }
  const json = Buffer.from(JSON.stringify({ ...d, gt, ...gbSend(gt, gb), bk, starts: await dayStarts(), live: [] }));
  const snap: Snap = { at: Date.now(), c: lastCandle(d), v: d.four && d.d1 && Object.keys(d.d1).length ? v : "", body: new Uint8Array(await gz(json)), readAt: new Date().toISOString() };
  store.last = snap;
  // brotli on a worker thread, the gzip copy is served until it is ready (30 Dec: quality 5, half a second; the best quality, 11, kept one
  // processor busy for most of every minute)
  if (!store.brBusy) {
    store.brBusy = true;
    brotliCompress(json, { params: { [constants.BROTLI_PARAM_QUALITY]: 5, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: json.length } }, (err, out) => {
      store.brBusy = false;
      if (!err) snap.br = new Uint8Array(out);
    });
  }
  return snap;
}

/**
 * The kept copy. fresh: read again now. v: the copy of that mark of the TradingView rows (/api/tv-sync "sig").
 * c (29 Dec): the copy must reach this candle minute (a trade closed with it); a copy that ends before it is read again, once.
 * maxAgeMs: wait for a new read when the kept copy is older (default: never wait; an older copy is served and a new one read behind it).
 */
export async function goldenSnap(o: { fresh?: boolean; v?: string; maxAgeMs?: number; c?: number } = {}): Promise<Snap> {
  if (o.c && o.v && !o.fresh) {
    const ok = () => { const l = store.last; return l && l.v === o.v && (l.c ?? 0) >= o.c! ? l : null; };
    for (let i = 0; i < 4; i++) { const l = ok(); if (l) return l; if (!store.building) break; await store.building.catch(() => undefined); }
    return ok() ?? store.building ?? startBuild(o.v);
  }
  const v = o.v ?? "", last = store.last, age = last ? Date.now() - last.at : Infinity;
  const hit = last && !o.fresh && (v ? last.v === v : true) && (o.maxAgeMs == null || age <= o.maxAgeMs) ? last : null;
  // 28 Dec: a copy asked for no mark is read for the rows' last mark when the server knows it (those rows were stored before this read)
  if (hit && !v && age >= SNAP_FRESH_MS && !store.building) startBuild(tvMark()?.sig ?? "");
  if (hit) return hit;
  // 28 Dec (demo accounts, faster): a copy asked for a mark (v) is never one whose read began before that mark (its new rows could
  // be missing): a read running for no mark or another mark is waited for, then the rows are read again for this mark
  while (v && store.building && (store.buildingV ?? "") !== v) {
    await store.building.catch(() => undefined);
    if (store.last && store.last.v === v) return store.last;
  }
  return store.building ?? startBuild(v || (tvMark()?.sig ?? ""));
}
function startBuild(v: string): Promise<Snap> {
  // a light copy being read goes first (28 Dec): the work of a whole copy would hold it up for some seconds
  const p: Promise<Snap> = (light.building ? light.building.then(() => undefined, () => undefined).then(() => build(v)) : build(v)).finally(() => { if (store.building === p) { store.building = null; store.buildingV = ""; } });
  store.building = p; store.buildingV = v;
  p.catch(() => undefined);
  return p;
}

// ---------- 28 Dec: the demo feed's light copy ----------
// The feed (scripts/demo-feed.ts) needs only the rows of the last days (recentRows): this copy reads only those, keeps the older
// gold candles in memory and works out the Golden Grid point from the same rows: under a second instead of about five. Same shape
// as the whole copy, plain JSON (this server only reads it itself). The stored points of the Golden Breakout signals are read, never
// written here. key = the mark of the rows and the newest candle; maxAgeMs = a kept copy at most that old.
export type Light = { at: number; key: string; from: string; body: Uint8Array; readAt: string; v: string; ms: string };
const light: { last: Light | null; building: Promise<Light> | null; bKey: string } =
  ((globalThis as { __goldenLight?: { last: Light | null; building: Promise<Light> | null; bKey: string } }).__goldenLight ??= { last: null, building: null, bKey: "" });
async function readLight(from: string, starts = false): Promise<{ t0: number; d: GoldenData; json: Buffer; readAt: string; ms: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, svc = process.env.SUPABASE_SERVICE_ROLE_KEY ?? pub;
  if (!url || !pub || !svc) throw new Error("no database settings");
  const t0 = Date.now(), o = { auth: { persistSession: false } };
  let tDay = 0;
  const since = new Date(tradingDayStart(from) - (RECENT_DAYS + 1) * 86400000).toISOString();
  const all = await loadGolden(createClient(url, pub, o), { live: false, since, dayApi: () => dayRanges(createClient(url, svc, o), true).then((x) => { tDay = Date.now() - t0; return x; }) });
  if (all.error) throw new Error(all.error);
  if (!all.four || !all.d1 || !Object.keys(all.d1).length) throw new Error("no candles");
  all.qsw = quarterSw(); all.swl = switchChanges(); all.pc = pageCloses(); all.qt = quarterTops(); all.qn = quarterTops(true);
  const t1 = Date.now(), d = recentRows(all, from);
  const G = d.bo?.length ? gridOne(d, "demo").all : undefined, gt = G && gridTaken(G), gb = G && gridTaken(gridForBo(G));
  let bk: BoKeep | undefined;
  try { bk = gt && existsSync(BO_KEEP) ? (JSON.parse(readFileSync(BO_KEEP, "utf8")) as BoKeep) : undefined; } catch { bk = undefined; }
  const t2 = Date.now(), json = Buffer.from(JSON.stringify({ ...d, gt, ...gbSend(gt, gb), bk, ...(starts ? { starts: await dayStarts() } : {}), live: [] }));
  return { t0, d, json, readAt: all.readAt ?? new Date(t0).toISOString(), ms: `read ${t1 - t0} (day ${tDay}) points ${t2 - t1} json ${Date.now() - t2}` };
}
async function buildLight(from: string, v: string, key: string): Promise<Light> {
  const r = await readLight(from);
  return (light.last = { at: r.t0, key, from, body: new Uint8Array(r.json), readAt: r.readAt, v, ms: r.ms });
}

// ---------- 30 Dec: the dashboard's Today ----------
// The page Today shows only trades entered today, but read and worked out every row since October in the browser, again at every change:
// the browser stood still for about ten seconds each time. It now gets the light copy of today (the same figures, checked for the four
// products), a sixth of the size, one read per mark of the rows and candle minute, shared by every visitor.
type Page = { at: number; day: string; v: string; c: number; body: Uint8Array; readAt: string };
const page: { last: Page | null; building: Promise<Page> | null } = ((globalThis as { __goldenPage?: { last: Page | null; building: Promise<Page> | null } }).__goldenPage ??= { last: null, building: null });
export async function goldenPage(o: { v?: string; c?: number } = {}): Promise<Page> {
  const day = tradingDayOf(Date.now()), sig = tvMark()?.sig ?? "", v = o.v || sig;
  const ok = (l: Page | null) => !!l && l.day === day && (o.v ? l.v === o.v && l.c >= (o.c ?? 0) : l.v === v && Date.now() - l.at < SNAP_FRESH_MS);
  for (let i = 0; i < 4; i++) { if (ok(page.last)) return page.last!; if (!page.building) break; await page.building.catch(() => undefined); }
  if (page.building) return page.building;
  const p: Promise<Page> = (light.building ? light.building.then(() => undefined, () => undefined) : Promise.resolve()).then(async () => {
    const r = await readLight(day, true); return (page.last = { at: r.t0, day, v, c: lastCandle(r.d), body: new Uint8Array(await gz(r.json)), readAt: r.readAt });
  }).finally(() => { if (page.building === p) page.building = null; });
  page.building = p; p.catch(() => undefined);
  return p;
}
export async function goldenLight(o: { from: string; v?: string; m1?: string; maxAgeMs?: number }): Promise<Light> {
  const v = o.v ?? "", key = `${o.from}|${v}|${o.m1 ?? ""}`;
  const ok = (l: Light | null) => !!l && l.from === o.from && (v ? l.key === key : Date.now() - l.at <= (o.maxAgeMs ?? 0));
  // never a copy whose read began before this mark (its new rows could be missing): a read for another mark is waited for
  while (light.building && (light.bKey !== key || !v)) { await light.building.catch(() => undefined); if (ok(light.last)) return light.last!; }
  if (ok(light.last)) return light.last!;
  if (light.building) return light.building;
  const p: Promise<Light> = buildLight(o.from, v, key).finally(() => { if (light.building === p) { light.building = null; light.bKey = ""; } });
  light.building = p; light.bKey = key; p.catch(() => undefined);
  return p;
}

/**
 * The connector's Golden data: the kept copy (at most about 90 s old) + the demo account trades read with the given client,
 * the same way the pages get it (loadGoldenFast). Each call gets its own parsed copy. Falls back to a full read on any failure.
 */
export async function goldenForTools(db: Parameters<typeof loadGolden>[0]): Promise<GoldenData> {
  const t0 = Date.now();
  try {
    return await goldenForToolsRead(db);
  } finally {
    const s = toolTimer.getStore();
    if (s) s.dataMs += Date.now() - t0;
  }
}
// 31 Dec: the switches as they stand at the question, also when the kept copy was read just before one was turned
export const swNow = () => ({ qsw: quarterSw(), swl: switchChanges(), pc: pageCloses() });
async function goldenForToolsRead(db: Parameters<typeof loadGolden>[0]): Promise<GoldenData> {
  try {
    const [snap, lv] = await Promise.all([goldenSnap({ maxAgeMs: 90_000 }), loadLive(db)]);
    const d = JSON.parse(gunzipSync(snap.body).toString("utf8")) as GoldenData;
    if (!d || !Array.isArray(d.script) || d.error) throw new Error(d?.error || "no data");
    addKm(d.km, d.seen);
    return { ...d, ...swNow(), live: lv.live, error: lv.error };
  } catch {
    return { ...(await loadGolden(db)), ...swNow() };
  }
}
