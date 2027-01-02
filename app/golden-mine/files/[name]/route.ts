// the files of the private page Golden Mine, for its owner, or for every visitor while open.txt is there (../../store.ts); else this address does not exist
import { isOwner, openToAll, pageFile } from "../../store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const f = openToAll() || isOwner(request) ? pageFile((await params).name) : null;
  return f ? new Response(f.body, { headers: f.headers }) : new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}
