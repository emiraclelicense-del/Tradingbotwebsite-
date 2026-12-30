// The Golden Judge (team note, 29 Dec 2026), server side: the files that its own program on the VPS writes (readings, results, record,
// status) and the numbers in use. An indicator only: nothing here is read by a product, a switch, a lot or the demo accounts.
// It is shown to the logins named in users.txt of that folder (a line with only * = to every visitor, also without a login); without the
// file it is shown to nobody. A new numbers file can be given only by a login named there.
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signedIn } from "../local-stack";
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
