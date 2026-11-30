import {
  itemSerialOpeningSchema,
  itemSerialOpeningResponseSchema,
  MAIN_GODOWN,
  type ItemSerialOpening,
  type ItemSerialQuery,
} from "@pos/contracts";
import { and, eq, isNull } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { items } from "../../db/schema/items.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";
import { postSerialStock, serialStock } from "./serial-stock.ts";

async function serialItem(tx: Tx, itemId: string) {
  const [item] = await tx
    .select()
    .from(items)
    .where(and(eq(items.id, itemId), isNull(items.deletedAt)));
  if (!item) throw notFound("Item not found");
  if (item.tracking.mode !== "serial") throw badRequest("Choose a serialised item");
  return { item, serials: item.tracking.serials };
}

export function listItemSerials(ctx: RequestContext, query: ItemSerialQuery) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    await requireCurrentMember(tx, ctx);
    const { serials } = await serialItem(tx, query.itemId);
    const stock = await serialStock(tx, query.itemId);
    const result = [];
    for (const serial of serials) {
      const rows = stock.filter((row) => row.serialId === serial.id);
      const location = rows.find((row) => BigInt(row.qty) === 1000n);
      result.push({
        ...serial,
        status: !rows.length
          ? ("unposted" as const)
          : location
            ? ("available" as const)
            : ("out" as const),
        godownId: location ? (location.godownId ?? MAIN_GODOWN) : null,
      });
    }
    return { itemId: query.itemId, serials: result };
  });
}

export function postSerialOpening(ctx: RequestContext, input: ItemSerialOpening) {
  const request = itemSerialOpeningSchema.parse(input);
  return writeTenantResource(
    ctx,
    "inventory.serial-opening.v1",
    request.itemId,
    request,
    itemSerialOpeningResponseSchema,
    async (tx) => {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
        new Date(),
      );
      if (request.date > today) throw badRequest("Opening stock cannot be posted in the future");
      const { serials } = await serialItem(tx, request.itemId);
      const selected = [];
      for (const serialId of request.serialIds) {
        const serial = serials.find((row) => row.id === serialId);
        if (!serial) throw badRequest("Serial does not belong to this item");
        if ((await serialStock(tx, request.itemId, serialId)).length)
          throw conflict("Serial opening stock is already posted");
        selected.push({ serialId, godownId: serial.openingGodownId });
      }
      const movements = await postSerialStock(
        tx,
        ctx,
        request.itemId,
        selected,
        request.mutationId,
        request.date,
        "opening",
        1,
      );
      return {
        response: { movements },
        events: movements.map((movement) => ({
          entity: "stock-movement",
          entityId: movement.id,
          op: "create" as const,
          payload: movement,
        })),
      };
    },
  );
}
