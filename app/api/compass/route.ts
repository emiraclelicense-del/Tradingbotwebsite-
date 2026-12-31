// Golden Compass (31 Dec, team note): serves what the server program scripts/compass-snap.ts worked out; nothing is worked out here.
// GET ?what=head                          today's zones, what was traded each day, the account on the way (written again every minute)
//     ?what=zones&p=grid&v=<mark>         the zones of the closed days (the mark is in the head: a new one only when they changed)
//     ?what=switches&p=grid               the switch cards' figures for every period (scripts/switch-snap.ts) and the switches turned
//     ?what=check&p=grid&day=2026-12-31   the total check as it was after that day's close
//     ?what=texts                         the plain rule names, the findings and the tests
// POST {kind:"finding",...} or {kind:"test",...}: a login of switch-users.txt only
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { boardOut, mayChange } from "../../switch-cards/server";
import { readRules } from "../../golden-compass/rule-names";
import { CPS, type CP, type Finding, type SwFile, type TestCard } from "../../golden-compass/shape";
import { putFile } from "../../../scripts/put-file";
import type { SwProduct } from "../../golden-demos/switch-log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DIR = process.env.COMPASS_DIR || "C:\\sites\\data\\compass", SNAP = process.env.SWITCH_SNAP_DIR || "C:\\sites\\data\\swsnap";
const H = { "Cache-Control": "private, no-store" }, bad = (error: string, status = 400) => Response.json({ error }, { status, headers: H });
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const list = <T,>(f: string): T[] => { try { const v = JSON.parse(readFileSync(join(DIR, f), "utf8")); return Array.isArray(v) ? (v as T[]) : []; } catch { return []; } };

/** a file already packed (gzip), with a mark of its own so that a browser that has it is only told so */
function packed(request: Request, file: string, cache: string): Response {
  try {
    const s = statSync(file), tag = `"${Math.floor(s.mtimeMs).toString(36)}-${s.size.toString(36)}"`, h = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache, ETag: tag, Vary: "Accept-Encoding" };
    if (request.headers.get("if-none-match") === tag) return new Response(null, { status: 304, headers: h });
    return new Response(new Uint8Array(readFileSync(file)), { headers: { ...h, "Content-Encoding": "gzip" } });
  } catch { return bad("not worked out yet", 503); }
}
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, what = q.get("what"), p = q.get("p") as CP;
  if (what === "head") return packed(request, join(DIR, "head.json.gz"), "private, no-cache");
  if (what === "texts") return Response.json({ rules: (() => { try { return readRules(readFileSync(join(DIR, "rule_names.csv"), "utf8")); } catch { return []; } })(), findings: list<Finding>("findings.json"), tests: list<TestCard>("tests.json"), may: !!mayChange(request) }, { headers: H });
  if (!CPS.includes(p)) return bad("p = grid, signals, harvest or breakout");
  if (what === "zones") return packed(request, join(DIR, `zones_${p}.json.gz`), "private, no-cache");
  if (what === "check") { const d = q.get("day") ?? ""; if (!DAY.test(d)) return bad("day = YYYY-MM-DD"); try { return new Response(readFileSync(join(DIR, "checks", `${d}_${p}.json`), "utf8"), { headers: { "Content-Type": "application/json; charset=utf-8", ...H } }); } catch { return bad("no check was kept for this day", 404); } }
  if (what === "switches" && p !== "breakout") {
    try { const f = JSON.parse(gunzipSync(readFileSync(join(SNAP, `per_${p}.json.gz`))).toString()) as SwFile, b = boardOut(p as SwProduct); return Response.json({ p, at: f.at, items: f.items, per: f.per, log: b.log.map(({ at, what: w, on }) => ({ at, what: w, on })) }, { headers: H }); } catch { return bad("not worked out yet", 503); }
  }
  return bad("what = head, zones, switches, check or texts");
}

const text = (v: unknown, n: number) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n), num = (v: unknown) => { const s = String(v ?? "").trim().replace("−", "-"); return s === "" || !Number.isFinite(Number(s)) ? null : Number(s); };
export async function POST(request: Request) {
  if (!mayChange(request)) return bad("This login can not change it.", 401);
  let b: Record<string, unknown>; try { const t = await request.text(); if (t.length > 40000) return bad("the text is too long"); b = JSON.parse(t); } catch { return bad("not readable"); }
  mkdirSync(DIR, { recursive: true });
  if (b.kind === "finding") {
    const day = text(b.day, 10); if (!DAY.test(day)) return bad("day = YYYY-MM-DD"); const f: Finding = { day, headline: text(b.headline, 200), text: text(b.text, 12000), by: text(b.by, 80) }, l = list<Finding>("findings.json").filter((x) => x.day !== day);
    if (f.headline || f.text) l.push(f); putFile(join(DIR, "findings.json"), JSON.stringify(l.sort((x, y) => x.day.localeCompare(y.day)), null, 1)); return Response.json({ ok: true }, { headers: H });
  }
  if (b.kind === "test") {
    const id = text(b.id, 40) || randomUUID(), l = list<TestCard>("tests.json").filter((x) => x.id !== id);
    if (!b.gone) {
      const title = text(b.title, 160); if (!title) return bad("A title is needed.");
      const blocks: TestCard["blocks"] = []; for (const x of text(b.blocks, 2000).split("\n").filter((y) => y.trim())) { const i = x.lastIndexOf("="), v = i > 0 ? num(x.slice(i + 1)) : null; if (v == null) return bad(`Not readable: "${x.trim()}". Write name = number.`); blocks.push({ name: x.slice(0, i).trim(), v }); }
      const dec = text(b.decided, 3); l.push({ id, order: num(b.order) ?? 0, title, state: text(b.state, 20), what: text(b.what, 1500), blocks, ten: num(b.ten), unit: b.unit === "points" ? "points" : "money", verdict: text(b.verdict, 600), note: text(b.note, 1500), switch: text(b.switch, 120), rule: text(b.rule, 200), decided: dec === "on" || dec === "off" ? dec : "" });
    }
    putFile(join(DIR, "tests.json"), JSON.stringify(l, null, 1)); return Response.json({ ok: true }, { headers: H });
  }
  return bad("kind = finding or test");
}
