// Login tokens for the website on its own database (LOCAL_AUTH=1): Supabase-style JWTs signed with the PostgREST secret.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const localAuthOn = () => process.env.LOCAL_AUTH === "1";

const ACCESS_SECONDS = 3600;
const REFRESH_SECONDS = 30 * 24 * 3600;

function secret() {
  const s = process.env.PGRST_JWT_SECRET;
  if (!s || s.length < 32) throw new Error("PGRST_JWT_SECRET is not set");
  return s;
}
// refresh tokens use their own key, so PostgREST never accepts one as an access token
const accessKey = () => secret();
const refreshKey = () => createHmac("sha256", secret()).update("golden-refresh-token").digest();

const b64 = (s: string) => Buffer.from(s).toString("base64url");

function sign(claims: Record<string, unknown>, key: string | Buffer) {
  const data = `${b64(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64(JSON.stringify(claims))}`;
  return `${data}.${createHmac("sha256", key).update(data).digest("base64url")}`;
}

function verify(token: string, key: string | Buffer): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const want = createHmac("sha256", key).update(`${parts[0]}.${parts[1]}`).digest();
  const got = Buffer.from(parts[2], "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const head = JSON.parse(Buffer.from(parts[0], "base64url").toString());
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    if (head?.alg !== "HS256" || typeof claims?.exp !== "number" || claims.exp * 1000 <= Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

export type AuthUser = { id: string; email: string; app_metadata?: unknown; user_metadata?: unknown };

/** A session as Supabase Auth returns it from /token. */
export function makeSession(user: AuthUser, sessionId: string = randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  const access_token = sign({
    aud: "authenticated", role: "authenticated", iss: "golden", sub: user.id, email: user.email,
    app_metadata: user.app_metadata ?? {}, user_metadata: user.user_metadata ?? {},
    aal: "aal1", session_id: sessionId, is_anonymous: false, iat: now, exp: now + ACCESS_SECONDS,
  }, accessKey());
  const refresh_token = sign({ typ: "refresh", sub: user.id, sid: sessionId, iat: now, exp: now + REFRESH_SECONDS }, refreshKey());
  return { access_token, token_type: "bearer", expires_in: ACCESS_SECONDS, expires_at: now + ACCESS_SECONDS, refresh_token, user };
}

export function readRefresh(token: string) {
  const c = verify(token, refreshKey());
  return c?.typ === "refresh" && typeof c.sub === "string" ? { userId: c.sub, sessionId: String(c.sid ?? randomUUID()) } : null;
}

/** Claims of a signed-in user's access token from the Authorization header, else null. */
export function signedIn(request: Request) {
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "");
  const c = m ? verify(m[1].trim(), accessKey()) : null;
  return c?.role === "authenticated" && typeof c.sub === "string" ? c : null;
}

/** Call a login function in the database with the service key (see C:\sites\data\local-auth.sql). */
export async function authRpc(name: "local_auth_login" | "local_auth_user", args: Record<string, unknown>) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, ""), key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("database is not configured");
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST", cache: "no-store",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`database ${res.status}`);
  return (await res.json()) as AuthUser | null;
}
