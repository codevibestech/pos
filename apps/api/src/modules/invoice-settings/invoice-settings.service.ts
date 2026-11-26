import {
  defaultInvoiceSettingsValues,
  invoiceSettingsResponseSchema,
  MAX_PROFILE_VERSION,
  mergeInvoiceSettings,
  patchInvoiceSettingsSchema,
  type PatchInvoiceSettingsInput,
  bankAccountSelectionIssue,
} from "@pos/contracts";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { mutationRequestHash } from "../../db/mutations.ts";
import { businesses } from "../../db/schema/businesses.ts";
import { businessInvoiceSettings } from "../../db/schema/invoice-settings.ts";
import { bankAccounts } from "../../db/schema/bank-accounts.ts";
import { appliedMutations } from "../../db/schema/sync.ts";
import { appendSyncLog } from "../../db/sync.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { AppError, conflict, notFound } from "../../http/errors.ts";

const operation = "invoice-settings.patch.v1";
const storedMutationSchema = z
  .object({
    operation: z.literal(operation),
    actorId: z.string().uuid(),
    requestHash: z.string(),
    response: invoiceSettingsResponseSchema,
  })
  .strict();

function responseFor(businessId: string, row?: typeof businessInvoiceSettings.$inferSelect) {
  return invoiceSettingsResponseSchema.parse({
    invoiceSettings: {
      businessId,
      schemaVersion: 1,
      version: row?.version ?? 0,
      updatedAt: row?.updatedAt.toISOString() ?? null,
      updatedByUserId: row?.updatedByUserId ?? null,
      values: row?.values ?? defaultInvoiceSettingsValues(),
      bankAccountId: row?.bankAccountId ?? null,
      paymentQrBankAccountId: row?.paymentQrBankAccountId ?? null,
      signatureAsset: null,
    },
  });
}

export function getInvoiceSettings(ctx: RequestContext) {
  return withTenant(ctx.businessId, async (tx) => {
    const [business] = await tx
      .select({ id: businesses.id })
      .from(businesses)
      .where(and(eq(businesses.id, ctx.businessId), isNull(businesses.deletedAt)));
    if (!business) throw notFound("Business not found");
    const [saved] = await tx
      .select()
      .from(businessInvoiceSettings)
      .where(eq(businessInvoiceSettings.businessId, ctx.businessId));
    // Version zero is a logical default, never a hidden write during GET.
    return responseFor(ctx.businessId, saved);
  });
}

export function patchInvoiceSettings(ctx: RequestContext, input: PatchInvoiceSettingsInput) {
  if (ctx.role !== "owner") throw new AppError(403, "forbidden", "Requires role: owner");
  const parsed = patchInvoiceSettingsSchema.parse(input);
  const requestHash = mutationRequestHash({
    operation,
    baseVersion: parsed.baseVersion,
    changes: parsed.changes,
  });

  return withTenant(ctx.businessId, async (tx) => {
    // The parent always exists, including before a settings row does. Lock it
    // first so concurrent initial writes and retries serialize in one order.
    const [business] = await tx
      .select({ id: businesses.id })
      .from(businesses)
      .where(and(eq(businesses.id, ctx.businessId), isNull(businesses.deletedAt)))
      .for("update");
    if (!business) throw notFound("Business not found");
    const [existing] = await tx
      .select()
      .from(appliedMutations)
      .where(
        and(
          eq(appliedMutations.mutationId, parsed.mutationId),
          eq(appliedMutations.businessId, ctx.businessId),
        ),
      );
    if (existing) {
      const stored = storedMutationSchema.safeParse(existing.result);
      if (
        !stored.success ||
        stored.data.actorId !== ctx.userId ||
        stored.data.requestHash !== requestHash ||
        stored.data.response.invoiceSettings.businessId !== ctx.businessId
      ) {
        throw conflict("Mutation ID already used for another actor or request");
      }
      // Retry returns the original result even if later writes changed settings.
      return stored.data.response;
    }
    const [saved] = await tx
      .select()
      .from(businessInvoiceSettings)
      .where(eq(businessInvoiceSettings.businessId, ctx.businessId));
    const currentVersion = saved?.version ?? 0;
    if (currentVersion !== parsed.baseVersion || currentVersion >= MAX_PROFILE_VERSION) {
      throw conflict(`Invoice settings changed on the server (version ${currentVersion})`);
    }
    const values = mergeInvoiceSettings(
      saved?.values ?? defaultInvoiceSettingsValues(),
      parsed.changes,
    );
    const bankAccountId =
      parsed.changes.bankAccountId === undefined
        ? (saved?.bankAccountId ?? null)
        : parsed.changes.bankAccountId;
    const paymentQrBankAccountId =
      parsed.changes.paymentQrBankAccountId === undefined
        ? (saved?.paymentQrBankAccountId ?? null)
        : parsed.changes.paymentQrBankAccountId;
    // Bank mutations take this same parent lock, so archive/UPI removal cannot
    // race a new selection. Tenant ownership is also enforced by composite FKs.
    for (const [id, selection] of [
      [bankAccountId, "bank"],
      [paymentQrBankAccountId, "qr"],
    ] as const) {
      if (id === null) continue;
      const [account] = await tx
        .select()
        .from(bankAccounts)
        .where(and(eq(bankAccounts.businessId, ctx.businessId), eq(bankAccounts.id, id)));
      if (
        !account ||
        bankAccountSelectionIssue(
          {
            archivedAt: account.archivedAt?.toISOString() ?? null,
            details: account.details,
            upiId: account.upiId,
          },
          selection,
        )
      )
        throw new AppError(
          400,
          "bad_request",
          "Select an eligible bank account from this business",
        );
    }
    const update = {
      values,
      bankAccountId,
      paymentQrBankAccountId,
      version: currentVersion + 1,
      updatedAt: new Date(),
      updatedByUserId: ctx.userId,
    };
    const [updated] = saved
      ? await tx
          .update(businessInvoiceSettings)
          .set(update)
          .where(
            and(
              eq(businessInvoiceSettings.businessId, ctx.businessId),
              eq(businessInvoiceSettings.version, currentVersion),
            ),
          )
          .returning()
      : await tx
          .insert(businessInvoiceSettings)
          .values({ businessId: ctx.businessId, ...update })
          .returning();
    if (!updated) throw conflict("Invoice settings changed while updating");
    const response = responseFor(ctx.businessId, updated);

    // Global UUID collisions may belong to another tenant hidden by RLS. They
    // produce only a generic conflict and roll back the settings change.
    const [recorded] = await tx
      .insert(appliedMutations)
      .values({
        mutationId: parsed.mutationId,
        businessId: ctx.businessId,
        result: { operation, actorId: ctx.userId, requestHash, response },
      })
      .onConflictDoNothing({ target: appliedMutations.mutationId })
      .returning({ id: appliedMutations.mutationId });
    if (!recorded) throw conflict("Mutation ID is unavailable; use a new ID");
    await appendSyncLog(tx, {
      businessId: ctx.businessId,
      entity: "invoice-settings",
      entityId: ctx.businessId,
      op: saved ? "update" : "create",
      version: updated.version,
      payload: response.invoiceSettings,
      deviceId: ctx.deviceId,
    });
    return response;
  });
}
