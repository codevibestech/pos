import {
  defaultItemSettingsValues,
  itemSettingsResponseSchema,
  mergeItemSettings,
  patchItemSettingsSchema,
  type PatchItemSettingsInput,
} from "@pos/contracts";
import { eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { businessItemSettings } from "../../db/schema/item-settings.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest, conflict } from "../../http/errors.ts";

export async function readSettings(tx: Tx, businessId: string) {
  const [row] = await tx
    .select()
    .from(businessItemSettings)
    .where(eq(businessItemSettings.businessId, businessId));
  return {
    businessId,
    version: row?.version ?? 0,
    updatedAt: row?.updatedAt.toISOString() ?? null,
    updatedByUserId: row?.updatedByUserId ?? null,
    values: { ...defaultItemSettingsValues(), ...row?.values },
  };
}

export function getItemSettings(ctx: RequestContext) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    await requireCurrentMember(tx, ctx);
    return itemSettingsResponseSchema.parse({
      itemSettings: await readSettings(tx, ctx.businessId),
    });
  });
}

export function patchItemSettings(ctx: RequestContext, input: PatchItemSettingsInput) {
  const request = patchItemSettingsSchema.parse(input);
  return writeTenantResource(
    ctx,
    "item-settings.patch.v1",
    ctx.businessId,
    request,
    itemSettingsResponseSchema,
    async (tx) => {
      const current = await readSettings(tx, ctx.businessId);
      if (current.version !== request.baseVersion)
        throw conflict(`Item settings changed on the server (version ${current.version})`);
      const values = mergeItemSettings(current.values, request.changes);
      if (!values)
        throw badRequest(
          "Use unique custom field names, avoid built-in names, and keep at most 100 definitions",
        );
      const updatedAt = new Date();
      const update = {
        values,
        version: current.version + 1,
        updatedAt,
        updatedByUserId: ctx.userId,
      };
      await tx
        .insert(businessItemSettings)
        .values({ businessId: ctx.businessId, ...update })
        .onConflictDoUpdate({ target: businessItemSettings.businessId, set: update });
      const itemSettings = {
        ...update,
        businessId: ctx.businessId,
        updatedAt: updatedAt.toISOString(),
      };
      return {
        response: { itemSettings },
        events: [
          {
            entity: "item-settings",
            entityId: ctx.businessId,
            op: current.version === 0 ? "create" : "update",
            version: update.version,
            payload: itemSettings,
          },
        ],
      };
    },
  );
}
