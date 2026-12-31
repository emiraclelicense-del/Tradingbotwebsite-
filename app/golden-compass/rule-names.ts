// Golden Compass: the plain name of each skip reason, from the team's file on the server (rule_names.csv, four columns: the name on the page, one
// line on what it does, the reasons of the site parted by " | " with "..." = begins with, please check). Not in this repository.
import type { RuleName } from "./shape";
const cut = (l: string) => { const o: string[] = []; let c = "", q = false; for (let i = 0; i < l.length; i++) { const x = l[i]; if (x === '"') { if (q && l[i + 1] === '"') { c += '"'; i++; } else q = !q; } else if (x === "," && !q) { o.push(c); c = ""; } else c += x; } o.push(c); return o; };
export function readRules(text: string): RuleName[] {
  const L = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim()).slice(1).map(cut);
  return L.filter((c) => c.length >= 3 && c[0].trim() && c[2].trim()).map((c) => ({ name: c[0].trim(), line: c[1].trim(), reasons: c[2].split("|").map((x) => x.trim()).filter(Boolean) }));
}
export type RuleOf = (reason: string) => { name: string; line: string };
export function ruleFinder(R: RuleName[]): RuleOf {
  const kept = new Map<string, { name: string; line: string }>();
  return (reason) => { let o = kept.get(reason); if (!o) { const f = R.find((r) => r.reasons.some((x) => (x.endsWith("...") ? reason.startsWith(x.slice(0, -3)) : reason === x))); kept.set(reason, (o = { name: f?.name ?? (reason || "No reason given"), line: f?.line ?? "" })); } return o; };
}
