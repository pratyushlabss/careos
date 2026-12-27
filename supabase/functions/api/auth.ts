// Sign-in, as in backend/app/auth.py. A token is either a Supabase account's (checked with the project's public
// keys) or a demo one signed here. Each is checked only against its own key, algorithm and audience.
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, SignJWT } from "jose";
import { env, sql } from "./db.ts";
import { HttpError, type Row } from "./py.ts";

const NOT_SIGNED_IN = "You are not signed in. Open the demo or sign in, then try again.";
const BAD_TOKEN = "Your session has expired or is not valid. Open the demo again or sign in.";
const DEMO_AUDIENCE = "mycareos-demo";
const MODE = env("AUTH_MODE") || "both"; // both, supabase (accounts only) or demo
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The secret key Supabase gives every function; the newer keys arrive as a JSON object. */
export function serviceKey(): string {
  try {
    const keys = Object.values(JSON.parse(env("SUPABASE_SECRET_KEYS")));
    if (typeof keys[0] === "string") return keys[0];
  } catch { /* only the older key */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}
// JWT_SECRET if set. Otherwise a private value worked out from the service key, so there is nothing to set up.
let secret: Promise<Uint8Array> | null = null;
const demoSecret = () => (secret ??= (async () => {
  const bytes = new TextEncoder();
  if (env("JWT_SECRET").length >= 32) return bytes.encode(env("JWT_SECRET"));
  const from = env("SUPABASE_SERVICE_ROLE_KEY") || serviceKey();
  if (from.length < 32) throw new Error("no secret to sign demo tokens with");
  const key = await crypto.subtle.importKey("raw", bytes.encode(from), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes.encode("mycareos demo tokens v1")));
})());

let keys: ReturnType<typeof createRemoteJWKSet> | null = null;
async function claims(token: string) {
  if (MODE === "supabase" || (MODE === "both" && decodeProtectedHeader(token).alg !== "HS256")) {
    const issuer = `${env("SUPABASE_URL").replace(/\/$/, "")}/auth/v1`;
    keys ??= createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
    return (await jwtVerify(token, keys, { algorithms: ["ES256", "RS256"], audience: "authenticated", issuer, requiredClaims: ["exp", "sub"] })).payload;
  }
  return (await jwtVerify(token, await demoSecret(), { algorithms: ["HS256"], audience: DEMO_AUDIENCE, requiredClaims: ["exp", "sub"] })).payload;
}

export async function currentUser(req: Request): Promise<string> {
  const [, token] = (req.headers.get("authorization") ?? "").match(/^bearer\s+(\S+)\s*$/i) ?? [];
  if (!token) throw new HttpError(401, NOT_SIGNED_IN);
  try {
    const { sub } = await claims(token);
    if (sub && UUID.test(sub)) return sub.toLowerCase();
  } catch { /* expired, forged, wrong algorithm or audience */ }
  throw new HttpError(401, BAD_TOKEN);
}

export function demoAllowed() {
  if (MODE === "supabase") throw new HttpError(404, "Demo sign-in is turned off here. Sign in with your account instead.");
}
export async function demoToken(user: string): Promise<string> {
  return new SignJWT({ role: "demo" }).setProtectedHeader({ alg: "HS256", typ: "JWT" }).setSubject(user).setAudience(DEMO_AUDIENCE).setIssuedAt().setExpirationTime("24h").sign(await demoSecret());
}

/** The one guard for every /profiles/{pid} route: 404 unless the profile is this person's own. */
export async function ownedProfile(pid: string, user: string): Promise<Row> {
  const p = UUID.test(pid) ? (await sql`select * from profiles where id = ${pid} and user_id = ${user}`)[0] : null;
  if (!p) throw new HttpError(404, "We could not find that profile. Pick one of your own profiles and try again.");
  return p;
}
