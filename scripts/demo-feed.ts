// 24 Dec (demo accounts): what the demo account EAs copy, worked out on the server outside the website's own process (the VPS task
// GoldenDemoFeed bundles this file from the running site's folder and runs the products side by side every minute). Reads the
// Golden data from the site (/api/golden-data), works out the product's open and closed trades at the account card's line from each
// start day given, and writes <out>/<product>_<from>.txt; /api/demo-feed serves it (format in app/api/demo-feed/route.ts).
// 28 Dec (faster): the VPS runner (C:\sites\demofeed\run.ps1) checks the TradingView rows every 5 seconds (/api/tv-sync) and, when
// their mark changes, runs this at once with the data url .../api/golden-data?v=<mark> (a copy read for that mark); else every minute.
// usage: node demo-feed.mjs <grid|signals|harvest|breakout> <out dir> <from,from,...> [data url]
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { addKm, type GoldenData } from "../app/golden-demos/engine";
import { demoFeedText } from "../app/dashboard/demo-feed";
import type { Product } from "../app/dashboard/model";

(globalThis as { WebSocket?: unknown }).WebSocket ??= class {};
const [p, out, fromArg = "", url = "http://127.0.0.1:3000/api/golden-data"] = process.argv.slice(2) as [Product, string, string?, string?];
const froms = fromArg.split(",").filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
if (!["grid", "signals", "harvest", "breakout"].includes(p) || !out || !froms.length) { console.error("usage: demo-feed <grid|signals|harvest|breakout> <out dir> <from,...> [data url]"); process.exit(2); }

const t0 = Date.now();
const res = await fetch(url, { headers: { "accept-encoding": "gzip" } });
if (!res.ok) { console.error(`golden-data ${res.status}`); process.exit(1); }
const data = (await res.json()) as GoldenData;
if (!Array.isArray(data.script) || !data.script.length) { console.error("golden-data: no rows"); process.exit(1); }
addKm(data.km); data.live = [];
mkdirSync(out, { recursive: true });
const done: string[] = [];
for (const from of froms) {
  const text = demoFeedText(data, [], p, from, "ladder");
  const file = `${out}/${p}_${from}.txt`, tmp = `${file}.tmp`;
  writeFileSync(tmp, text); renameSync(tmp, file);
  done.push(`${from}: ${text.split("\n").filter((l) => l.startsWith("O|")).length} open`);
}
console.log(`${new Date().toISOString()} ${p}: ${done.join(", ")}, data ${data.readAt ?? ""} mark ${res.headers.get("x-mark") || "-"}, ${Math.round((Date.now() - t0) / 1000)} s`);
