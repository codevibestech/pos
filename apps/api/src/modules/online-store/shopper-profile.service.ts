import {
  onlineShopperProfileResponseSchema,
  saveOnlineShopperProfileSchema,
  type SaveOnlineShopperProfileInput,
} from "@pos/contracts";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { appliedMutations } from "../../db/schema/sync.ts";
import { onlineShoppers } from "../../db/schema/online-orders.ts";
import { mutationRequestHash } from "../../db/mutations.ts";
import { conflict, unauthorized } from "../../http/errors.ts";
import { withPublishedStore } from "./storefront-context.ts";
import { requireShopper, type VerifiedStorefrontSession } from "./shopper-auth.service.ts";

const operation = "shopper-profile.put.v1";
const storedMutationSchema = z
  .object({
    operation: z.literal(operation),
    shopperId: z.string().uuid(),
    requestHash: z.string(),
    response: onlineShopperProfileResponseSchema,
  })
  .strict();

export function getShopperProfile(slug: string, session: VerifiedStorefrontSession) {
  return withPublishedStore(slug, false, async (tx, store) => {
    const shopper = await requireShopper(tx, store.businessId, session);
    const [row] = await tx
      .select({ profile: onlineShoppers.profile })
      .from(onlineShoppers)
      .where(
        and(eq(onlineShoppers.businessId, store.businessId), eq(onlineShoppers.id, shopper.id)),
      );
    return onlineShopperProfileResponseSchema.parse({
      phone: shopper.phone,
      profile: row?.profile ?? null,
    });
  });
}

export function saveShopperProfile(
  slug: string,
  session: VerifiedStorefrontSession,
  input: SaveOnlineShopperProfileInput,
) {
  const request = saveOnlineShopperProfileSchema.parse(input);
  const requestHash = mutationRequestHash({ operation, profile: request.profile });
  return withPublishedStore(slug, true, async (tx, store) => {
    const shopper = await requireShopper(tx, store.businessId, session);
    const [locked] = await tx
      .select({ id: onlineShoppers.id })
      .from(onlineShoppers)
      .where(
        and(eq(onlineShoppers.businessId, store.businessId), eq(onlineShoppers.id, shopper.id)),
      )
      .for("update");
    if (!locked) throw unauthorized("Shopper sign-in expired or invalid");

    const [existing] = await tx
      .select({ result: appliedMutations.result })
      .from(appliedMutations)
      .where(
        and(
          eq(appliedMutations.mutationId, request.mutationId),
          eq(appliedMutations.businessId, store.businessId),
        ),
      );
    if (existing) {
      const stored = storedMutationSchema.safeParse(existing.result);
      if (
        !stored.success ||
        stored.data.shopperId !== shopper.id ||
        stored.data.requestHash !== requestHash ||
        stored.data.response.phone !== shopper.phone
      ) {
        throw conflict("Mutation ID already used for another shopper profile request");
      }
      return stored.data.response;
    }

    const [updated] = await tx
      .update(onlineShoppers)
      .set({ profile: request.profile })
      .where(
        and(eq(onlineShoppers.businessId, store.businessId), eq(onlineShoppers.id, shopper.id)),
      )
      .returning({ phone: onlineShoppers.phone, profile: onlineShoppers.profile });
    if (!updated) throw unauthorized("Shopper sign-in expired or invalid");
    const response = onlineShopperProfileResponseSchema.parse(updated);
    const [recorded] = await tx
      .insert(appliedMutations)
      .values({
        mutationId: request.mutationId,
        businessId: store.businessId,
        result: { operation, shopperId: shopper.id, requestHash, response },
      })
      .onConflictDoNothing({ target: appliedMutations.mutationId })
      .returning({ mutationId: appliedMutations.mutationId });
    if (!recorded) throw conflict("Mutation ID is unavailable; use a new ID");
    return response;
  });
}
