// Golden Grid versions (Kaiser 20 Dec pack, spec section C): Kaiser's data files for the Golden Dashboard's version row - the
// Back-test view (engine zones 2021-2026) and his own calculation of the live days (kept for the checks). The files are confidential:
// they are never in this (public) repository, only in a folder on the server (env GOLDEN_VERSIONS_DIR), see dashboard/versions-files.ts.
import { readVersionsFiles } from "../../dashboard/versions-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const f = await readVersionsFiles();
    if (!f) return Response.json({ error: "the versions data is not on this server yet" }, { status: 404 });
    return new Response(f.body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60, s-maxage=300" } });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500 });
  }
}
