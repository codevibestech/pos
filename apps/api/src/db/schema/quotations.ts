import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { Quotation, QuotationDocumentDraft } from "@pos/contracts";
import { users } from "./auth.ts";
import { businesses, devices } from "./businesses.ts";
import { parties } from "./parties.ts";
import { postedTransactions } from "./transactions.ts";

/**
 * Manual quotations (DWP-039). Non-posting: no stock, ledger or GST effect. The row holds
 * the current state; every change is also kept in append-only quotation_versions.
 */
export const quotations = pgTable(
  "quotations",
  {
    id: uuid("id").notNull(),
    businessId: uuid("business_id").notNull().references(() => businesses.id),
    number: text("number").notNull(),
    deviceId: uuid("device_id").notNull().references(() => devices.id),
    finYear: text("fin_year").notNull(),
    serial: integer("serial").notNull(),
    status: text("status").$type<Quotation["status"]>().notNull(),
    version: integer("version").notNull(),
    partyId: uuid("party_id").notNull(),
    date: date("date").notNull(),
    expiresOn: date("expires_on"),
    invoiceId: uuid("invoice_id"),
    draft: jsonb("draft").$type<QuotationDocumentDraft>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    updatedByUserId: uuid("updated_by_user_id").notNull().references(() => users.id),
  },
  (t) => [
    primaryKey({ columns: [t.businessId, t.id] }),
    unique("quotations_number_uq").on(t.businessId, t.number),
    unique("quotations_device_serial_uq").on(t.businessId, t.deviceId, t.finYear, t.serial),
    unique("quotations_invoice_uq").on(t.businessId, t.invoiceId),
    foreignKey({ columns: [t.businessId, t.partyId], foreignColumns: [parties.businessId, parties.id] }),
    foreignKey({ columns: [t.businessId, t.invoiceId], foreignColumns: [postedTransactions.businessId, postedTransactions.id] }),
    check("quotations_status_valid", sql`${t.status} IN ('open','converted','cancelled')`),
    check("quotations_invoice_matches_status", sql`(${t.status} = 'converted') = (${t.invoiceId} IS NOT NULL)`),
    index("quotations_business_date_idx").on(t.businessId, t.date, t.number),
  ],
);

export const quotationVersions = pgTable(
  "quotation_versions",
  {
    businessId: uuid("business_id").notNull(),
    quotationId: uuid("quotation_id").notNull(),
    version: integer("version").notNull(),
    action: text("action").$type<Quotation["versions"][number]["action"]>().notNull(),
    draft: jsonb("draft").$type<QuotationDocumentDraft>().notNull(),
    actorId: uuid("actor_id").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.businessId, t.quotationId, t.version] }),
    foreignKey({ columns: [t.businessId, t.quotationId], foreignColumns: [quotations.businessId, quotations.id] }),
    check("quotation_versions_action_valid", sql`${t.action} IN ('created','updated','cancelled','converted')`),
  ],
);
