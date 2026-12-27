// MyCareOS API as a Supabase Edge Function: the same addresses and answers as backend/app, next to the database.
import "./daily.ts";
import "./records.ts";
import { env } from "./db.ts";
import { HttpError } from "./py.ts";
import { dispatch, Reply } from "./router.ts";

const ORIGINS = (env("CORS_ORIGINS") || "https://mycareos.pages.dev,http://localhost:3000").split(",").map((o) => o.trim()).filter(Boolean);
const PRIVATE = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" };

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  return origin && ORIGINS.includes(origin) ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : { Vary: "Origin" };
}
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

async function answer(req: Request): Promise<Response> {
  const url = new URL(req.url), path = url.pathname.replace(/^\/(functions\/v1\/)?api(?=\/|$)/, "").replace(/(.)\/$/, "$1") || "/";
  if (path === "/health") return json({ status: "ok" });
  try {
    const out = await dispatch(req, url, path);
    if (out instanceof Response) return out;
    if (out instanceof Reply) return json(out.data, out.status);
    return out === undefined ? new Response(null, { status: 204 }) : json(out);
  } catch (e) {
    if (e instanceof HttpError) {
      const res = json({ detail: e.message, ...e.extra }, e.status);
      if (e.status === 401) res.headers.set("WWW-Authenticate", "Bearer");
      return res;
    }
    // The address and the text can hold health information, so only the kind of error is logged.
    const { name, code } = e as { name?: string; code?: string };
    console.error("unhandled error", req.method, path.replace(/[0-9a-f-]{36}|(?<=\/shared\/)[^/]+/gi, "…"), name, code ?? "");
    return json({ detail: "Something went wrong on our side. Try again in a minute." }, 500);
  }
}

Deno.serve({ port: Number(env("PORT")) || 8000 }, async (req) => {
  const extra = { ...PRIVATE, ...cors(req) };
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { ...extra, "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE", "Access-Control-Allow-Headers": "authorization, content-type, x-region", "Access-Control-Max-Age": "7200" } });
  }
  const res = await answer(req);
  for (const [k, v] of Object.entries(extra)) res.headers.set(k, v);
  return res;
});
