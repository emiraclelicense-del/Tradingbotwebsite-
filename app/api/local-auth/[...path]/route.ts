// Supabase Auth replacement for the website's own database (LOCAL_AUTH=1). The browser reaches it as /sb/auth/v1/*
// (next.config.ts), so supabase-js signInWithPassword / getSession / signOut work unchanged.
import { authRpc, localAuthOn, makeSession, readRefresh, signedIn } from "../../../local-stack";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path: string[] }> };

const fail = (status: number, error_code: string, msg: string) => Response.json({ code: status, error_code, msg }, { status });
const notFound = () => fail(404, "not_found", "Not found");

// at most 10 wrong passwords per address in 15 minutes
const FAILS = new Map<string, number[]>();
const WINDOW_MS = 15 * 60_000, MAX_FAILS = 10;
const clientIp = (request: Request) => (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
function blocked(ip: string) {
  const recent = (FAILS.get(ip) ?? []).filter((t) => t > Date.now() - WINDOW_MS);
  FAILS.set(ip, recent);
  return recent.length >= MAX_FAILS;
}
function failed(ip: string) {
  FAILS.set(ip, [...(FAILS.get(ip) ?? []), Date.now()]);
  if (FAILS.size > 5000) FAILS.clear();
}

export async function POST(request: Request, { params }: Ctx) {
  if (!localAuthOn()) return notFound();
  const [action] = (await params).path;
  if (action === "logout") return new Response(null, { status: 204 });
  if (action !== "token") return notFound();

  const body = await request.json().catch(() => ({}));
  const grant = new URL(request.url).searchParams.get("grant_type");
  try {
    if (grant === "password") {
      const ip = clientIp(request);
      if (blocked(ip)) return fail(429, "over_request_rate_limit", "Too many login attempts. Try again in 15 minutes.");
      const email = typeof body?.email === "string" ? body.email : "", password = typeof body?.password === "string" ? body.password : "";
      const user = email && password ? await authRpc("local_auth_login", { p_email: email, p_password: password }) : null;
      if (!user) {
        failed(ip);
        return fail(400, "invalid_credentials", "Invalid login credentials");
      }
      return Response.json(makeSession(user));
    }
    if (grant === "refresh_token") {
      const ref = typeof body?.refresh_token === "string" ? readRefresh(body.refresh_token) : null;
      const user = ref ? await authRpc("local_auth_user", { p_id: ref.userId }) : null;
      if (!ref || !user) return fail(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
      return Response.json(makeSession(user, ref.sessionId));
    }
    return fail(400, "validation_failed", "Unsupported grant type");
  } catch (error) {
    console.error("local-auth", error);
    return fail(503, "unexpected_failure", "Login is not available right now");
  }
}

export async function GET(request: Request, { params }: Ctx) {
  if (!localAuthOn()) return notFound();
  const [action] = (await params).path;
  if (action !== "user") return notFound();
  const claims = signedIn(request);
  if (!claims) return fail(403, "bad_jwt", "invalid JWT");
  try {
    const user = await authRpc("local_auth_user", { p_id: claims.sub });
    return user ? Response.json(user) : fail(403, "user_not_found", "User from sub claim in JWT does not exist");
  } catch (error) {
    console.error("local-auth", error);
    return fail(503, "unexpected_failure", "Login is not available right now");
  }
}
