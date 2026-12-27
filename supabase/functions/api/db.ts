import postgres from "postgres";
import { iso, type Row } from "./py.ts";

export const env = (k: string) => Deno.env.get(k) ?? "";

/** The Edge Function runs in the same region as the database, so a query takes about a millisecond.
 *  Dates stay as text; times become ISO text in UTC. */
export const sql = postgres(env("SUPABASE_DB_URL"), {
  max: 4,
  idle_timeout: 20,
  connect_timeout: 10,
  prepare: false,
  onnotice: () => {},
  connection: { TimeZone: "UTC" },
  types: {
    day: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
    time: { to: 1184, from: [1184], serialize: (x: string | Date) => (x instanceof Date ? x.toISOString() : x), parse: pgTime },
  },
});
function pgTime(x: string): string {
  const m = x.match(/^(\S+) (\d\d:\d\d:\d\d)(?:\.(\d+))?\+00$/);
  return m ? `${m[1]}T${m[2]}${m[3] ? `.${m[3].padEnd(6, "0")}` : ""}+00:00` : iso(new Date(x));
}
// deno-lint-ignore no-explicit-any
export type Sql = any;

const JSON_COLUMNS = new Set(["raw_json", "unusual", "sources", "warning_signs", "steps_done", "proposed_reminders", "contacts"]);
function clean(row: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) if (v !== undefined) out[k] = JSON_COLUMNS.has(k) && v !== null ? sql.json(v) : v;
  return out;
}
export async function insert(table: string, row: Row, db: Sql = sql): Promise<Row> {
  return (await db`insert into ${db(table)} ${db(clean(row))} returning *`)[0];
}
/** Many rows with the same columns. Missing values are stored as null. */
export async function insertAll(table: string, rows: Row[], db: Sql = sql): Promise<void> {
  if (!rows.length) return;
  const cols = [...new Set(rows.flatMap(Object.keys))];
  await db`insert into ${db(table)} ${db(rows.map((r) => clean(Object.fromEntries(cols.map((c) => [c, r[c] ?? null])))), ...cols)}`;
}
/** Every row is changed by its own id; callers have already checked that it belongs to the person. */
export async function update(table: string, id: string, changes: Row, db: Sql = sql): Promise<Row> {
  const c = clean(changes);
  if (!Object.keys(c).length) return (await db`select * from ${db(table)} where id = ${id}`)[0];
  return (await db`update ${db(table)} set ${db(c)} where id = ${id} returning *`)[0];
}
export const audit = (user: string | null, profile: string | null, action: string, detail: string | null, db: Sql = sql) =>
  db`insert into audit_log ${db({ user_id: user, profile_id: profile, action, detail })}`;
