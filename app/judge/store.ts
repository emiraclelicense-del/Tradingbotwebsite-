// The Golden Judge (team note, 29 Dec 2026), server side: the files that its own program on the VPS writes (readings, results, record,
// status) and the numbers in use. An indicator only: nothing here is read by a product, a switch, a lot or the demo accounts.
// It is shown to the logins named in users.txt of that folder (a line with only * = to every visitor, also without a login); without the
// file it is shown to nobody. A new numbers file can be given only by a login named there.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signedIn } from "../local-stack";
import { marketView, type Came, type Five, type Numbers5, type Report, type Row5, type Totals5 } from "./types5";
import type { Numbers, Reading, Result, Tally } from "./types";

const dir = () => process.env.JUDGE_DIR || "C:/sites/data/judge";
const kept = new Map<string, { at: number; size: number; v: unknown }>();
/** a file of the folder, read again only when it has changed */
function file<T>(name: string, make: (s: string) => T): T | null {
  const f = join(dir(), name);
  try { const s = statSync(f), k = kept.get(name); if (k && k.at === s.mtimeMs && k.size === s.size) return k.v as T;
    const v = make(readFileSync(f, "utf8")); kept.set(name, { at: s.mtimeMs, size: s.size, v }); return v; } catch { return (kept.get(name)?.v as T) ?? null; }
}
const json = <T>(name: string) => file<T>(name, (s) => JSON.parse(s) as T);

const users = () => { try { return readFileSync(join(dir(), "users.txt"), "utf8").split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter(Boolean); } catch { return []; } };
/** the visitor may see the Judge */
export const mayJudge = (request: Request) => users().includes("*") || named(request);
/** a login named in users.txt */
export function named(request: Request): boolean {
  try { const c = signedIn(request), mail = typeof c?.email === "string" ? c.email.trim().toLowerCase() : ""; return !!mail && mail !== "*" && users().includes(mail); } catch { return false; }
}

export const readings = () => file<Reading[]>("readings.jsonl", (s) => s.split("\n").flatMap((l) => { if (!l.trim()) return []; try { return [JSON.parse(l) as Reading]; } catch { return []; } }).sort((a, b) => a.t - b.t)) ?? [];
export const results = () => json<{ until: string; results: Record<string, Result> }>("results.json");
export const record = () => json<{ record: Record<string, Tally> }>("record.json")?.record ?? {};
export const status = () => json<{ at: string; version: string; last: string | null; problem: string; calendar: boolean }>("status.json");
const inUse = () => { const c = json<{ file: string; version: string; since: string }>("current.json"); return c && /^\d+\.json$/.test(c.file) ? { name: `versions/${c.file}`, since: c.since } : { name: "golden_judge_v4.json", since: "" }; };
export const numbers = () => json<Numbers>(inUse().name);
export const waiting = () => (existsSync(join(dir(), "next.json")) ? json<{ version: string }>("next.json")?.version ?? null : null);

/** why a file can not be used, or "": the same signs, and every number where this version has one. It is read as numbers and words only */
export function refuse(j: unknown): string {
  const base = numbers() as unknown as Record<string, unknown> | null; if (!base) return "the numbers in use can not be read";
  if (!j || typeof j !== "object" || Array.isArray(j)) return "this is no golden_judge file";
  const o = j as Record<string, unknown>, s = base.signs as string[], n = o.signs;
  if (!Array.isArray(n) || n.length !== s.length || n.some((x, i) => x !== s[i])) return "its list of signs is not the same as in this version";
  if (typeof o.version !== "string" || !o.version.trim() || o.version.length > 80) return "it has no version name";
  const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  const same = (a: unknown, b: unknown, at: string): string => {
    if (Array.isArray(a)) return a.length && num(a[0]) && !(Array.isArray(b) && b.length === a.length && b.every(num)) ? `${at}: ${a.length} numbers expected` : "";
    if (a && typeof a === "object") { if (!b || typeof b !== "object") return `${at} is missing`; for (const [k, v] of Object.entries(a)) { if (k === "note") continue; if (!(k in b)) return `${at ? `${at} / ` : ""}${k} is missing`; const w = same(v, (b as Record<string, unknown>)[k], at ? `${at} / ${k}` : k); if (w) return w; } return ""; }
    return num(a) && !num(b) ? `${at}: a number expected` : "";
  };
  const { name: _n, version: _v, signs: _s, ...rest } = base; void _n; void _v; void _s; return same(rest, o, "");
}
export function queue(text: string) { const f = join(dir(), "next.json"); writeFileSync(`${f}.up`, text); renameSync(`${f}.up`, f); }

// ---- Golden Judge 5, the quarter-hour layer (team note, 30 Dec 2026): a folder and a program of its own beside version 4. Its users.txt
// says who sees it (without the file nobody); new numbers and a market view are taken only from a login named there
const dir5 = () => process.env.JUDGE5_DIR || "C:/sites/data/judge5";
const kept5 = new Map<string, { at: number; size: number; v: unknown }>();
function file5<T>(name: string, make: (s: string) => T): T | null {
  try { const s = statSync(join(dir5(), name)), k = kept5.get(name); if (k && k.at === s.mtimeMs && k.size === s.size) return k.v as T;
    const v = make(readFileSync(join(dir5(), name), "utf8")); kept5.delete(name); kept5.set(name, { at: s.mtimeMs, size: s.size, v }); if (kept5.size > 24) kept5.delete(kept5.keys().next().value!); return v; } catch { return (kept5.get(name)?.v as T) ?? null; }
}
const json5 = <T>(name: string) => file5<T>(name, (s) => JSON.parse(s) as T);
const list = <T>(s: string) => s.split("\n").flatMap((l) => { if (!l.trim()) return []; try { return [JSON.parse(l) as T]; } catch { return []; } });
const users5 = () => { try { return readFileSync(join(dir5(), "users.txt"), "utf8").split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter(Boolean); } catch { return []; } };
export function named5(request: Request): boolean {
  try { const c = signedIn(request), mail = typeof c?.email === "string" ? c.email.trim().toLowerCase() : ""; return !!mail && mail !== "*" && users5().includes(mail); } catch { return false; }
}
export const mayJudge5 = (request: Request) => users5().includes("*") || named5(request);
const DAY = /^\d{4}-\d\d-\d\d$/;
export const days5 = () => { try { return readdirSync(join(dir5(), "q")).filter((f) => f.endsWith(".jsonl")).map((f) => f.slice(0, -6)).filter((d) => DAY.test(d)).sort(); } catch { return []; } };
export const rows5 = (day: string) => (DAY.test(day) ? file5<Row5[]>(`q/${day}.jsonl`, (s) => list<Row5>(s).sort((a, b) => a.t - b.t)) : null) ?? [];
export const came5 = (day: string) => (DAY.test(day) ? json5<Record<string, Came>>(`came/${day}.json`) : null) ?? {};
export const report5 = (day: string) => (DAY.test(day) ? json5<Report>(`rep/${day}.json`) : null);
export const record5 = () => json5<Totals5>("record.json");
export const status5 = () => json5<{ at: string; version: string; last: number | null; problem: string }>("status.json");
/** the numbers a reading was made with; without a time the ones in use now */
export function numbers5(t?: number): Numbers5 | null {
  const v = json5<{ file: string; since: number }[]>("versions.json"), k = v?.filter((x) => x.since <= (t ?? Date.now() / 1000)).pop() ?? v?.[0];
  return json5<Numbers5>(k && /^\w+\.json$/.test(k.file) ? `versions/${k.file}` : "golden_judge_v5_quarter.json");
}
/** 5.1: how much wider the whole 60-minute box is than its dark part; numbers of before know none, then that of the calculation's own file */
export const whole5 = () => numbers5()?.box_1h?.whole ?? json5<Numbers5>("golden_judge_v5_quarter.json")?.box_1h?.whole ?? 1;
export const waiting5 = () => (existsSync(join(dir5(), "next.json")) ? json5<{ version: string }>("next.json")?.version ?? null : null);
/** changes whenever something of this day has changed */
export const stamp5 = (day: string) => [`q/${day}.jsonl`, `came/${day}.json`, `rep/${day}.json`, "views.jsonl", "next.json", "versions.json"].map((f) => { try { const s = statSync(join(dir5(), f)); return `${Math.round(s.mtimeMs)}.${s.size}`; } catch { return "-"; } }).join("_");
export const views5 = () => file5<Five["views"]>("views.jsonl", (s) => list<Five["views"][number]>(s)) ?? [];
/** a market view is added with the time it was entered; nothing here changes or removes one */
export function addView(text: string, at: number) { mkdirSync(dir5(), { recursive: true }); const f = join(dir5(), "views.jsonl"); let cut = false; try { cut = !readFileSync(f, "utf8").endsWith("\n"); } catch { /* the first one */ } appendFileSync(f, `${cut ? "\n" : ""}${JSON.stringify({ at, text: marketView(text) })}\n`); }

/** why new numbers of version 5 can not be used, or "": exactly the same fields as the numbers in use */
export function refuse5(j: unknown): string {
  const base = numbers5() as unknown; if (!base) return "the numbers in use can not be read";
  const num = (x: unknown) => typeof x === "number" && Number.isFinite(x), obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  if (!obj(j) || j.name !== (base as Record<string, unknown>).name) return "this is no file of Golden Judge 5";
  if (typeof j.version !== "string" || !j.version.trim() || j.version.length > 80) return "it has no version name";
  const same = (a: unknown, b: unknown, at: string): string => {
    const w = at || "the file", k = (x: string) => (at ? `${at} / ${x}` : x);
    if (obj(a)) { if (!obj(b)) return `${w} is missing`; for (const x of Object.keys(a)) if (!(x in b)) return `${k(x)} is missing`; for (const x of Object.keys(b)) if (!(x in a)) return `${k(x)} is not known`; for (const x of Object.keys(a)) { const e = same(a[x], b[x], k(x)); if (e) return e; } return ""; }
    if (Array.isArray(a)) { if (!Array.isArray(b)) return `${w}: a list expected`; const f = a[0];
      if (num(f)) return a.length === b.length && b.every(num) ? "" : `${w}: ${a.length} numbers expected`;
      if (Array.isArray(f)) return b.length && b.every((x) => Array.isArray(x) && x.length === f.length && x.every(num)) ? "" : `${w}: pairs of numbers expected`;
      return b.every((x) => typeof x === "string") ? "" : `${w}: words expected`; }
    return typeof a === typeof b && (typeof a !== "number" || num(b)) ? "" : `${w}: a ${typeof a === "string" ? "text" : typeof a === "boolean" ? "yes or no" : "number"} expected`;
  };
  return same(base, j, "");
}
export function queue5(text: string) { const f = join(dir5(), "next.json"); writeFileSync(`${f}.up`, text); renameSync(`${f}.up`, f); }
