// 23 Dec note 6 (switch cards): the switch flips worked out off the page's main thread (the page stays usable; on a phone
// about two seconds a switch). The page sends the data, the job (product + its switches) and the period; the worker answers one
// switch at a time and keeps what it worked out, so a new period is answered at once and a minute's new rows do not start again.
import { addKm, dropRowCache, type GoldenData } from "../golden-demos/engine";
import { didOf, figOf, runOf, type Did, type Fig, type Run } from "./compute";
import { flipOf, onOf, type CardProduct } from "./list";
import { decodeSnap, type SnapFile } from "./snap-format";
import type { LotsMode } from "../golden-demos/lots-bar";

type Job = { key: string; p: CardProduct; f: Record<string, unknown>; keys: string[] };
export type FlipMsg = { type: "data"; data: GoldenData } | { type: "job"; job: Job } | { type: "per"; from: number; to: number; lots?: LotsMode } | { type: "snap"; snap: SnapFile };
export type FlipRes = { k: string; on: Fig; off: Fig; did: Did };
export type FlipOut = { type: "err"; job: string; msg: string } | { type: "base"; job: string; fig: Fig; at: string } | { type: "res"; job: string; per: string; res: FlipRes[]; done: number; total: number; at: string };

const ctx = self as unknown as { postMessage(m: FlipOut): void; onmessage: ((e: MessageEvent<FlipMsg>) => void) | null };
let data: GoldenData | null = null, job: Job | null = null, from = 0, to = Infinity, lots: LotsMode = "page";
// the runs of the current job: the switches as they are, and each switch the other way
let base: Run | null = null, flips = new Map<string, Run>(), at = "", timer: ReturnType<typeof setTimeout> | null = null;
// 24 Dec (A1): the server's runs of the product's own board (snap-format.ts); used for that board instead of working it out here
let snap: { f: string; keys: string; at: string; base: Run; flips: Map<string, Run> } | null = null;
// (a copy older than 30 minutes is not used: the server task stopped, the page works the board out itself as before)
const SNAP_MAX_AGE = 30 * 60_000;
const snapFits = () => !!snap && !!job && Date.now() - Date.parse(snap.at) < SNAP_MAX_AGE && snap.f === JSON.stringify(job.f) && snap.keys === JSON.stringify(job.keys);
const perKey = () => `${from}|${to}|${lots}`;
const resOf = (k: string): FlipRes | null => {
  const r = flips.get(k);
  if (!r || !base || !job || !data) return null;
  // a set key ("a=1,b=0"): "on" = that setting, "off" = the switches as they are
  const on = !k.includes("=") && onOf(job.f, k), A = on ? base : r, B = on ? r : base;
  return { k, on: figOf(A, data, from, to, lots), off: figOf(B, data, from, to, lots), did: didOf(A, B, from, to) };
};
const sendAll = () => {
  if (!job || !data || !base) return;
  ctx.postMessage({ type: "base", job: job.key, fig: figOf(base, data, from, to, lots), at });
  const res = job.keys.map(resOf).filter((x): x is FlipRes => !!x);
  ctx.postMessage({ type: "res", job: job.key, per: perKey(), res, done: flips.size, total: job.keys.length, at });
};
const step = () => {
  timer = null;
  try { step0(); } catch (e) { if (job) ctx.postMessage({ type: "err", job: job.key, msg: String((e as Error)?.stack ?? e).slice(0, 600) }); }
};
const step0 = () => {
  if (!job || !data) return;
  if (!base) { base = runOf(job.p, data, job.f); at = new Date().toISOString(); sendAll(); timer = setTimeout(step, 0); return; }
  const k = job.keys.find((x) => !flips.has(x));
  if (!k) return;
  flips.set(k, runOf(job.p, data, flipOf(job.f, k)));
  dropRowCache(data);   // 24 Dec: the rows of each setting are not kept (memory)
  const r = resOf(k);
  if (r) ctx.postMessage({ type: "res", job: job.key, per: perKey(), res: [r], done: flips.size, total: job.keys.length, at });
  timer = setTimeout(step, 0);
};
const restart = () => {
  if (timer) { clearTimeout(timer); timer = null; }
  if (snapFits()) { base = snap!.base; flips = new Map(snap!.flips); at = snap!.at; sendAll(); return; }
  base = null; flips = new Map(); timer = setTimeout(step, 0);
};

ctx.onmessage = (e) => {
  const m = e.data;
  // the K readings live in the engine module (loadGoldenFast fills them on the page): fill this worker's copy too
  if (m.type === "data") { data = m.data; addKm(data.km, data.seen); if (job) restart(); }
  else if (m.type === "job") { if (job?.key === m.job.key) return; job = m.job; if (data) restart(); }
  else if (m.type === "snap") {
    // a newer server copy for this board replaces the figures; a copy for another board (or older code) is kept, not used
    if (snap && m.snap.at <= snap.at) return;
    const d = decodeSnap(m.snap);
    snap = { f: m.snap.f, keys: JSON.stringify(m.snap.keys), at: m.snap.at, base: d.base, flips: d.flips };
    if (data && snapFits()) restart();
  }
  else { from = m.from; to = m.to; lots = m.lots ?? "page"; sendAll(); }
};
