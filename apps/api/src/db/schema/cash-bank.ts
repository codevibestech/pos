import type { CashBankEntryKind } from "@pos/contracts";
import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, pgTable, text, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { createdAt, paise } from "./_shared.ts";
import { users } from "./auth.ts";
import { bankAccounts } from "./bank-accounts.ts";
import { businesses } from "./businesses.ts";

/**
 * Append-only Cash & Bank entries (DWP-040): the Cash in hand opening, opening
 * corrections, add/reduce money and transfers. A null bank account means Cash in hand.
 * Balances are derived with bank openings and document payments; never stored.
 */
export const cashBankEntries = pgTable("cash_bank_entries", {
  id: uuid("id").primaryKey(),
  businessId: uuid("business_id").notNull().references(() => businesses.id),
  kind: text("kind").$type<CashBankEntryKind>().notNull(),
  bankAccountId: uuid("bank_account_id"),
  toBankAccountId: uuid("to_bank_account_id"),
  amountPaise: paise("amount_paise").notNull(),
  date: date("date", { mode: "string" }).notNull(),
  remarks: varchar("remarks", { length: 1000 }).notNull(),
  createdAt: createdAt(),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
}, (t) => [
  foreignKey({ name: "cash_bank_entries_account_fk", columns: [t.businessId, t.bankAccountId], foreignColumns: [bankAccounts.businessId, bankAccounts.id] }),
  foreignKey({ name: "cash_bank_entries_to_account_fk", columns: [t.businessId, t.toBankAccountId], foreignColumns: [bankAccounts.businessId, bankAccounts.id] }),
  // One Cash in hand opening per business.
  uniqueIndex("cash_bank_entries_cash_opening_uq").on(t.businessId).where(sql`${t.kind} = 'cash-opening'`),
  index("cash_bank_entries_business_date_idx").on(t.businessId, t.date),
  check("cash_bank_entries_kind_valid", sql`${t.kind} IN ('cash-opening','opening-correction','add','reduce','transfer')`),
  check("cash_bank_entries_safe_amount", sql`${t.amountPaise} BETWEEN -9007199254740991 AND 9007199254740991`),
  check("cash_bank_entries_positive_movement", sql`${t.kind} NOT IN ('add','reduce','transfer') OR ${t.amountPaise} > 0`),
  check("cash_bank_entries_nonzero_correction", sql`${t.kind} <> 'opening-correction' OR ${t.amountPaise} <> 0`),
  check("cash_bank_entries_cash_opening_is_cash", sql`${t.kind} <> 'cash-opening' OR ${t.bankAccountId} IS NULL`),
  // Only transfers have a destination, which differs from the source (null is Cash in hand).
  check("cash_bank_entries_transfer_accounts", sql`(${t.kind} <> 'transfer' AND ${t.toBankAccountId} IS NULL) OR (${t.kind} = 'transfer' AND ${t.bankAccountId} IS DISTINCT FROM ${t.toBankAccountId})`),
]);
