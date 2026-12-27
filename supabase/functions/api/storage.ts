// Report files in the private Storage bucket. Failures are raised, never hidden: a person who deletes their data must
// not be told it worked while the file is still there. STORAGE_DIR keeps files in a folder instead, for local tests.
import { serviceKey } from "./auth.ts";
import { env } from "./db.ts";

const BUCKET = env("SUPABASE_BUCKET") || "reports";
const folder = env("STORAGE_DIR");
async function call(method: string, path: string, body?: BodyInit, headers: Record<string, string> = {}): Promise<Response> {
  const key = serviceKey();
  return await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${BUCKET}${path}`, { method, body, headers: { Authorization: `Bearer ${key}`, apikey: key, ...headers }, signal: AbortSignal.timeout(30000) });
}
async function ok(res: Response) {
  if (!res.ok) throw new Error(`storage answered ${res.status}`);
  await res.body?.cancel();
}
export async function put(key: string, data: Uint8Array, mime: string) {
  if (folder) {
    await Deno.mkdir(`${folder}/${key.split("/")[0]}`, { recursive: true });
    return Deno.writeFile(`${folder}/${key}`, data);
  }
  await ok(await call("POST", `/${key}`, data as BodyInit, { "Content-Type": mime, "x-upsert": "true" }));
}
export async function get(key: string): Promise<Uint8Array | null> {
  if (folder) return await Deno.readFile(`${folder}/${key}`).catch(() => null);
  const res = await call("GET", `/${key}`);
  if (res.ok) return new Uint8Array(await res.arrayBuffer());
  const why = await res.text();
  if (res.status === 404 || (res.status === 400 && why.includes("not_found"))) return null;
  throw new Error(`storage answered ${res.status}`);
}
export async function remove(...keys: string[]) {
  if (folder) return void await Promise.all(keys.map((k) => Deno.remove(`${folder}/${k}`).catch(() => {})));
  for (let i = 0; i < keys.length; i += 1000) await ok(await call("DELETE", "", JSON.stringify({ prefixes: keys.slice(i, i + 1000) }), { "Content-Type": "application/json" }));
}
