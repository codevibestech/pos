import type { Config } from "drizzle-kit";

export default {
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL! },
  // Never let drizzle-kit drop something it doesn't understand — the RLS
  // policies and triggers in drizzle/manual/ are not in the schema file.
  strict: true,
  verbose: true,
} satisfies Config;
