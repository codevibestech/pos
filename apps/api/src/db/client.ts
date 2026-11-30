import "./types.ts"; // must come first — installs the int8 parser
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

import { env } from "../env.ts";
import * as schema from "./schema/index.ts";

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  enableChannelBinding: true,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 60_000,
});

// pg-pool discards the failed idle connection before emitting this event. Handle
// it so the process survives; the next checkout establishes a fresh connection.
// Never log the driver error/DSN, and never retry an interrupted transaction here.
pool.on("error", () => {
  console.error("Database idle connection failed; the pool will replace it.");
});

export const db = drizzle(pool, { schema });

/** Fail before serving requests if a configuration accidentally bypasses RLS. */
export async function verifyDatabaseRole(): Promise<void> {
  const {
    rows: [role],
  } = await pool.query("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user");
  if (!role || role.rolsuper || role.rolbypassrls)
    throw new Error("API requires a non-superuser, non-BYPASSRLS database role");
}

/** A transaction handle. Pass this, never `db`, inside withTenant. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function closeDb(): Promise<void> {
  await pool.end();
}
