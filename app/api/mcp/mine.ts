// The two tools of the private page Golden Mine (golden-mine/store.ts), only for a connection with that page's own key: they read and replace
// the data files of that one page, nothing else. Every other tool of the connector only reads
import { MAX_BYTES, readMine, writeMine } from "../../golden-mine/store";

const PATH = { type: "string", description: "page.json, switches.json, log.json, notes.json or weeks_ with a year, for example weeks_2026.json. Every other path is refused" };
export const MINE_TOOLS = [
  { name: "weeks_page_read", description: "Gives one data file of the private page Golden Mine (/golden-mine) back, as its text. Nothing else can be read with it.",
    inputSchema: { type: "object", properties: { path: PATH }, required: ["path"], additionalProperties: false },
    annotations: { title: "Golden Mine: read a file", readOnlyHint: true, openWorldHint: false } },
  { name: "weeks_page_write", description: `Replaces one data file of the private page Golden Mine (/golden-mine). content = the whole new file as JSON text, at most ${MAX_BYTES / 1024} KB; text that is not valid JSON is refused and the old file stays. The old file is kept with its time and note (the last 50 saves, to go back to on the page). It can not change index.html or anything else of the site.`,
    inputSchema: { type: "object", properties: { path: PATH, content: { type: "string", description: "The whole file as JSON text" }, note: { type: "string", description: "One short line: what is new in this version" } }, required: ["path", "content", "note"], additionalProperties: false },
    annotations: { title: "Golden Mine: replace a file", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
];

export function mineTool(name: string, a: Record<string, unknown>): { text: string; error?: boolean } {
  try { return { text: name === "weeks_page_read" ? readMine(a.path) : JSON.stringify(writeMine(a.path, a.content, a.note)) }; }
  catch (e) { return { text: e instanceof Error ? e.message : "error", error: true }; }
}
