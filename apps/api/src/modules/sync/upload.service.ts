import { and, eq, inArray } from "drizzle-orm";
import { ZodError } from "zod";
import {
  commandReceiptSchema,
  uploadBatchSchema,
  type LocalCommand,
  type CommandReceipt,
  type UploadBatchResponse,
} from "@pos/contracts";
import { withTenant, withTenantCommand } from "../../db/tenant.ts";
import { mutationRequestHash } from "../../db/mutations.ts";
import { workspaceCommands } from "../../db/schema/workspace-commands.ts";
import { syncCounters } from "../../db/schema/sync.ts";
import { devices } from "../../db/schema/businesses.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import type { RequestContext } from "../../http/context.ts";
import type { Tx } from "../../db/client.ts";
import { AppError, conflict, notFound } from "../../http/errors.ts";
import { dispatchWorkspaceCommand } from "./upload-dispatch.ts";

async function authorize(tx: Tx, ctx: RequestContext) {
  await lockManagedBusiness(tx, ctx.businessId);
  const member = await requireCurrentMember(tx, ctx, true);
  if (member.sessionVersion !== ctx.membershipSessionVersion)
    throw new AppError(403, "membership_revoked", "Business access changed. Sign in again.");
  const [device] = await tx
    .select({ id: devices.id })
    .from(devices)
    .where(
      and(
        eq(devices.businessId, ctx.businessId),
        eq(devices.id, ctx.deviceId ?? "00000000-0000-0000-0000-000000000000"),
      ),
    );
  if (!device)
    throw new AppError(
      403,
      "sync_device_required",
      "Register this business device before uploading commands.",
    );
  return device.id;
}
function ownedReceipt(
  row: typeof workspaceCommands.$inferSelect,
  ctx: RequestContext,
  deviceId: string,
) {
  if (row.userId !== ctx.userId || row.deviceId !== deviceId)
    throw notFound("Command result not found");
  return commandReceiptSchema.parse(row.receipt);
}
export function workspaceCommandResult(ctx: RequestContext, mutationId: string) {
  return withTenant(ctx.businessId, async (tx) => {
    const deviceId = await authorize(tx, ctx);
    const [row] = await tx
      .select()
      .from(workspaceCommands)
      .where(eq(workspaceCommands.mutationId, mutationId));
    return { receipt: row ? ownedReceipt(row, ctx, deviceId) : null };
  });
}
async function uploadOne(
  ctx: RequestContext,
  command: LocalCommand,
): Promise<UploadBatchResponse["results"][number]> {
  return withTenantCommand(ctx.businessId, async (tx) => {
    const deviceId = await authorize(tx, ctx);
    const [prior] = await tx
      .select()
      .from(workspaceCommands)
      .where(eq(workspaceCommands.mutationId, command.mutationId));
    if (prior) {
      const receipt = ownedReceipt(prior, ctx, deviceId);
      if (mutationRequestHash(prior.command) !== mutationRequestHash(command))
        throw conflict("Command identity was reused with a different payload or dependencies");
      return receipt;
    }
    const dependencies = command.dependsOn.length
      ? await tx
          .select()
          .from(workspaceCommands)
          .where(inArray(workspaceCommands.mutationId, command.dependsOn))
      : [];
    if (
      command.dependsOn.some(
        (id) =>
          !dependencies.some(
            (row) =>
              row.mutationId === id &&
              row.userId === ctx.userId &&
              row.deviceId === deviceId &&
              row.receipt.status === "accepted",
          ),
      )
    ) {
      return {
        mutationId: command.mutationId,
        status: "blocked",
        error: {
          code: "dependency_pending",
          message: "Synchronize or resolve this command’s dependencies first.",
        },
      };
    }
    let receipt: CommandReceipt;
    try {
      receipt = await withTenant(ctx.businessId, async (commandTx) => {
        const response = await dispatchWorkspaceCommand(ctx, command);
        const [counter] = await commandTx
          .select()
          .from(syncCounters)
          .where(eq(syncCounters.businessId, ctx.businessId));
        return commandReceiptSchema.parse({
          command,
          userId: ctx.userId,
          businessId: ctx.businessId,
          deviceId,
          status: "accepted",
          completedAt: new Date().toISOString(),
          appliedSeq: counter!.seq,
          response: response ?? null,
          error: null,
        });
      });
    } catch (error) {
      if (
        !(error instanceof AppError && [400, 404, 409, 422].includes(error.status)) &&
        !(error instanceof ZodError)
      )
        throw error;
      receipt = commandReceiptSchema.parse({
        command,
        userId: ctx.userId,
        businessId: ctx.businessId,
        deviceId,
        status: error instanceof AppError && error.status === 409 ? "conflict" : "rejected",
        completedAt: new Date().toISOString(),
        appliedSeq: null,
        response: null,
        error: {
          code: error instanceof AppError ? error.code : "validation_failed",
          message:
            error instanceof AppError
              ? error.message
              : "The command did not match its operation contract.",
        },
      });
    }
    const [stored] = await tx
      .insert(workspaceCommands)
      .values({
        mutationId: command.mutationId,
        businessId: ctx.businessId,
        userId: ctx.userId,
        deviceId,
        command,
        receipt,
        completedAt: new Date(receipt.completedAt),
      })
      .onConflictDoNothing()
      .returning({ id: workspaceCommands.mutationId });
    if (!stored) throw conflict("Command identity is unavailable");
    return receipt;
  });
}
export async function uploadWorkspace(
  ctx: RequestContext,
  input: unknown,
): Promise<UploadBatchResponse> {
  const { commands } = uploadBatchSchema.parse(input);
  const results: UploadBatchResponse["results"] = [];
  // Commands commit independently. Retry the unchanged batch if a later result is lost.
  for (const command of commands) results.push(await uploadOne(ctx, command));
  return { results };
}
