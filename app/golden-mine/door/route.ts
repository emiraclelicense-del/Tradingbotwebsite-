// the door of the private page Golden Mine: GET = may this browser see it, with the saves and the connector address for its owner;
// POST {do: "in" | "setup" | "out" | "back" | "key"}. The cookie goes only to /golden-mine
import { cookieOut, goBack, hasLogin, isOwner, mineKey, newKey, openToAll, pageReady, saves, setUp, setupOpen, signInMine, tooMany } from "../store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO = { "Cache-Control": "no-store" };
const say = (x: unknown, status = 200, cookie?: string) => Response.json(x, { status, headers: cookie ? { ...NO, "Set-Cookie": cookie } : NO });
const outside = () => ({ in: false, login: hasLogin(), ...(openToAll() ? { open: true, ready: pageReady() } : {}) });
const inside = () => ({ in: true, ready: pageReady(), saves: saves(), key: mineKey() });

export async function GET(request: Request) { return say(isOwner(request) ? inside() : outside()); }

export async function POST(request: Request) {
  // only from this site's own pages
  const site = request.headers.get("sec-fetch-site"), origin = request.headers.get("origin"), host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let from: string | null = null; try { from = origin ? new URL(origin).host : null; } catch { /* */ }
  if ((site && site !== "same-origin") || (origin && from !== host)) return say({ error: "refused" }, 403);
  const secure = !/^(localhost|127\.0\.0\.1)(:|$)/.test(host ?? ""), b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    if (b?.do === "setup") { if (b.look) return say({ ok: setupOpen(b.code) }); const c = await setUp(b.code, b.password, secure); return say(inside(), 200, c); }
    if (b?.do === "in") {
      const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
      if (tooMany(ip)) return say({ error: "Too many tries. Please try again in 15 minutes." }, 429);
      const c = await signInMine(b.password, ip, secure); return c ? say(inside(), 200, c) : say({ error: "This password is not right." }, 401);
    }
    if (b?.do === "out") return say(outside(), 200, cookieOut(secure));
    if (!isOwner(request)) return say({ error: "Please sign in." }, 401);
    if (b?.do === "back") { goBack(b.id); return say(inside()); }
    if (b?.do === "key") { newKey(); return say(inside()); }
    return say({ error: "refused" }, 400);
  } catch (e) { return say({ error: e instanceof Error ? e.message : "error" }, 400); }
}
