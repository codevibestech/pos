import {
  MAIN_GODOWN,
  createTransactionSchema,
  defaultInvoiceSettingsValues,
  defaultItemSettingsValues,
  previewInvoiceSchema,
  previewInvoiceResponseSchema,
  resolveInvoiceTerms,
  type PartyShippingAddress,
  type PreviewInvoiceInput,
  type PreviewInvoiceResponse,
} from "@pos/contracts";
import { resolveInvoiceCatalogueDefaults, invoiceDueDate, QTY_SCALE, sumPaise } from "@pos/domain";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { withTenant } from "../../db/tenant.ts";
import { requireCurrentMember, lockManagedBusiness } from "../../db/queries/manage-users.ts";
import { readInvoiceAvailability } from "../../db/queries/invoice-draft.ts";
import { readPartyBalance } from "../../db/queries/party-balance.ts";
import { items } from "../../db/schema/items.ts";
import { parties } from "../../db/schema/parties.ts";
import { businesses } from "../../db/schema/businesses.ts";
import { godowns } from "../../db/schema/godowns.ts";
import { businessInvoiceSettings } from "../../db/schema/invoice-settings.ts";
import { itemPricing } from "../../db/schema/item-pricing.ts";
import { businessItemSettings } from "../../db/schema/item-settings.ts";
import { badRequest, notFound } from "../../http/errors.ts";
import type { RequestContext } from "../../http/context.ts";
import { prepareInvoice } from "./transactions.service.ts";

export function previewInvoice(ctx: RequestContext, input: PreviewInvoiceInput) {
  const request = previewInvoiceSchema.parse(input);
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    await requireCurrentMember(tx, ctx, true);
    return previewInvoiceInTransaction(tx, ctx, request);
  });
}

/** Shared preview for a caller that already established and locked the tenant. */
export async function previewInvoiceInTransaction(
  tx: Tx,
  ctx: RequestContext,
  request: ReturnType<typeof previewInvoiceSchema.parse>,
  shippingOverride?: PartyShippingAddress,
) {
  const [contact] = await tx
    .select()
    .from(parties)
    .where(and(eq(parties.id, request.partyId), isNull(parties.deletedAt)));
  if (!contact) throw notFound("Party not found");
  const [business] = await tx.select().from(businesses).where(eq(businesses.id, ctx.businessId));
  const destinationState = shippingOverride?.stateCode ?? contact.stateCode;
  const catalogue = await tx
    .select()
    .from(items)
    .where(
      and(
        inArray(
          items.id,
          request.lines.map((line) => line.itemId),
        ),
        isNull(items.deletedAt),
      ),
    );
  const [itemSettings] = await tx
    .select()
    .from(businessItemSettings)
    .where(eq(businessItemSettings.businessId, ctx.businessId));
  const flags = itemSettings?.values ?? defaultItemSettingsValues();
  const pricingRows = await tx
    .select()
    .from(itemPricing)
    .where(
      inArray(
        itemPricing.itemId,
        catalogue.map((item) => item.id),
      ),
    );
  const priceSources: PreviewInvoiceResponse["priceSources"] = [];
  const lines = request.lines.map((line) => {
    const item = catalogue.find((item) => item.id === line.itemId);
    if (!item) throw badRequest("Choose active items from this business");
    const defaults = resolveInvoiceCatalogueDefaults(
      item,
      line,
      request.kind,
      request.invoiceDiscount?.timing === "before-tax",
      {
        wholesaleEnabled: flags.wholesalePriceEnabled,
        partyPricesEnabled: flags.partyWisePriceEnabled,
        partyId: contact.id,
        wholesale: pricingRows.find((row) => row.itemId === item.id)?.values.wholesale ?? null,
        partyPrices: pricingRows.find((row) => row.itemId === item.id)?.values.partyPrices ?? [],
      },
    );
    priceSources.push({
      lineId: line.id,
      source: defaults.source,
      pricingVersion: pricingRows.find((row) => row.itemId === item.id)?.version ?? 0,
    });
    return {
      ...line,
      ...defaults.values,
      ...(item.type === "product" && item.tracking.mode === "none" && !line.stockAllocations
        ? {
            stockAllocations: [
              {
                godownId: MAIN_GODOWN,
                batchId: null,
                qtyMilli: defaults.stockQtyMilli,
              },
            ],
          }
        : {}),
    };
  });
  const resolved = createTransactionSchema.parse({
    ...request,
    lines,
    mutationId: request.id,
    number: "PREVIEW",
    supplyType:
      request.supplyType ??
      (business?.stateCode && destinationState && business.stateCode !== destinationState
        ? "inter"
        : "intra"),
  });
  const value = await prepareInvoice(tx, ctx, resolved, 0, shippingOverride);
  const [saved] = await tx
    .select()
    .from(businessInvoiceSettings)
    .where(eq(businessInvoiceSettings.businessId, ctx.businessId));
  const settingsValues = saved?.values ?? defaultInvoiceSettingsValues();
  const rows = await readInvoiceAvailability(
    tx,
    ctx.businessId,
    catalogue.map((item) => item.id),
  );
  const availability = rows.map((row) => ({
    itemId: row.itemId,
    godownId: row.godownId ?? MAIN_GODOWN,
    batchId: row.batchId,
    serialId: row.serialId,
    qtyMilli: sumPaise([Number(row.quantity)]),
    latestDate: row.latestDate,
  }));
  const activeGodowns = await tx.select().from(godowns).where(isNull(godowns.archivedAt));
  const issues: PreviewInvoiceResponse["issues"] = [];
  if (!ctx.deviceId)
    issues.push({
      code: "device_required",
      message: "Register a device before posting an invoice",
    });
  if (!request.supplyType && (!business?.stateCode || !destinationState))
    issues.push({
      code: "supply_type_required",
      message: "Explicitly select supply type when a business or party state is missing",
    });
  const needs = new Map<
    string,
    {
      itemId: string;
      godownId: string;
      batchId: string | null;
      serialId: string | null;
      qtyMilli: number;
    }
  >();
  for (const line of value.lines) {
    if (line.itemTypeSnapshot === "service") continue;
    const selections = line.serialSelections
      ? line.serialSelections.map((row) => ({ ...row, batchId: null, qtyMilli: QTY_SCALE }))
      : (line.stockAllocations ?? []).map((row) => ({ ...row, serialId: null }));
    for (const row of selections) {
      const key = `${line.itemId}/${row.godownId}/${row.batchId}/${row.serialId}`;
      const previous = needs.get(key);
      needs.set(key, {
        ...row,
        itemId: line.itemId,
        qtyMilli: sumPaise([previous?.qtyMilli ?? 0, row.qtyMilli]),
      });
    }
  }
  const seenSerials = new Set<string>();
  for (const need of needs.values()) {
    if (need.serialId) {
      const serialKey = `${need.itemId}/${need.serialId}`;
      if (seenSerials.has(serialKey))
        issues.push({
          code: "duplicate_serial",
          message: "A serial can appear only once across all godowns",
        });
      seenSerials.add(serialKey);
    }
    const stock = availability.find(
      (row) =>
        row.itemId === need.itemId &&
        row.godownId === need.godownId &&
        row.batchId === need.batchId &&
        row.serialId === need.serialId,
    );
    if (need.godownId !== MAIN_GODOWN && !activeGodowns.some((row) => row.id === need.godownId))
      issues.push({ code: "inactive_godown", message: "Choose an active godown" });
    if (
      (stock?.latestDate && stock.latestDate > request.date) ||
      (need.serialId &&
        availability.some(
          (row) =>
            row.itemId === need.itemId &&
            row.serialId === need.serialId &&
            row.latestDate &&
            row.latestDate > request.date,
        ))
    )
      issues.push({
        code: "backdated_stock",
        message: "Invoice date precedes the latest selected stock movement",
      });
    if (need.serialId && need.qtyMilli !== QTY_SCALE)
      issues.push({
        code: "duplicate_serial",
        message: "A serial can appear only once in an invoice",
      });
    if (request.kind === "sale" && (stock?.qtyMilli ?? 0) < need.qtyMilli)
      issues.push({
        code: "insufficient_stock",
        message: `Insufficient stock for item ${need.itemId} at ${need.godownId}`,
      });
    if (
      request.kind === "purchase" &&
      need.serialId &&
      availability.some(
        (row) => row.itemId === need.itemId && row.serialId === need.serialId && row.qtyMilli !== 0,
      )
    )
      issues.push({
        code: "serial_in_stock",
        message: "A selected receipt serial is already in stock",
      });
  }
  const { mutationId: _mutationId, number: _number, ...resolvedInput } = resolved;
  const {
    createdAt: _createdAt,
    createdByUserId: _creator,
    deviceId: _device,
    number: _previewNumber,
    ...invoice
  } = value;
  return previewInvoiceResponseSchema.parse({
    input: { ...resolvedInput, shippingAddressId: value.shippingAddressId ?? null },
    invoice,
    party: {
      id: contact.id,
      version: contact.version,
      name: contact.name,
      address: contact.address,
      shipping: contact.shipping,
      balancePaise: await readPartyBalance(tx, ctx.businessId, contact.id, request.date),
      creditLimitPaise: contact.creditLimitPaise,
      suggestedDueDate: invoiceDueDate(request.date, contact.creditPeriodDays),
    },
    settings: {
      version: saved?.version ?? 0,
      values: settingsValues,
      terms: resolveInvoiceTerms(
        settingsValues,
        request.kind === "sale" ? "sales-invoice" : "purchase-invoice",
      ),
      bankAccountId: saved?.bankAccountId ?? null,
      paymentQrBankAccountId: saved?.paymentQrBankAccountId ?? null,
    },
    availability,
    priceSources,
    issues,
    canPost: issues.length === 0,
    warnings: [
      "Preview does not reserve stock or invoice numbers; posting revalidates current data.",
      ...(!business?.stateCode || !destinationState
        ? ["Supply type needs confirmation because a state is missing."]
        : []),
      ...(catalogue.some((item) => item.tracking.mode === "batch") &&
      (flags.wholesalePriceEnabled || flags.partyWisePriceEnabled)
        ? [
            "Batched items use batch prices; automatic wholesale and party prices for batches remain unsupported.",
          ]
        : []),
    ],
  });
}
