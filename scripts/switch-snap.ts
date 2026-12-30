// 24 Dec (open list A1): the switch cards of one product worked out on the server, outside the website's own process (the VPS
// task GoldenSwitchSnap bundles this file from the running site's folder and runs the three products side by side every few
// minutes). Reads the Golden data from the site (/api/golden-data), works out the board as it is and each switch the other way,
// and writes <out>/<product>.json.gz; /api/switch-snap serves it and the page's worker shows the cards at once.
// usage: node switch-snap.mjs <grid|harvest|signals> <out dir> [data url]
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { addKm, dropRowCache, type GoldenData } from "../app/golden-demos/engine";
import { runOf, type Run } from "../app/switch-cards/compute";
import { cardKeys, flipOf, swOf, type CardProduct } from "../app/switch-cards/list";
import { encodeSnap } from "../app/switch-cards/snap-format";

(globalThis as { WebSocket?: unknown }).WebSocket ??= class {};
const [p, out, url = "http://127.0.0.1:3000/api/golden-data"] = process.argv.slice(2) as [CardProduct, string, string?];
if (!["grid", "harvest", "signals"].includes(p) || !out) { console.error("usage: switch-snap <grid|harvest|signals> <out dir> [data url]"); process.exit(2); }

const t0 = Date.now();
const res = await fetch(url, { headers: { "accept-encoding": "gzip" } });
if (!res.ok) { console.error(`golden-data ${res.status}`); process.exit(1); }
const readAt = res.headers.get("x-read-at") ?? "";
const data = (await res.json()) as GoldenData;
if (!Array.isArray(data.script) || !data.script.length) { console.error("golden-data: no rows"); process.exit(1); }
addKm(data.km, data.seen); data.live = [];
const f = swOf(p, {}, data.swl), keys = cardKeys(p, f), base = runOf(p, data, f), flips = new Map<string, Run>();
for (const k of keys) { flips.set(k, runOf(p, data, flipOf(f, k))); dropRowCache(data); }
const snap = encodeSnap(base.p, JSON.stringify(f), keys, base, flips, readAt);
mkdirSync(out, { recursive: true });
const file = `${out}/${p}.json.gz`, tmp = `${file}.tmp`;
writeFileSync(tmp, gzipSync(Buffer.from(JSON.stringify(snap))));
renameSync(tmp, file);
console.log(`${new Date().toISOString()} ${p}: ${keys.length} switches, ${snap.items.length} items, data ${readAt}, ${Math.round((Date.now() - t0) / 1000)} s`);
