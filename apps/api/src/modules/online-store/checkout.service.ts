import {
  defaultOnlineStoreValues,
  onlineCheckoutSchema,
  onlineOrderSubmitResponseSchema,
  onlineOrderSubmitSchema,
  onlineQuoteResponseSchema,
  onlineQuoteSchema,
  shopperOrdersQuerySchema,
  shopperOrdersResponseSchema,
  type ShopperOrdersQuery,
  type ItemPricingValues,
  type OnlineCheckoutInput,
  type OnlineOrderSubmitInput,
} from "@pos/contracts";
import {
  calcInvoiceWithPricing,
  invoiceDueDate,
  QTY_SCALE,
  selectInvoiceSalePrice,
  sumPaise,
} from "@pos/domain";
import { createUpiPaymentQr } from "@pos/payments";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Tx } from "../../db/client.ts";
import { mutationRequestHash } from "../../db/mutations.ts";
import { readInvoiceAvailability } from "../../db/queries/invoice-draft.ts";
import { businesses } from "../../db/schema/businesses.ts";
import { itemPricing } from "../../db/schema/item-pricing.ts";
import { items } from "../../db/schema/items.ts";
import { onlineOrders } from "../../db/schema/online-orders.ts";
import type { businessOnlineStores } from "../../db/schema/online-store.ts";
import { appendSyncLog } from "../../db/sync.ts";
import { AppError, badRequest, conflict, notFound } from "../../http/errors.ts";
import { requireShopper, type VerifiedStorefrontSession } from "./shopper-auth.service.ts";
import { withPublishedStore } from "./storefront-context.ts";
import { readStoreUpiPayee } from "./storefront-payment.ts";
import { issueStoreToken, readStoreToken } from "./storefront-tokens.ts";

const dateFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const deliveryId = "01990000-0000-7000-8000-000000000001";
type Store = typeof businessOnlineStores.$inferSelect;
type Checkout = ReturnType<typeof onlineCheckoutSchema.parse>;
type Order = typeof onlineOrders.$inferSelect;

async function priceCheckout(tx: Tx, store: Store, request: Checkout) {
  const values = { ...defaultOnlineStoreValues, ...store.values };
  const [business] = await tx
    .select({ stateCode: businesses.stateCode })
    .from(businesses)
    .where(eq(businesses.id, store.businessId));
  if (!business?.stateCode)
    throw conflict("The merchant must configure a business state before checkout");
  const supplyType = business.stateCode === request.shipping.stateCode ? "intra" : "inter";

  const upiPayee =
    request.paymentMethod === "upi"
      ? await readStoreUpiPayee(tx, store.businessId, values.upiBankAccountId)
      : null;
  if (request.paymentMethod === "upi" ? !upiPayee : !values.codEnabled)
    throw conflict("This payment method is no longer available");

  const ids = request.lines.map((line) => line.itemId);
  const catalogue = await tx
    .select({
      id: items.id,
      name: items.name,
      unit: items.unit,
      type: items.type,
      tracking: items.tracking,
      ratePaise: items.salePricePaise,
      gstRateBp: items.gstRateBp,
      cessRateBp: items.cessRateBp,
      inclusive: items.priceIsInclusive,
      wholesale: sql<ItemPricingValues["wholesale"]>`${itemPricing.values}->'wholesale'`,
    })
    .from(items)
    .leftJoin(
      itemPricing,
      and(eq(itemPricing.businessId, items.businessId), eq(itemPricing.itemId, items.id)),
    )
    .where(
      and(
        eq(items.businessId, store.businessId),
        inArray(items.id, ids),
        isNull(items.deletedAt),
        eq(items.showInOnlineStore, true),
      ),
    );
  const availability =
    values.limitOrdersToStock || values.hideOutOfStock
      ? await readInvoiceAvailability(tx, store.businessId, ids)
      : [];
  const date = dateFormat.format(new Date());
  const lines = request.lines.map((line) => {
    const item = catalogue.find((row) => row.id === line.itemId);
    if (!item) throw conflict("One or more basket items are no longer available");
    if (item.tracking.mode === "serial" && line.qtyMilli % QTY_SCALE !== 0)
      throw badRequest("Serial-tracked items must be ordered in whole units");
    if (item.type === "product" && (values.limitOrdersToStock || values.hideOutOfStock)) {
      const batches = item.tracking.mode === "batch" ? item.tracking.batches : [];
      const stock = availability.filter(
        (row) =>
          row.itemId === item.id &&
          row.godownId === null &&
          (item.tracking.mode !== "batch" ||
            batches.some(
              (batch) =>
                batch.id === row.batchId &&
                !batch.archivedAt &&
                (!batch.expiresOn || batch.expiresOn >= date),
            )),
      );
      const onHand = stock.reduce((total, row) => total + BigInt(row.quantity), 0n);
      if (
        (values.limitOrdersToStock && onHand < BigInt(line.qtyMilli)) ||
        (values.hideOutOfStock && onHand <= 0n)
      )
        throw conflict(`Insufficient online stock for ${item.name}`);
    }
    const wholesale = selectInvoiceSalePrice(
      {
        wholesaleEnabled: values.wholesaleEnabled && item.tracking.mode !== "batch",
        partyPricesEnabled: false,
        partyId: "",
        wholesale: item.wholesale,
        partyPrices: [],
      },
      line.qtyMilli,
    );
    return {
      ...line,
      name: item.name,
      unit: item.unit,
      ratePaise: wholesale?.pricePaise ?? item.ratePaise,
      gstRateBp: item.gstRateBp,
      cessRateBp: item.cessRateBp,
      rateIsInclusive: wholesale?.priceIncludesTax ?? item.inclusive === 1,
    };
  });
  try {
    const merchandise = calcInvoiceWithPricing(lines, supplyType);
    if (merchandise.totalPaise < values.minOrderPaise)
      throw badRequest("Merchandise total is below the store minimum");
    const deliveryCharge =
      values.deliveryChargePaise > 0 &&
      (values.freeDeliveryFromPaise === null ||
        merchandise.totalPaise < values.freeDeliveryFromPaise)
        ? {
            id: deliveryId,
            name: "Delivery",
            amountPaise: values.deliveryChargePaise,
            gstRateBp: values.deliveryGstRateBp,
            cessRateBp: 0,
          }
        : null;
    const priced = deliveryCharge
      ? calcInvoiceWithPricing(lines, supplyType, { additionalCharges: [deliveryCharge] })
      : merchandise;
    const quote = onlineQuoteSchema.parse({
      ...request,
      lines: lines.map((line, index) => ({
        ...line,
        totalPaise: merchandise.lines[index]!.totalPaise,
      })),
      supplyType,
      merchandisePaise: merchandise.totalPaise,
      merchandiseTaxPaise: sumPaise([
        merchandise.cgstPaise,
        merchandise.sgstPaise,
        merchandise.igstPaise,
        merchandise.cessPaise,
      ]),
      deliveryCharge,
      deliveryPaise: sumPaise([priced.totalPaise, -merchandise.totalPaise]),
      totalPaise: priced.totalPaise,
    });
    if (request.paymentMethod === "upi" && quote.totalPaise === 0)
      throw badRequest("Use cash on delivery for a zero-value order");
    return { quote, upiPayee };
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError)
      throw badRequest("Basket pricing exceeds supported limits");
    throw error;
  }
}

function quoteFingerprint(shopperId: string, priced: Awaited<ReturnType<typeof priceCheckout>>) {
  return mutationRequestHash({ shopperId, ...priced });
}

export function quoteCheckout(
  slug: string,
  session: VerifiedStorefrontSession,
  input: OnlineCheckoutInput,
) {
  const request = onlineCheckoutSchema.parse(input);
  return withPublishedStore(slug, false, async (tx, store) => {
    const shopper = await requireShopper(tx, store.businessId, session);
    const priced = await priceCheckout(tx, store, request);
    const { accessToken: quoteToken, expiresAt } = await issueStoreToken(
      "checkout-quote",
      quoteFingerprint(shopper.id, priced),
      store.businessId,
      600,
    );
    return onlineQuoteResponseSchema.parse({ quote: priced.quote, quoteToken, expiresAt });
  });
}

type OrderSummarySource = Pick<
  Order,
  "id" | "quotationNumber" | "orderDate" | "status" | "version" | "createdAt"
> & {
  quote: Pick<Order["quote"], "paymentMethod" | "totalPaise">;
};

export function summarizeOnlineOrder(order: OrderSummarySource) {
  return {
    id: order.id,
    quotationNumber: order.quotationNumber,
    date: order.orderDate,
    expiresOn: invoiceDueDate(order.orderDate, 30),
    status: order.status,
    paymentMethod: order.quote.paymentMethod,
    totalPaise: order.quote.totalPaise,
    version: order.version,
    createdAt: order.createdAt.toISOString(),
  };
}

function shopperResponse(order: Order) {
  return onlineOrderSubmitResponseSchema.parse({
    order: {
      ...summarizeOnlineOrder(order),
      upi:
        order.upiPayee && order.status === "open"
          ? createUpiPaymentQr({
              upiId: order.upiPayee.upiId,
              payeeName: order.upiPayee.payeeName,
            })
          : null,
    },
  });
}

export function submitOnlineOrder(
  slug: string,
  session: VerifiedStorefrontSession,
  input: OnlineOrderSubmitInput,
) {
  const request = onlineOrderSubmitSchema.parse(input);
  const { mutationId, quoteToken, ...checkout } = request;
  const requestHash = mutationRequestHash(request);
  return withPublishedStore(slug, true, async (tx, store) => {
    const shopper = await requireShopper(tx, store.businessId, session);
    const [prior] = await tx
      .select()
      .from(onlineOrders)
      .where(
        and(
          eq(onlineOrders.businessId, store.businessId),
          eq(onlineOrders.shopperId, shopper.id),
          eq(onlineOrders.mutationId, mutationId),
        ),
      );
    if (prior) {
      if (prior.requestHash !== requestHash)
        throw conflict("Mutation ID already used for a different order request");
      return shopperResponse(prior);
    }
    const reviewed = await readStoreToken(quoteToken, "checkout-quote");
    if (reviewed?.businessId !== store.businessId)
      throw new AppError(409, "checkout_changed", "Get a new checkout quote and review it");
    const priced = await priceCheckout(tx, store, checkout);
    if (reviewed.subject !== quoteFingerprint(shopper.id, priced))
      throw new AppError(
        409,
        "checkout_changed",
        "Checkout terms changed. Get a new quote and review it",
      );

    // This runs under the business lock, alongside other storefront writes.
    const [last] = await tx
      .select({ sequence: onlineOrders.sequence })
      .from(onlineOrders)
      .where(eq(onlineOrders.businessId, store.businessId))
      .orderBy(desc(onlineOrders.sequence))
      .limit(1);
    const sequence = (last?.sequence ?? 0) + 1;
    if (sequence > 2_147_483_647) throw conflict("Online quotation series is exhausted");
    const [order] = await tx
      .insert(onlineOrders)
      .values({
        id: uuidv7(),
        businessId: store.businessId,
        shopperId: shopper.id,
        mutationId,
        requestHash,
        sequence,
        quotationNumber: `ON-${String(sequence).padStart(6, "0")}`,
        orderDate: dateFormat.format(new Date()),
        customerName: checkout.shipping.name,
        customerPhone: shopper.phone,
        quote: priced.quote,
        upiPayee: priced.upiPayee,
      })
      .returning();
    if (!order) throw new Error("Online order insert returned no row");
    await appendSyncLog(tx, {
      businessId: store.businessId,
      entity: "online-order",
      entityId: order.id,
      op: "create",
      version: order.version,
      payload: { status: order.status },
    });
    return shopperResponse(order);
  });
}

export function listShopperOrders(
  slug: string,
  session: VerifiedStorefrontSession,
  input: ShopperOrdersQuery,
) {
  const { page, perPage } = shopperOrdersQuerySchema.parse(input);
  return withPublishedStore(slug, false, async (tx, store) => {
    const shopper = await requireShopper(tx, store.businessId, session);
    const scope = and(
      eq(onlineOrders.businessId, store.businessId),
      eq(onlineOrders.shopperId, shopper.id),
    );
    const [totals] = await tx.select({ total: count() }).from(onlineOrders).where(scope);
    const total = totals?.total ?? 0;
    const start = (page - 1) * perPage;
    const rows =
      start >= total
        ? []
        : await tx
            .select({
              id: onlineOrders.id,
              quotationNumber: onlineOrders.quotationNumber,
              orderDate: onlineOrders.orderDate,
              status: onlineOrders.status,
              version: onlineOrders.version,
              createdAt: onlineOrders.createdAt,
              quote: {
                paymentMethod: sql<
                  Order["quote"]["paymentMethod"]
                >`${onlineOrders.quote}->>'paymentMethod'`,
                totalPaise: sql<number>`(${onlineOrders.quote}->>'totalPaise')::bigint`,
              },
              itemCount: sql<number>`jsonb_array_length(${onlineOrders.quote}->'lines')`,
            })
            .from(onlineOrders)
            .where(scope)
            .orderBy(desc(onlineOrders.sequence))
            .limit(perPage)
            .offset(start);
    return shopperOrdersResponseSchema.parse({
      orders: rows.map((row) => ({ ...summarizeOnlineOrder(row), itemCount: row.itemCount })),
      total,
      page,
      perPage,
    });
  });
}

export function getShopperOrder(slug: string, session: VerifiedStorefrontSession, id: string) {
  return withPublishedStore(slug, false, async (tx, store) => {
    const shopper = await requireShopper(tx, store.businessId, session);
    const [order] = await tx
      .select()
      .from(onlineOrders)
      .where(
        and(
          eq(onlineOrders.businessId, store.businessId),
          eq(onlineOrders.shopperId, shopper.id),
          eq(onlineOrders.id, id),
        ),
      );
    if (!order) throw notFound("Order not found");
    return shopperResponse(order);
  });
}
