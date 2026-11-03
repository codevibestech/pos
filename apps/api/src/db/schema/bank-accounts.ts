import type { BankAccountValues } from "@pos/contracts";
import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, pgTable, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { createdAt, paise } from "./_shared.ts";
import { users } from "./auth.ts";
import { businesses } from "./businesses.ts";

export const bankAccounts = pgTable("bank_accounts", {
  id: uuid("id").primaryKey(),
  businessId: uuid("business_id").notNull().references(() => businesses.id),
  name: varchar("name", { length: 40 }).notNull(),
  details: jsonb("details").$type<BankAccountValues["details"]>(),
  upiId: varchar("upi_id", { length: 255 }),
  version: integer("version").notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  updatedByUserId: uuid("updated_by_user_id").notNull().references(() => users.id),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
}, table => [
  unique("bank_accounts_business_id_id_uq").on(table.businessId, table.id),
  index("bank_accounts_business_archived_idx").on(table.businessId, table.archivedAt),
  check("bank_accounts_version_positive", sql`${table.version} > 0`),
]);

/** One immutable starting entry; never a mutable balance or a running total. */
export const bankOpeningEntries = pgTable("bank_opening_entries", {
  id: uuid("id").primaryKey(),
  businessId: uuid("business_id").notNull().references(() => businesses.id),
  bankAccountId: uuid("bank_account_id").notNull(),
  amountPaise: paise("amount_paise").notNull(),
  asOfDate: date("as_of_date", { mode: "string" }).notNull(),
  createdAt: createdAt(),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
}, table => [
  unique("bank_opening_entries_account_uq").on(table.businessId, table.bankAccountId),
  foreignKey({ name: "bank_opening_entries_account_fk", columns: [table.businessId, table.bankAccountId], foreignColumns: [bankAccounts.businessId, bankAccounts.id] }),
  // JSON/JavaScript boundaries must never round a BIGINT opening amount.
  check("bank_opening_entries_safe_amount", sql`${table.amountPaise} BETWEEN -9007199254740991 AND 9007199254740991`),
]);
