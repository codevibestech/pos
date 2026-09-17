import "./types.ts"; // must come first — installs the int8 parser
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

import { env } from "../env.ts";
import * as schema from "./schema/index.ts";

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

export const db = drizzle(pool, { schema });

/** A transaction handle. Pass this, never `db`, inside withTenant. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function closeDb(): Promise<void> {
  await pool.end();
}
