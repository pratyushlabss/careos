// A small router. Every /profiles/{pid} route gets its person from ownedProfile(), so none can forget the check.
import { currentUser, ownedProfile } from "./auth.ts";
import { env, sql, type Sql } from "./db.ts";
import { Person } from "./health.ts";
import { BAD_REQUEST, parse, type Shape } from "./input.ts";
import { addDays, HttpError, type Row } from "./py.ts";

export class Ctx {
  user = "";
  who!: Person;
  constructor(public req: Request, public url: URL, public args: string[]) {}
  /** The JSON body, checked. With `optional`, no body at all means every default. */
  async body(shape: Shape, o: { optional?: boolean; strict?: boolean } = {}): Promise<Row> {
    const raw = await this.req.text();
    if (!raw.trim() && o.optional) return parse(shape, {});
    let v: unknown;
    try {
      v = JSON.parse(raw);
    } catch {
      throw new HttpError(422, BAD_REQUEST);
    }
    return parse(shape, v === null && o.optional ? {} : v, "", o.strict);
  }
  query(shape: Shape): Row {
    return parse(shape, Object.fromEntries(this.url.searchParams));
  }
}
export class Reply {
  constructor(public status: number, public data: unknown) {}
}
export const created = (data: unknown) => new Reply(201, data);
export const saved = (isNew: boolean, data: unknown) => new Reply(isNew ? 201 : 200, data);

// deno-lint-ignore no-explicit-any
type Handler = (c: Ctx, ...args: string[]) => any;
interface Route { method: string; pattern: RegExp; handler: Handler; access: "anyone" | "signed in" | "own profile" }
export const routes: Route[] = [];
export function on(method: string, path: string, handler: Handler, access?: Route["access"]) {
  const pattern = new RegExp(`^${path.replace(/\{\w+\}/g, "([^/]+)").replaceAll(".", "\\.")}$`);
  routes.push({ method, pattern, handler, access: access ?? (path.startsWith("/profiles/{pid}") ? "own profile" : "signed in") });
}
export async function dispatch(req: Request, url: URL, path: string): Promise<unknown> {
  const here = routes.filter((r) => r.pattern.test(path));
  if (!here.length) throw new HttpError(404, "We could not find that page. Check the address and try again.");
  const route = here.find((r) => r.method === (req.method === "HEAD" ? "GET" : req.method));
  if (!route) throw new HttpError(405, "That action is not allowed here.");
  let args: string[];
  try {
    args = path.match(route.pattern)!.slice(1).map(decodeURIComponent);
  } catch {
    throw new HttpError(404, "We could not find that page. Check the address and try again.");
  }
  const c = new Ctx(req, url, args);
  if (route.access !== "anyone") c.user = await currentUser(req);
  if (route.access === "own profile") c.who = new Person(await ownedProfile(args.shift()!, c.user));
  return route.handler(c, ...args);
}

// Shared by the routes --------------------------------------------------------------------------------------
export const DAY = 86400000;
export function pastDay(day: string | null, who: Person, oldest = false): string {
  const d = day ?? who.today;
  if (d > who.today) throw new HttpError(422, "The date cannot be in the future. Check the date and try again.");
  if (oldest && d < addDays(who.today, -366)) throw new HttpError(422, "The date is more than a year ago. Check the date and try again.");
  return d;
}
/** Two requests at the same moment: the second finds the row already there. */
export const isDuplicate = (e: unknown) => (e as { code?: string })?.code === "23505";

const LIMITS: Record<string, [number, string]> = {
  upload: [Number(env("UPLOAD_PER_HOUR")) || 10, "You have uploaded {n} reports in the last hour. Please wait a while, then try again."],
  ask: [Number(env("ASK_PER_HOUR")) || 30, "You have asked {n} questions in the last hour. Please wait a while, then try again."],
  demo: [Number(env("DEMO_PER_HOUR")) || 200, "The demo is very busy right now. Please wait a while, then try again."],
};
export const EVERYONE = "00000000-0000-0000-0000-000000000000";
/** Copies of this function share no memory, so tries are counted in the database, one at a time for each person. */
export async function limit(user: string, action: "upload" | "ask" | "demo"): Promise<void> {
  const [max, message] = LIMITS[action], name = `try:${action}`;
  await sql.begin(async (db: Sql) => {
    await db`select pg_advisory_xact_lock(hashtext(${user + name}))`;
    await db`delete from audit_log where user_id = ${user} and action = ${name} and at < now() - interval '1 hour'`;
    const [{ n }] = await db`select count(*)::int as n from audit_log where user_id = ${user} and action = ${name}`;
    if (n >= max) throw new HttpError(429, message.replace("{n}", String(max)));
    await db`insert into audit_log ${db({ user_id: user, action: name })}`;
  });
}
