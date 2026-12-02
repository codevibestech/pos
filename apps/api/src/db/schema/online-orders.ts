import type { OnlineQuote, OnlineShopperProfile } from "@pos/contracts";
import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { businessOnlineStores } from "./online-store.ts";
import { postedTransactions } from "./transactions.ts";
import { createdAt } from "./_shared.ts";

export const onlineShoppers = pgTable(
  "online_shoppers",
  {
    id: uuid("id").primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businessOnlineStores.businessId),
    phone: text("phone").notNull(),
    passwordHash: text("password_hash").notNull(),
    profile: jsonb("profile").$type<OnlineShopperProfile | null>(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("online_shoppers_business_phone_key").on(t.businessId, t.phone),
    unique("online_shoppers_business_id_key").on(t.businessId, t.id),
  ],
);

export const onlineShopperAttempts = pgTable(
  "online_shopper_attempts",
  {
    businessId: uuid("business_id")
      .notNull()
      .references(() => businessOnlineStores.businessId),
    key: text("key").notNull(),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.businessId, t.key] }),
    index("online_shopper_attempts_window_idx").on(t.businessId, t.windowStartedAt),
  ],
);

export const onlineOrders = pgTable(
  "online_orders",
  {
    id: uuid("id").primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businessOnlineStores.businessId),
    shopperId: uuid("shopper_id").notNull(),
    mutationId: uuid("mutation_id").notNull(),
    requestHash: text("request_hash").notNull(),
    sequence: integer("sequence").notNull(),
    quotationNumber: text("quotation_number").notNull(),
    orderDate: date("order_date", { mode: "string" }).notNull(),
    createdAt: createdAt(),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    quote: jsonb("quote").$type<OnlineQuote>().notNull(),
    upiPayee: jsonb("upi_payee").$type<{
      bankAccountId: string;
      upiId: string;
      payeeName: string;
    }>(),
    status: text("status").$type<"open" | "invoiced" | "cancelled">().notNull().default("open"),
    version: integer("version").notNull().default(1),
    invoiceId: uuid("invoice_id"),
    cancellationReason: text("cancellation_reason"),
  },
  (t) => [
    unique("online_orders_quotation_sequence_key").on(t.businessId, t.sequence),
    unique("online_orders_shopper_mutation_key").on(t.businessId, t.shopperId, t.mutationId),
    unique("online_orders_invoice_key").on(t.businessId, t.invoiceId),
    index("online_orders_date_idx").on(t.businessId, t.orderDate, t.sequence),
    foreignKey({
      name: "online_orders_shopper_tenant_fk",
      columns: [t.businessId, t.shopperId],
      foreignColumns: [onlineShoppers.businessId, onlineShoppers.id],
    }),
    foreignKey({
      name: "online_orders_invoice_tenant_fk",
      columns: [t.businessId, t.invoiceId],
      foreignColumns: [postedTransactions.businessId, postedTransactions.id],
    }),
    check(
      "online_orders_status_valid",
      sql`
    (${t.status} = 'open' and ${t.invoiceId} is null and ${t.cancellationReason} is null and ${t.version} = 1)
    or (${t.status} = 'invoiced' and ${t.invoiceId} is not null and ${t.cancellationReason} is null and ${t.version} = 2)
    or (${t.status} = 'cancelled' and ${t.invoiceId} is null and ${t.cancellationReason} is not null and ${t.version} = 2)
  `,
    ),
  ],
);
