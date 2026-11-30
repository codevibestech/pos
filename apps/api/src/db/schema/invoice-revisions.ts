import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { PostedTransaction } from "@pos/contracts";
import { postedTransactions } from "./transactions.ts";
import { users } from "./auth.ts";

/** Append-only corrections. The original transaction/invoice/line rows never change. */
export const invoiceRevisions = pgTable(
  "invoice_revisions",
  {
    id: uuid("id").primaryKey(),
    businessId: uuid("business_id").notNull(),
    transactionId: uuid("transaction_id").notNull(),
    version: integer("version").notNull(),
    effectiveDate: date("effective_date").notNull(),
    reason: text("reason").notNull(),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    document: jsonb("document").$type<PostedTransaction>().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.businessId, t.transactionId],
      foreignColumns: [postedTransactions.businessId, postedTransactions.id],
    }),
    unique("invoice_revisions_version_uq").on(t.businessId, t.transactionId, t.version),
    check("invoice_revisions_version_valid", sql`${t.version} BETWEEN 2 AND 1000000`),
  ],
);
