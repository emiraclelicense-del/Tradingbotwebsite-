// 24 Dec (demo accounts): what the demo account EAs copy, worked out on the server outside the website's own process (the VPS task
// GoldenDemoFeed bundles this file from the running site's folder and runs the products side by side every minute). Reads the
// Golden data from the site (/api/golden-data), works out the product's open and closed trades at the account card's line from each
// start day given, and writes <out>/<product>_<from>.txt; /api/demo-feed serves it (format in app/api/demo-feed/route.ts).
// 28 Dec (faster): the VPS runner (C:\sites\demofeed\run.ps1) checks the TradingView rows every 5 seconds (/api/tv-sync) and, when
// their mark changes, runs this at once with the data url .../api/golden-data?v=<mark> (a copy read for that mark); else every minute.
// 28 Dec (faster still): only the rows of the last days before the start day are worked out (recentRows, the same text). With "check" as
// the last argument nothing is written: the text from the recent rows and from every row are compared on one copy of the data; when
// they differ <out>/full_<product>.txt is written and the product uses every row until that file is taken away.
// 28 Dec (light copy): with "light=1" in the data url the server reads only those rows itself (goldenLight): under a second in place of
// about five. A product with full_<product>.txt reads the whole copy as before; "check" compares the light copy with a whole one.
// 28 Dec (waiting orders, on PAPER): "wait" as the last argument writes what could wait at the broker now (app/golden-demos/waiting.ts)
// to <out>/wait_<product>.json and its changes to <out>/waitlog_<product>_<trading day>.txt; the accounts' text is not touched.
// 28 Dec (waiting orders for the accounts, GoldenFollow v1.15): the same list as lines in <out>/wait_<product>.txt (format in
// app/api/demo-feed/route.ts, which gives them only to a product named in <out>/wait_on.txt).
// 28 Dec note, part 2 (hold a quarter): the Day guard's usual top comes with the data (qt, worked out on every row by the site), in every
// mode. For a test on paper: other positions of the switch in the environment variable QSW (JSON as in quarter-switch.ts), with another
// out folder; the accounts' text is not touched.
// usage: node demo-feed.mjs <grid|signals|harvest|breakout> <out dir> <from,from,...> [data url] [check|wait]
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { addKm, type GoldenData } from "../app/golden-demos/engine";
import { demoFeedText, keepMissing, lotNotes, recentRows, rowKeys, waitList } from "../app/dashboard/demo-feed";
import type { Product } from "../app/dashboard/model";
import type { Waits } from "../app/golden-demos/waiting";
import { tradingDayOf } from "../app/trading-day";
import { nyMin } from "../app/golden-demos/h1";
import { readQSw } from "../app/golden-demos/quarter-switch";
import { putFile } from "./put-file";

(globalThis as { WebSocket?: unknown }).WebSocket ??= class {};
const [p, out, fromArg = "", url = "http://127.0.0.1:3000/api/golden-data", mode = ""] = process.argv.slice(2) as [Product, string, string?, string?, string?];
const froms = fromArg.split(",").filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
if (!["grid", "signals", "harvest", "breakout"].includes(p) || !out || !froms.length) { console.error("usage: demo-feed <grid|signals|harvest|breakout> <out dir> <from,...> [data url]"); process.exit(2); }

const t0 = Date.now(), first = [...froms].sort()[0];
const fullFlag = `${out}/full_${p}.txt`, full = existsSync(fullFlag), u0 = new URL(url), isLight = u0.searchParams.get("light") === "1";
const whole = (q: string) => `${u0.origin}/api/golden-data?${q}`, lightUrl = (q: string) => whole(`light=1&from=${first}&${q}`);
// orElse: the url read when the first one fails (the light copy -> the whole copy, so the accounts never wait for the light one)
async function read(u: string, orElse = ""): Promise<{ data: GoldenData; res: Response }> {
  let res = await fetch(u, { headers: { "accept-encoding": "gzip" } });
  if (!res.ok && orElse) { console.log(`light copy ${res.status}, the whole copy read instead:`); res = await fetch(orElse, { headers: { "accept-encoding": "gzip" } }); }
  if (!res.ok) { console.error(`golden-data ${res.status}`); process.exit(1); }
  const data = (await res.json()) as GoldenData;
  if (!Array.isArray(data.script) || !data.script.length) { console.error("golden-data: no rows"); process.exit(1); }
  addKm(data.km, data.seen); data.live = []; data.qtOn = true;
  if (process.env.QSW) data.qsw = readQSw(JSON.parse(process.env.QSW));
  return { data, res };
}
const q0 = () => { const v = u0.searchParams.get("v"), m = u0.searchParams.get("maxAge"); return v ? `v=${v}` : `maxAge=${m ?? 50}`; };
if (isLight) u0.searchParams.set("from", first);
mkdirSync(out, { recursive: true });
const done: string[] = [];
const text0 = (f: string) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
if (mode === "check") {
  // (the H line carries the minute it was written and the time the copy was read)
  const body = (x: string) => x.replace(/^H\|1\|\d+\|[^|]*/, "H|1|");
  const end = (d: GoldenData) => `${d.four?.pb} ${d.four?.px?.split(";").length} ${d.four?.px?.slice(-40)}`;
  let bad = "", said = "";
  for (let k = 0; k < 3; k++) {
    // the whole copy first (some seconds), then the light one: compared only when both hold the same newest candle
    const all = (await read(isLight ? whole(k ? `fresh=${k}` : "maxAge=10") : url)).data, few = isLight ? (await read(lightUrl("maxAge=0"))).data : all;
    if (end(all) !== end(few)) { said = "not compared (a new candle between the two reads)"; continue; }
    bad = ""; said = "";
    for (const from of froms) {
      const x = body(demoFeedText(recentRows(few, from), [], p, from, "ladder")).split("\n"), y = body(demoFeedText(all, [], p, from, "ladder")).split("\n"), sx = new Set(x), miss = y.filter((l) => !sx.has(l));
      if (x.join("\n") !== y.join("\n")) bad += ` ${from}: ${miss.length} lines, first ${(miss[0] ?? "order").slice(0, 120)}`;
    }
    if (!bad) break;   // a difference is read once more: a row can arrive between the two reads
  }
  if (bad) writeFileSync(fullFlag, `${new Date().toISOString()}${bad}\n`);
  console.log(`${new Date().toISOString()} ${p}: check ${bad ? `DIFFERENT${bad}` : said || "same"}, ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(0);
}
if (mode === "wait") {
  const { data } = await read(isLight ? u0.toString() : url), from = [...froms].sort().at(-1)!, now = Date.now(), day = tradingDayOf(now);
  const { px, near, list, due, have, young } = waitList(data, JSON.parse(readFileSync(`${out}/waits.json`, "utf8")) as Waits, p, from, "ladder");
  type W = (typeof list)[number];
  const file = `${out}/wait_${p}.json`; type Hold = { until: number; got?: number };
  let old: W[] = [], seen: Record<string, number> = {}, hold: Record<string, Hold> = {}; try { const j = JSON.parse(readFileSync(file, "utf8")) as { list: W[]; seen?: Record<string, number>; hold?: Record<string, Hold> }; old = j.list; seen = j.seen ?? {}; hold = j.hold ?? {}; } catch { /* the first run */ }
  // the levels an order waited at in the last 90 minutes: once its row is there an account need not wait for it any longer
  for (const x of list) if (x.st === "wait") seen[x.key] = now;
  for (const [k, t] of Object.entries(seen)) if (now - t > 90 * 60000) delete seen[k];
  // 30 Dec (team note: a missing row must never close a trade): the page's candles have reached a level an order waited at and its row is not
  // there: the account holds the trade, with its stop at the broker, until the row comes or the day ends (16:45 New York), no longer only
  // some minutes. Once the row is there the old line stays 90 seconds more, so the trades' text has it before the bot asks again
  const left = (1005 - nyMin(Math.floor(now / 60000)) + 1440) % 1440, dayEnd = (Math.floor(now / 60000) + left) * 60000;
  for (const x of due) if (seen[x.key] && !hold[x.key]) hold[x.key] = { until: dayEnd };
  for (const [k, h] of Object.entries(hold)) { if (have.has(k)) h.got ??= now; else delete h.got; if (now >= h.until || (h.got && now - h.got > 90000)) delete hold[k]; }
  const O = new Map(old.map((x) => [x.key, x])), N = new Set(list.map((x) => x.key)), show = (x: W) => [x.key.replace(/\|/g, " "), x.st, x.side, x.type, x.level, x.stop, x.lot, x.target, x.part].join("|"), ev: string[] = [], T = new Date(now).toISOString();
  for (const x of list) { const y = O.get(x.key); if (!y) ev.push(`${T}|+|${show(x)}|${px}`); else if (show(y) !== show(x)) ev.push(`${T}|~|${show(x)}|${px}`); }
  for (const y of old) if (!N.has(y.key)) ev.push(`${T}|-|${show(y)}|${px}|${have.has(y.key) ? "a row now" : "gone"}`);
  putFile(file, JSON.stringify({ at: now, px, list, seen, hold }));
  const sp = (k: string) => k.replace(/\|/g, " "), txt = [`WH|${now}|${px}|${from}|${data.readAt ?? ""}`];
  for (const x of list) if (x.st === "wait") txt.push(["W", sp(x.key), x.side[0], x.lot, x.level, x.type[0], x.stop, x.target, x.part, x.q, x.keep, String(x.play), x.tf, ...(x.raw ? [x.raw, x.cap ?? "", x.rs ?? ""] : [])].join("|"));
  for (const [k, h] of Object.entries(hold)) txt.push(["D", sp(k), String(h.got ? h.got + 90000 : h.until)].join("|"));
  // 31 Dec: a row of the last moments: neither waiting nor known to the trades' text yet, so what is filled is held until the next lists
  for (const k of new Set([...Object.keys(seen), ...Object.keys(hold)])) if (have.has(k)) { if (!young.has(k)) txt.push(`N|${sp(k)}`); else if (!hold[k]) txt.push(`D|${sp(k)}|${now + 90000}`); }
  putFile(`${out}/wait_${p}.txt`, `${txt.join("\n")}\nWE|end\n`);
  if (ev.length) appendFileSync(`${out}/waitlog_${p}_${day}.txt`, `${ev.join("\n")}\n`);
  console.log(`${T} ${p}: ${near} levels near ${px}, ${list.filter((x) => x.st === "wait").length} would wait, ${list.filter((x) => x.st !== "wait").length} refused, ${ev.length} changes, ${Math.round((Date.now() - t0) / 100) / 10} s`);
  process.exit(0);
}
const { data, res } = await read(isLight && full ? whole(q0()) : u0.toString(), isLight ? whole(q0()) : "");
for (const from of froms) {
  const file = `${out}/${p}_${from}.txt`;
  const last = text0(file), given = new Set(last.split("\n").filter((l) => l.startsWith("O|")).map((l) => l.split("|")[1]));
  const { text, kept } = keepMissing(last, demoFeedText(full ? data : recentRows(data, from), [], p, from, "ladder", given), rowKeys(data), Date.now());
  if (kept.length) { const keys = kept.map((l) => l.split("|").slice(0, 2).join(" ")).join(", "), kf = `${out}/kept_${p}.txt`; if (text0(kf).trimEnd().split("\n").at(-1)?.slice(25) !== keys) appendFileSync(kf, `${new Date().toISOString()} ${keys}\n`); }
  putFile(file, text);
  // 2 Jan 2027: what the lot cards (Golden Harvest: with their guard; Fourth day: Golden Grid too) said for each new trade, kept one line a trade (again when its lot changes)
  if (lotNotes.size) {
    const lf = `${out}/lots_${p}.txt`, was = new Map(text0(lf).split("\n").filter(Boolean).map((l) => [l.split("|")[1], l.slice(l.indexOf("|") + 1)])), add: string[] = [];
    for (const l of text.split("\n")) { const f = l.split("|"); if (f[0] !== "O" || !lotNotes.has(f[1])) continue; const s = `${f[1]}|${f[3]}|${lotNotes.get(f[1])}`; if (was.get(f[1]) !== s) add.push(`${new Date().toISOString()}|${s}`); }
    if (add.length) appendFileSync(lf, `${add.join("\n")}\n`);
  }
  done.push(`${from}: ${text.split("\n").filter((l) => l.startsWith("O|")).length} open`);
}
console.log(`${new Date().toISOString()} ${p}: ${done.join(", ")}, data ${data.readAt ?? ""} mark ${res.headers.get("x-mark") || "-"}${full ? " all rows" : ""}${res.headers.get("x-ms") ? ` (${res.headers.get("x-ms")} ms)` : ""}, ${Math.round((Date.now() - t0) / 100) / 10} s`);
