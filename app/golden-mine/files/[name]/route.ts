// the files of the private page Golden Mine, only for its owner (../../store.ts); for every other one this address does not exist
import { isOwner, pageFile } from "../../store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const f = isOwner(request) ? pageFile((await params).name) : null;
  return f ? new Response(f.body, { headers: f.headers }) : new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}
