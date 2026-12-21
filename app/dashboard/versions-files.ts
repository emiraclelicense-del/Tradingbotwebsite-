// Golden Grid versions (Kaiser 20 Dec pack): reading Kaiser's data files from the server folder GOLDEN_VERSIONS_DIR (server only).
// The files are confidential: they are never in this (public) repository; a newer file with the same columns is read again as soon
// as it is replaced. Used by /api/golden-versions (the page) and the connector's golden_dashboard tool.
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { VersionsFile } from "./versions";

const FILES = {
  liveDaily: "versions_daily_live.csv", liveSummary: "versions_summary_live.csv", liveSwitches: "switch_states_live.csv",
  btDaily: "versions_daily_backtest_2021_2026.csv", btSummary: "versions_summary_backtest.csv", btSwitches: "switch_states_backtest_2021_2026.csv",
  account: "account_100k_backtest.csv",
} as const;

// a CSV file -> its header and its rows (quoted fields with commas allowed)
function parseCsv(text: string) {
  const rows: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const out: string[] = [];
    let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur);
    rows.push(out);
  }
  return { head: rows[0] ?? [], rows: rows.slice(1) };
}



let cache: { key: string; body: string; data: VersionsFile } | null = null;
// null when the folder is not set on this server
export async function readVersionsFiles(): Promise<{ body: string; data: VersionsFile } | null> {
  const dir = process.env.GOLDEN_VERSIONS_DIR;
  if (!dir) return null;
  const stamps = await Promise.all(Object.values(FILES).map((f) => stat(join(dir, f)).then((s) => `${f}:${s.mtimeMs}:${s.size}`, () => `${f}:-`)));
  const key = stamps.join("|");
  if (!cache || cache.key !== key) {
    const out: Record<string, { head: string[]; rows: string[][] } | null> = {};
    for (const [k, f] of Object.entries(FILES)) out[k] = await readFile(join(dir, f), "utf8").then(parseCsv, () => null);
    cache = { key, body: JSON.stringify(out), data: out as VersionsFile };
  }
  return { body: cache.body, data: cache.data };
}
