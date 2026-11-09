import { index, integer, pgTable, smallint, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { businessId, createdAt, id, paise, qtyMilli } from "./_shared.ts";

/**
 * Invoices are APPEND-ONLY. Never UPDATE or DELETE a row here.
 * Cancelling writes a reversal; correcting writes a new version. The original
 * always survives — it is a legal record and it may already be printed.
 */
export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    businessId: businessId(),
    deviceId: uuid("device_id").notNull(),

    /** Full series number, e.g. INV/C1/2526/0001. Assigned on the device. */
    number: varchar("number", { length: 40 }).notNull(),
    /** Financial year, e.g. 2526 for 2025-26. */
    finYear: varchar("fin_year", { length: 8 }).notNull(),

    partyId: uuid("party_id"),
    /** Snapshot: renaming a customer must not rewrite old invoices. */
    partyNameSnapshot: text("party_name_snapshot"),
    partyGstinSnapshot: varchar("party_gstin_snapshot", { length: 15 }),

    /** "intra" splits into CGST+SGST, "inter" is a single IGST. */
    supplyType: varchar("supply_type", { length: 5 }).notNull(),

    taxablePaise: paise("taxable_paise").notNull(),
    cgstPaise: paise("cgst_paise").notNull(),
    sgstPaise: paise("sgst_paise").notNull(),
    igstPaise: paise("igst_paise").notNull(),
    cessPaise: paise("cess_paise").notNull(),
    roundOffPaise: paise("round_off_paise").notNull(),
    totalPaise: paise("total_paise").notNull(),

    /**
     * Set only on a reversal row, pointing at the invoice it cancels.
     * The cancelled invoice itself is never touched — that is what keeps this
     * table genuinely append-only.
     */
    reversesId: uuid("reverses_id"),
    // Nullable for legacy invoices whose issue date was never stored separately.
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("invoices_business_idx").on(t.businessId),
    // Each device's series must be internally consecutive and unique.
    uniqueIndex("invoices_series_uq").on(t.businessId, t.number),
  ],
);

/**
 * Line items. Every tax-relevant value is SNAPSHOT here at creation.
 * Never join back to `items` to re-render an old invoice — a price or rate
 * change must not alter a bill that was already handed to a customer.
 */
export const invoiceLines = pgTable(
  "invoice_lines",
  {
    id: id(),
    businessId: businessId(),
    invoiceId: uuid("invoice_id").notNull(),
    lineNo: smallint("line_no").notNull(),

    itemId: uuid("item_id"),
    nameSnapshot: text("name_snapshot").notNull(),
    hsnSnapshot: varchar("hsn_snapshot", { length: 8 }),
    unitSnapshot: varchar("unit_snapshot", { length: 16 }),

    qtyMilli: qtyMilli("qty_milli").notNull(),
    ratePaise: paise("rate_paise").notNull(),
    discountPaise: paise("discount_paise").default(0).notNull(),
    gstRateBp: integer("gst_rate_bp").notNull(),
    cessRateBp: integer("cess_rate_bp").default(0).notNull(),

    taxablePaise: paise("taxable_paise").notNull(),
    cgstPaise: paise("cgst_paise").notNull(),
    sgstPaise: paise("sgst_paise").notNull(),
    igstPaise: paise("igst_paise").notNull(),
    cessPaise: paise("cess_paise").notNull(),
    totalPaise: paise("total_paise").notNull(),
  },
  (t) => [
    index("invoice_lines_invoice_idx").on(t.invoiceId),
    index("invoice_lines_business_idx").on(t.businessId),
  ],
);
