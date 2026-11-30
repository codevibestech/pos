import type { OnlineStoreValues } from "@pos/contracts";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  jsonb,
  pgTable,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth.ts";
import { businesses } from "./businesses.ts";

export const businessOnlineStores = pgTable(
  "business_online_stores",
  {
    businessId: uuid("business_id")
      .primaryKey()
      .references(() => businesses.id),
    slug: varchar("slug", { length: 64 }),
    published: boolean("published").notNull(),
    values: jsonb("values").$type<OnlineStoreValues>().notNull(),
    version: integer("version").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    updatedByUserId: uuid("updated_by_user_id")
      .notNull()
      .references(() => users.id),
  },
  (table) => [
    unique("business_online_stores_slug_key").on(table.slug),
    check(
      "business_online_stores_slug_valid",
      sql`char_length(${table.slug}) >= 3 and ${table.slug} ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'`,
    ),
    check(
      "business_online_stores_public_slug",
      sql`not ${table.published} or ${table.slug} is not null`,
    ),
    check("business_online_stores_version_positive", sql`${table.version} > 0`),
  ],
);
