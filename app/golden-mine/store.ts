// Golden Mine, a private page (team note, 2 Jan 2027). Its look (index.html, logo.webp) and its data files are on the server only, in
// C:\sites\data\golden-mine\files, never in this repository. Server only.
//  - files\          what the page reads: index.html, logo.webp, page.json, switches.json, log.json, notes.json, weeks_<year>.json
//  - saves\          the versions before, one file each; saves.json = the list, newest first, the last 50; now.json = time and note of the files in use
//  - open.txt        when this file is there, every visitor sees the page, without a password (as the Golden Judge); without it only the owner.
//                    The saves, going back and the connector address are the owner's in both cases
//  - login.json      the password (scrypt) and the secret of the page's cookie. setup.json = a set-up link not used yet (only its hash)
//  - key.txt         the key of the page's own connector address: with it the connector (api/mcp) has the two tools weeks_page_read / _write
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = process.env.MINE_DIR || join(process.env.QUARTER_DIR || join(process.cwd(), "..", "data"), "golden-mine");
const FILES = join(DIR, "files"), SAVES = join(DIR, "saves"), LIST = join(DIR, "saves.json"), NOW = join(DIR, "now.json");
const LOGIN = join(DIR, "login.json"), SETUP = join(DIR, "setup.json"), LINK = join(DIR, "setup-link.txt"), KEY = join(DIR, "key.txt");
export const MAX_BYTES = 64 * 1024, KEEP = 50, MIN_PASSWORD = 10;

const put = (file: string, text: string) => { writeFileSync(file + ".tmp", text); renameSync(file + ".tmp", file); };
const json = <T,>(file: string, none: T): T => { try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return none; } };
const same = (a: string, b: string) => { const x = createHash("sha256").update(a).digest(), y = createHash("sha256").update(b).digest(); return timingSafeEqual(x, y); };

// ---- the files ----
/** the only names the two tools take: no folder, no other file */
export const okPath = (p: unknown): p is string => typeof p === "string" && /^(?:page|switches|log|notes|weeks_20\d\d)\.json$/.test(p);
const PATHS = "page.json, switches.json, log.json, notes.json or weeks_ with a year, for example weeks_2027.json";

export type Save = { id: string; path: string; /** when this version was written, and its note */ from: string; fromNote: string; /** when it was replaced, and by what */ at: string; note: string };
type Now = Record<string, { at: string; note: string }>;

export function readMine(path: unknown): string {
  if (!okPath(path)) throw new Error(`refused: path can only be ${PATHS}`);
  try { return readFileSync(join(FILES, path), "utf8"); } catch { throw new Error(`${path} is not there yet`); }
}

function store(path: string, content: string, note: string) {
  const file = join(FILES, path), now = json<Now>(NOW, {}), at = new Date().toISOString();
  let kept: string | null = null;
  if (existsSync(file)) {
    const was = now[path] ?? { at: statSync(file).mtime.toISOString(), note: "first file" }, id = `${at.replace(/\D/g, "").slice(0, 17)}_${randomBytes(3).toString("hex")}`;
    mkdirSync(SAVES, { recursive: true }); writeFileSync(join(SAVES, `${id}.json`), readFileSync(file));
    const list: Save[] = [{ id, path, from: was.at, fromNote: was.note, at, note }, ...saves()];
    put(LIST, JSON.stringify(list.slice(0, KEEP))); for (const x of list.slice(KEEP)) rmSync(join(SAVES, `${x.id}.json`), { force: true });
    kept = id;
  }
  put(file, content); put(NOW, JSON.stringify({ ...now, [path]: { at, note } }));
  return { path, saved_at: at, bytes: Buffer.byteLength(content), note, old_file_kept: kept };
}

export function writeMine(path: unknown, content: unknown, note: unknown) {
  if (!okPath(path)) throw new Error(`refused: path can only be ${PATHS}`);
  if (typeof content !== "string") throw new Error("refused: content must be text (the whole file as JSON text); the old file stays");
  if (Buffer.byteLength(content) > MAX_BYTES) throw new Error(`refused: ${Buffer.byteLength(content)} bytes, at most ${MAX_BYTES} in one call; the old file stays`);
  try { JSON.parse(content); } catch (e) { throw new Error(`refused: not valid JSON (${e instanceof Error ? e.message.slice(0, 160) : "error"}); the old file stays`); }
  if (!existsSync(FILES)) throw new Error("the page is not on the server yet");
  return store(path, content, String(note ?? "").replace(/\s+/g, " ").trim().slice(0, 200));
}

export const saves = (): Save[] => { const l = json<Save[]>(LIST, []); return Array.isArray(l) ? l : []; };
/** back to an older version; the one in use is kept as a save too */
export function goBack(id: unknown) {
  const s = saves().find((x) => x.id === id); if (!s || !okPath(s.path) || !/^[0-9a-f_]+$/.test(s.id)) throw new Error("this save is not there any more");
  return store(s.path, readFileSync(join(SAVES, `${s.id}.json`), "utf8"), `back to the version of ${new Date(Date.parse(s.from) + 5 * 3600e3).toISOString().slice(0, 16).replace("T", " ")} PKT`);
}

// ---- the page as it is served: index.html stays as it is on the server, only the site's font is put in front of it ----
const FONT = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"><style>body{font-family:"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",sans-serif}</style>`;
export const openToAll = () => existsSync(join(DIR, "open.txt"));
export const pageReady = () => existsSync(join(FILES, "index.html"));
/** a file of the page with its headers, null = no such file. Only the page's own script may run (by its hash): a text of a data file never can */
export function pageFile(name: string): { body: Uint8Array<ArrayBuffer>; headers: Record<string, string> } | null {
  const base = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
  try {
    if (name === "index.html") {
      const html = readFileSync(join(FILES, name), "utf8"), own = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`).join(" ");
      return { body: new Uint8Array(Buffer.from(html.replace("</head>", () => `${FONT}</head>`))), headers: { ...base, "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": `default-src 'none'; script-src ${own || "'none'"}; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'` } };
    }
    if (name === "logo.webp") return { body: new Uint8Array(readFileSync(join(FILES, name))), headers: { ...base, "Content-Type": "image/webp" } };
    if (okPath(name)) return { body: new Uint8Array(readFileSync(join(FILES, name))), headers: { ...base, "Content-Type": "application/json; charset=utf-8" } };
  } catch { /* not there */ }
  return null;
}

// ---- the page's own login: one password, chosen by its owner with a set-up link that works once. No login of the site opens this page ----
type Login = { salt: string; hash: string; secret: string; at: string };
const login = () => json<Login | null>(LOGIN, null);
const scr = (pw: string, salt: string) => new Promise<string>((ok, no) => scrypt(pw.normalize("NFKC"), salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k.toString("hex")))));
export const hasLogin = () => !!login();

const COOKIE = "gm_in", DAYS = 30;
const mac = (v: string, secret: string) => createHmac("sha256", secret).update(v).digest("base64url");
export const cookieOut = (secure: boolean) => `${COOKIE}=; Path=/golden-mine; Max-Age=0; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
function cookieIn(l: Login, secure: boolean) { const until = String(Date.now() + DAYS * 86400e3); return `${COOKIE}=${until}.${mac(until, l.secret)}; Path=/golden-mine; Max-Age=${DAYS * 86400}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`; }
/** is this request from the page's owner? */
export function isOwner(request: Request): boolean {
  const l = login(), c = (request.headers.get("cookie") ?? "").split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1), [until, sig] = (c ?? "").split(".");
  return !!l && !!until && !!sig && /^\d{10,16}$/.test(until) && Number(until) > Date.now() && same(sig, mac(until, l.secret));
}

// wrong passwords: at most 8 from one address and 40 from all in 15 minutes
const WRONG: { ip: string; t: number }[] = [];
export const tooMany = (ip: string) => { const since = Date.now() - 15 * 60e3; while (WRONG.length && WRONG[0].t < since) WRONG.shift(); return WRONG.length >= 40 || WRONG.filter((x) => x.ip === ip).length >= 8; };
export async function signInMine(password: unknown, ip: string, secure: boolean): Promise<string | null> {
  const l = login(); if (!l || typeof password !== "string" || !password || password.length > 200) return null;
  // counted before the slow check, so that many tries at once do not pass the limit
  const w = { ip, t: Date.now() }; WRONG.push(w); if (!same(await scr(password, l.salt), l.hash)) return null;
  const i = WRONG.indexOf(w); if (i >= 0) WRONG.splice(i, 1); return cookieIn(l, secure);
}
export const setupOpen = (code: unknown) => { const s = json<{ hash?: string; until?: number } | null>(SETUP, null); return !!s?.hash && Number(s.until) > Date.now() && typeof code === "string" && code.length >= 32 && same(createHash("sha256").update(code).digest("hex"), s.hash.toLowerCase()); };
/** a new password with the set-up link: the link is used up, every browser signed in before is out */
export async function setUp(code: unknown, password: unknown, secure: boolean): Promise<string> {
  if (!setupOpen(code)) throw new Error("This set-up link was used already or is too old. Please ask for a new one.");
  if (typeof password !== "string" || password.length < MIN_PASSWORD || password.length > 200) throw new Error(`The password needs at least ${MIN_PASSWORD} characters.`);
  rmSync(SETUP, { force: true }); rmSync(LINK, { force: true });
  const salt = randomBytes(16).toString("hex"), l: Login = { salt, hash: await scr(password, salt), secret: randomBytes(32).toString("base64url"), at: new Date().toISOString() };
  put(LOGIN, JSON.stringify(l)); if (!mineKey()) newKey(); return cookieIn(l, secure);
}

// ---- the key of the page's own connector address ----
export const mineKey = (): string | null => { try { const k = readFileSync(KEY, "utf8").trim(); return k.length >= 32 ? k : null; } catch { return null; } };
export const newKey = () => { const k = randomBytes(32).toString("base64url"); put(KEY, k); return k; };
/** does this key open the two tools? */
export const isMineKey = (k: string) => { const own = mineKey(); return !!own && !!k && same(k, own); };
