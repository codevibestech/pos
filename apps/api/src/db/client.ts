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

// A connection checked out for a transaction has no pool listener. If the network drops
// between its queries (e.g. the host loses internet to a remote database), the driver emits
// 'error' on that client and an unhandled event would crash the whole API process. The
// in-flight request still fails normally; the pool then discards the broken connection.
pool.on("connect", (client) => {
  client.on("error", () => {
    console.error("Database connection failed; it will be replaced on next use.");
  });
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
