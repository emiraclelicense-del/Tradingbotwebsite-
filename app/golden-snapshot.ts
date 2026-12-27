// The Golden rows (Golden Bounce / Break / Rebound / Reclaim from tv_trades with the same fixes, Part K readings, quiet days, H4 ADX,
// C1 bars, 1-minute and daily candles) read ONCE on this server and kept in memory: /api/golden-data sends this copy to the pages,
// and the connector (/api/mcp) uses the same copy (22 Dec, speed: before, each connector call read about 12 MB again, about 4 s).
// Kept on globalThis, so every route of this server process shares the one copy.
import { AsyncLocalStorage } from "node:async_hooks";
import { createClient } from "@supabase/supabase-js";
import { brotliCompress, constants, gunzipSync, gzipSync } from "zlib";
import { addKm, computeGolden, GRID_SW, loadGolden, loadLive, type GoldenData } from "./golden-demos/engine";
import { boKeepable, boKey, boRows, gridTaken, type BoKeep } from "./golden-breakout/breakout";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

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
export type Snap = { at: number; v: string; body: Uint8Array; br?: Uint8Array; readAt: string };
type Store = { last: Snap | null; building: Promise<Snap> | null; buildingV?: string; brBusy: boolean };
const store: Store = ((globalThis as { __goldenSnap?: Store }).__goldenSnap ??= { last: null, building: null, brBusy: false });

export const SNAP_FRESH_MS = 60_000;

/** the time of the kept copy ("" = none yet): an answer worked out from an older copy is not reused */
export const goldenSnapReadAt = () => store.last?.readAt ?? "";

/** connector timing log (22 Dec): the time a tool call spends getting the Golden data */
export const toolTimer = new AsyncLocalStorage<{ dataMs: number }>();

async function build(v: string): Promise<Snap> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("no database settings");
  // the publishable key: exactly what a visitor's browser may read (no demo account trades)
  const d = await loadGolden(createClient(url, key, { auth: { persistSession: false } }), { live: false });
  if (d.error) throw new Error(d.error);
  // about 15 MB of JSON, about 2 MB gzip / 1.4 MB brotli
  // without the 1-minute and daily candles (/api/day-ranges failed): served, but not kept for a ?v= mark, so the next read tries again
  // 24 Dec Golden Breakout: the taken Golden Grid trades (Golden Grid as it runs) for the Golden Grid point, once here
  let gt: [number, number][] | undefined;
  try { gt = d.bo?.length ? gridTaken(computeGolden(d, { days: "all", dFrom: "", dTo: "", tf: [], session: "all", side: "all", res: "all", strat: -1, demo: false, loading: false, ...GRID_SW, lp: null }).all) : undefined; } catch { gt = undefined; }
  let bk: BoKeep | undefined;
  try { bk = boKeep(d, gt); } catch { bk = undefined; }
  const json = Buffer.from(JSON.stringify({ ...d, gt, bk, live: [] }));
  const snap: Snap = { at: Date.now(), v: d.four && d.d1 && Object.keys(d.d1).length ? v : "", body: new Uint8Array(gzipSync(json)), readAt: new Date().toISOString() };
  store.last = snap;
  // brotli at its best quality takes some seconds: done on a worker thread, the gzip copy is served until it is ready
  if (!store.brBusy) {
    store.brBusy = true;
    brotliCompress(json, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: json.length } }, (err, out) => {
      store.brBusy = false;
      if (!err) snap.br = new Uint8Array(out);
    });
  }
  return snap;
}

/**
 * The kept copy. fresh: read again now. v: the copy of that mark of the TradingView rows (/api/tv-sync "sig").
 * maxAgeMs: wait for a new read when the kept copy is older (default: never wait; an older copy is served and a new one read behind it).
 */
export async function goldenSnap(o: { fresh?: boolean; v?: string; maxAgeMs?: number } = {}): Promise<Snap> {
  const v = o.v ?? "", last = store.last, age = last ? Date.now() - last.at : Infinity;
  const hit = last && !o.fresh && (v ? last.v === v : true) && (o.maxAgeMs == null || age <= o.maxAgeMs) ? last : null;
  if (hit && !v && age >= SNAP_FRESH_MS && !store.building) startBuild("");
  if (hit) return hit;
  // 28 Dec (demo accounts, faster): a copy asked for a mark (v) is never one whose read began before that mark (its new rows could
  // be missing): a read running for no mark or another mark is waited for, then the rows are read again for this mark
  while (v && store.building && (store.buildingV ?? "") !== v) {
    await store.building.catch(() => undefined);
    if (store.last && store.last.v === v) return store.last;
  }
  return store.building ?? startBuild(v);
}
function startBuild(v: string): Promise<Snap> {
  const p: Promise<Snap> = build(v).finally(() => { if (store.building === p) { store.building = null; store.buildingV = ""; } });
  store.building = p; store.buildingV = v;
  p.catch(() => undefined);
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
async function goldenForToolsRead(db: Parameters<typeof loadGolden>[0]): Promise<GoldenData> {
  try {
    const [snap, lv] = await Promise.all([goldenSnap({ maxAgeMs: 90_000 }), loadLive(db)]);
    const d = JSON.parse(gunzipSync(snap.body).toString("utf8")) as GoldenData;
    if (!d || !Array.isArray(d.script) || d.error) throw new Error(d?.error || "no data");
    addKm(d.km);
    return { ...d, live: lv.live, error: lv.error };
  } catch {
    return loadGolden(db);
  }
}
