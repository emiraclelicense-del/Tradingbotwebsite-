// Supabase Storage replacement for the website's own server (LOCAL_AUTH=1): the Trade History proof images.
// The browser reaches it as /sb/storage/v1/* (next.config.ts); files live in LOCAL_STORAGE_DIR/<bucket>/<path>.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { localAuthOn, signedIn } from "../../../local-stack";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path: string[] }> };

const BUCKETS = new Set(["trade-proofs"]);
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

const fail = (status: number, error: string, message: string) => Response.json({ statusCode: String(status), error, message }, { status });
const notFound = () => fail(404, "not_found", "Object not found");

function root() {
  const dir = process.env.LOCAL_STORAGE_DIR || (process.env.GOLDEN_VERSIONS_DIR ? join(dirname(process.env.GOLDEN_VERSIONS_DIR), "storage") : "");
  if (!dir) throw new Error("LOCAL_STORAGE_DIR is not set");
  return dir;
}

/** bucket + safe file path (plain names only, an image extension), else null */
function target(bucket: string | undefined, parts: string[]) {
  if (!bucket || !BUCKETS.has(bucket) || parts.length === 0 || parts.length > 4) return null;
  if (!parts.every((p) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(p) && !p.includes(".."))) return null;
  const type = TYPES[parts[parts.length - 1].split(".").pop()!.toLowerCase()];
  return type ? { key: `${bucket}/${parts.join("/")}`, file: join(root(), bucket, ...parts), type } : null;
}

const isImage = (b: Buffer, type: string) =>
  type === "image/png" ? b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  : type === "image/jpeg" ? b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  : type === "image/gif" ? b.subarray(0, 4).toString("latin1") === "GIF8"
  : b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP";

// GET object/public/<bucket>/<path>: anyone may view a proof image
export async function GET(_request: Request, { params }: Ctx) {
  if (!localAuthOn()) return notFound();
  const [kind, access, bucket, ...rest] = (await params).path;
  if (kind !== "object" || access !== "public") return notFound();
  const t = target(bucket, rest);
  if (!t) return notFound();
  const body = await readFile(t.file).catch(() => null);
  if (!body) return notFound();
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": t.type, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" },
  });
}

// POST object/<bucket>/<path>: signed-in upload (storage-js sends a form with the file under the name "")
export async function POST(request: Request, { params }: Ctx) {
  if (!localAuthOn()) return notFound();
  if (!signedIn(request)) return fail(403, "Unauthorized", "Sign in to upload");
  const [kind, bucket, ...rest] = (await params).path;
  if (kind !== "object") return notFound();
  const t = target(bucket, rest);
  if (!t) return fail(400, "InvalidKey", "Invalid file path or type");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 64 * 1024) return fail(413, "Payload too large", "Max 5 MB");

  let bytes: Buffer;
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.startsWith("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    const file = form ? [...form.values()].find((v): v is File => typeof v !== "string") : undefined;
    if (!file) return fail(400, "InvalidRequest", "No file");
    bytes = Buffer.from(await file.arrayBuffer());
  } else {
    bytes = Buffer.from(await request.arrayBuffer());
  }
  if (bytes.length === 0 || bytes.length > MAX_BYTES) return fail(413, "Payload too large", "The image must be 5 MB or smaller");
  if (!isImage(bytes, t.type)) return fail(415, "InvalidMimeType", "Only PNG, JPG, WEBP or GIF images");

  const upsert = request.headers.get("x-upsert") === "true";
  await mkdir(dirname(t.file), { recursive: true });
  try {
    await writeFile(t.file, bytes, { flag: upsert ? "w" : "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return fail(409, "Duplicate", "The resource already exists");
    console.error("local-storage", error);
    return fail(500, "internal", "Could not store the file");
  }
  return Response.json({ Id: randomUUID(), Key: t.key });
}

// DELETE object/<bucket> {prefixes: [paths]}: signed-in remove
export async function DELETE(request: Request, { params }: Ctx) {
  if (!localAuthOn()) return notFound();
  if (!signedIn(request)) return fail(403, "Unauthorized", "Sign in to remove files");
  const [kind, bucket, ...extra] = (await params).path;
  if (kind !== "object" || extra.length) return notFound();
  const body = await request.json().catch(() => null);
  const prefixes: unknown[] = Array.isArray(body?.prefixes) ? body.prefixes.slice(0, 100) : [];
  const removed = [];
  for (const p of prefixes) {
    const t = typeof p === "string" ? target(bucket, p.split("/")) : null;
    if (t && await unlink(t.file).then(() => true, () => false)) removed.push({ name: p, bucket_id: bucket });
  }
  return Response.json(removed);
}
