// 31 Dec: trades closed by hand on the page, kept in one file beside the two site folders (C:\\sites\\data\\page-closes.json on the server), as
// the switch changes: [{ "key": "GRC|XAUUSD|1|...", "at": unix ms, "px": price, "p": "grid" (only there; not given = every product) }]. Without the file every trade ends by its own exit. Server only.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { PageClose } from "./golden-demos/engine";

const FILE = join(process.env.QUARTER_DIR || join(process.cwd(), "..", "data"), "page-closes.json");
const ok = (x: unknown): x is PageClose => { const c = x as PageClose; return !!c && typeof c.key === "string" && Number.isFinite(c.at) && Number.isFinite(c.px) && c.px > 0; };
export const pageCloses = (): PageClose[] => { const l: unknown = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : []; return Array.isArray(l) ? l.filter(ok) : []; };
