import type { PartyProfile, PartyBankDetails, PartyDefinitionKind } from "@pos/contracts";
import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, pgTable, smallint, text, unique, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { businessId, createdAt, deletedAt, id, paise, updatedAt } from "./_shared.ts";
import { users } from "./auth.ts";
import { businesses } from "./businesses.ts";

export const partyDefinitions = pgTable("party_definitions", {
  id: id(),
  businessId: businessId().references(() => businesses.id),
  kind: text("kind").$type<PartyDefinitionKind>().notNull(),
  name: text("name").notNull(),
  version: integer("version").default(1).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
}, table => [
  unique("party_definitions_business_id_id_uq").on(table.businessId, table.id),
  uniqueIndex("party_definitions_active_name_uq").on(table.businessId, table.kind, sql`lower(${table.name})`)
    .where(sql`${table.deletedAt} IS NULL`),
  check("party_definitions_kind_valid", sql`${table.kind} IN ('category', 'custom-field')`),
  check("party_definitions_version_positive", sql`${table.version} > 0`),
]);

/** Versioned party master data. Billing street/state preserve the original columns. */
export const parties = pgTable("parties", {
  id: id(),
  businessId: businessId(),
  name: text("name").notNull(),
  phone: varchar("phone", { length: 20 }),
  gstin: varchar("gstin", { length: 15 }),
  stateCode: smallint("state_code"),
  address: text("address"),
  type: text("type").$type<PartyProfile["type"]>().default("customer").notNull(),
  categoryId: uuid("category_id"),
  email: varchar("email", { length: 254 }),
  pan: varchar("pan", { length: 10 }),
  city: text("city"),
  pincode: varchar("pincode", { length: 6 }),
  contactName: text("contact_name"),
  dateOfBirth: date("date_of_birth", { mode: "string" }),
  creditPeriodDays: integer("credit_period_days").default(30).notNull(),
  creditLimitPaise: paise("credit_limit_paise"),
  shipping: jsonb("shipping").$type<PartyProfile["shipping"]>().default({ addresses: [], defaultAddressId: null }).notNull(),
  customValues: jsonb("custom_values").$type<PartyProfile["customValues"]>().default([]).notNull(),
  bankDetails: jsonb("bank_details").$type<PartyBankDetails>(),
  version: integer("version").default(1).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
}, table => [
  index("parties_business_idx").on(table.businessId),
  index("parties_business_category_idx").on(table.businessId, table.categoryId),
  unique("parties_business_id_id_uq").on(table.businessId, table.id),
  foreignKey({ name: "parties_category_fk", columns: [table.businessId, table.categoryId], foreignColumns: [partyDefinitions.businessId, partyDefinitions.id] }),
  check("parties_type_valid", sql`${table.type} IN ('customer', 'supplier')`),
  check("parties_version_positive", sql`${table.version} > 0`),
  check("parties_credit_valid", sql`${table.creditPeriodDays} BETWEEN 0 AND 9999 AND (${table.creditLimitPaise} IS NULL OR ${table.creditLimitPaise} BETWEEN 0 AND 9007199254740991)`),
]);

/** Original opening fact, recorded once with party creation. */
export const partyOpeningEntries = pgTable("party_opening_entries", {
  id: id(),
  businessId: businessId().references(() => businesses.id),
  partyId: uuid("party_id").notNull(),
  amountPaise: paise("amount_paise").notNull(),
  asOfDate: date("as_of_date", { mode: "string" }).notNull(),
  createdAt: createdAt(),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
}, table => [
  unique("party_opening_entries_party_uq").on(table.businessId, table.partyId),
  foreignKey({ name: "party_opening_entries_party_fk", columns: [table.businessId, table.partyId], foreignColumns: [parties.businessId, parties.id] }),
  check("party_opening_entries_amount_valid", sql`${table.amountPaise} <> 0 AND ${table.amountPaise} BETWEEN -9007199254740991 AND 9007199254740991`),
]);
