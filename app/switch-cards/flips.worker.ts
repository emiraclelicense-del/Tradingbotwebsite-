// Kaiser 23 Dec note 6 (switch cards): the switch flips worked out off the page's main thread (the page stays usable; on a phone
// about two seconds a switch). The page sends the data, the job (product + its switches) and the period; the worker answers one
// switch at a time and keeps what it worked out, so a new period is answered at once and a minute's new rows do not start again.
import { addKm, type GoldenData } from "../golden-demos/engine";
import { didOf, figOf, runOf, type Did, type Fig, type Run } from "./compute";
import { flipOf, onOf, type CardProduct } from "./list";

type Job = { key: string; p: CardProduct; f: Record<string, unknown>; keys: string[] };
export type FlipMsg = { type: "data"; data: GoldenData } | { type: "job"; job: Job } | { type: "per"; from: number; to: number };
export type FlipRes = { k: string; on: Fig; off: Fig; did: Did };
export type FlipOut = { type: "err"; job: string; msg: string } | { type: "base"; job: string; fig: Fig; at: string } | { type: "res"; job: string; per: string; res: FlipRes[]; done: number; total: number; at: string };

const ctx = self as unknown as { postMessage(m: FlipOut): void; onmessage: ((e: MessageEvent<FlipMsg>) => void) | null };
let data: GoldenData | null = null, job: Job | null = null, from = 0, to = Infinity;
// the runs of the current job: the switches as they are, and each switch the other way
let base: Run | null = null, flips = new Map<string, Run>(), at = "", timer: ReturnType<typeof setTimeout> | null = null;
const perKey = () => `${from}|${to}`;
const resOf = (k: string): FlipRes | null => {
  const r = flips.get(k);
  if (!r || !base || !job || !data) return null;
  // a set key ("a=1,b=0"): "on" = that setting, "off" = the switches as they are
  const on = !k.includes("=") && onOf(job.f, k), A = on ? base : r, B = on ? r : base;
  return { k, on: figOf(A, data, from, to), off: figOf(B, data, from, to), did: didOf(A, B, from, to) };
};
const sendAll = () => {
  if (!job || !data || !base) return;
  ctx.postMessage({ type: "base", job: job.key, fig: figOf(base, data, from, to), at });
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
  const r = resOf(k);
  if (r) ctx.postMessage({ type: "res", job: job.key, per: perKey(), res: [r], done: flips.size, total: job.keys.length, at });
  timer = setTimeout(step, 0);
};
const restart = () => { base = null; flips = new Map(); if (timer) clearTimeout(timer); timer = setTimeout(step, 0); };

ctx.onmessage = (e) => {
  const m = e.data;
  // the K readings live in the engine module (loadGoldenFast fills them on the page): fill this worker's copy too
  if (m.type === "data") { data = m.data; addKm(data.km); if (job) restart(); }
  else if (m.type === "job") { if (job?.key === m.job.key) return; job = m.job; if (data) restart(); }
  else { from = m.from; to = m.to; sendAll(); }
};
