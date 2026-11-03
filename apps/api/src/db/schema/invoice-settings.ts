import type { InvoiceSettingsValues } from "@pos/contracts";
import { sql } from "drizzle-orm";
import { check, foreignKey, integer, jsonb, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { businesses } from "./businesses.ts";
import { users } from "./auth.ts";
import { bankAccounts } from "./bank-accounts.ts";

/** One mutable preference document per business; financial records stay separate. */
export const businessInvoiceSettings = pgTable("business_invoice_settings", {
  businessId: uuid("business_id").primaryKey().references(() => businesses.id),
  values: jsonb("values").$type<InvoiceSettingsValues>().notNull(),
  version: integer("version").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  updatedByUserId: uuid("updated_by_user_id").notNull().references(() => users.id),
  bankAccountId: uuid("bank_account_id"),
  paymentQrBankAccountId: uuid("payment_qr_bank_account_id"),
}, table => [
  check("business_invoice_settings_version_positive", sql`${table.version} > 0`),
  foreignKey({ name: "invoice_settings_bank_account_fk", columns: [table.businessId, table.bankAccountId], foreignColumns: [bankAccounts.businessId, bankAccounts.id] }),
  foreignKey({ name: "invoice_settings_payment_qr_account_fk", columns: [table.businessId, table.paymentQrBankAccountId], foreignColumns: [bankAccounts.businessId, bankAccounts.id] }),
]);
