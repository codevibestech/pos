import * as C from "@pos/contracts";
import { and, eq, sql } from "drizzle-orm";
import { financialYearTag, formatInvoiceNumber } from "@pos/domain";
import { postedTransactions } from "../../db/schema/transactions.ts";
import { withTenant } from "../../db/tenant.ts";
import { devices } from "../../db/schema/businesses.ts";
import { workspaceCommands } from "../../db/schema/workspace-commands.ts";
import { appendSyncLog } from "../../db/sync.ts";
import { AppError, badRequest } from "../../http/errors.ts";
import type { RequestContext } from "../../http/context.ts";
import { getBusinessProfile } from "../businesses/businesses.service.ts";
import { getInvoiceSettings } from "../invoice-settings/invoice-settings.service.ts";
import { listBankAccounts } from "../bank-accounts/bank-accounts.service.ts";
import {
  createTransaction,
  createPayment,
  createReturn,
  allocatePayment,
  cancelTransaction,
  reviseInvoice,
  getTransaction,
} from "../transactions/transactions.service.ts";

const changed = (message: string): never => {
  throw new AppError(
    409,
    "issued_snapshot_conflict",
    message + " The issued document and number were retained for owner review.",
  );
};
/** Called inside uploadOne's savepoint: any mismatch rolls back posting, replay and sync together. */
export async function dispatchFinancialCommand(
  ctx: RequestContext,
  command: C.LocalCommand,
): Promise<unknown> {
  const op = command.operation;
  if (!C.isFinancialCommand(op)) throw badRequest("Choose a financial operation");
  const payload = C.financialCommandValidators[op].parse(command.payload),
    issued = payload.issued;
  const value = issued.transaction;
  if (
    issued.deviceId !== ctx.deviceId ||
    issued.business.id !== ctx.businessId ||
    issued.invoiceSettings.businessId !== ctx.businessId ||
    value.businessId !== ctx.businessId
  )
    throw badRequest("Issued document belongs to another workspace or device");
  if (
    ["transaction.create", "transaction.payment", "transaction.return"].includes(op) &&
    (value.id !== command.resourceId ||
      value.deviceId !== ctx.deviceId ||
      value.createdByUserId !== ctx.userId ||
      issued.id !== value.id)
  )
    throw badRequest("Issued transaction identity does not match the command");
  if (
    (op === "invoice.revise" || op === "transaction.cancel") &&
    issued.id !== (payload as { id: string }).id
  )
    throw badRequest("Issued correction identity does not match the command");
  return withTenant(ctx.businessId, async (tx) => {
    const [device] = await tx
      .select()
      .from(devices)
      .where(and(eq(devices.id, ctx.deviceId!), eq(devices.businessId, ctx.businessId)));
    if (!device || device.counterCode !== issued.counterCode)
      changed("Registered device series changed.");
    if (["transaction.create", "transaction.payment", "transaction.return"].includes(op)) {
      const [y, m] = value.date.split("-").map(Number),
        prefix = formatInvoiceNumber(issued.counterCode, financialYearTag(y!, m!), 1).slice(0, -4),
        serial = value.number.slice(prefix.length);
      if (
        !value.number.startsWith(prefix) ||
        !/^\d{4,}$/.test(serial) ||
        BigInt(serial) < 1n ||
        BigInt(serial) > BigInt(Number.MAX_SAFE_INTEGER)
      )
        throw badRequest(
          "Use the registered financial-year series for every offline numbered document",
        );
      const [collision] = await tx
        .select({ id: postedTransactions.id })
        .from(postedTransactions)
        .where(eq(postedTransactions.number, value.number))
        .limit(1);
      if (collision) changed("The issued number is already in use.");
    }
    const [prior] = await tx
      .select()
      .from(workspaceCommands)
      .where(
        and(
          sql`${workspaceCommands.command}->'payload'->'issued'->>'id' = ${issued.id}`,
          sql`${workspaceCommands.receipt}->>'status' = 'accepted'`,
        ),
      )
      .limit(1);
    if (prior) changed("This issued event already has an accepted command.");
    const business = (await getBusinessProfile(ctx)).business,
      settings = (await getInvoiceSettings(ctx)).invoiceSettings;
    if (
      C.financialMetadataIdentity(business) !== C.financialMetadataIdentity(issued.business) ||
      C.financialMetadataIdentity(settings) !== C.financialMetadataIdentity(issued.invoiceSettings)
    )
      changed("Business or invoice settings changed.");
    const banks = (await listBankAccounts(ctx, true)).bankAccounts;
    const required = new Set([
      ...value.payments.flatMap((row) => (row.bankAccountId ? [row.bankAccountId] : [])),
      ...[settings.bankAccountId, settings.paymentQrBankAccountId].filter((id): id is string =>
        Boolean(id),
      ),
    ]);
    if (
      required.size !== issued.bankAccounts.length ||
      new Set(issued.bankAccounts.map((row) => row.id)).size !== issued.bankAccounts.length
    )
      throw badRequest("Include exactly the referenced bank account snapshots");
    for (const id of required) {
      const bank = banks.find((row) => row.id === id),
        snapshot = issued.bankAccounts.find((row) => row.id === id);
      if (
        !bank ||
        !snapshot ||
        C.financialMetadataIdentity(bank) !== C.financialMetadataIdentity(snapshot)
      )
        changed("Referenced bank metadata changed.");
    }
    let result: unknown;
    switch (op) {
      case "transaction.create": {
        const { issued: _, ...request } = C.financialCommandValidators[op].parse(payload);
        result = await createTransaction(ctx, request);
        break;
      }
      case "transaction.payment": {
        const {
          issued: _,
          allocationIds,
          ...request
        } = C.financialCommandValidators[op].parse(payload);
        result = await createPayment(ctx, request, allocationIds);
        break;
      }
      case "transaction.return": {
        const { issued: _, ...request } = C.financialCommandValidators[op].parse(payload);
        result = await createReturn(ctx, request);
        break;
      }
      case "transaction.allocate": {
        const {
          issued: _,
          allocationIds,
          ...request
        } = C.financialCommandValidators[op].parse(payload);
        result = await allocatePayment(ctx, command.resourceId, request, allocationIds);
        break;
      }
      case "transaction.cancel": {
        const { issued: _, ...request } = C.financialCommandValidators[op].parse(payload);
        result = await cancelTransaction(ctx, command.resourceId, request);
        break;
      }
      case "invoice.revise": {
        const { issued: _, ...request } = C.financialCommandValidators[op].parse(payload);
        result = await reviseInvoice(ctx, command.resourceId, request);
        break;
      }
    }
    const actual =
      op === "transaction.allocate"
        ? (await getTransaction(ctx, command.resourceId)).transaction
        : C.transactionResponseSchema.parse(result).transaction;
    if (C.financialTransactionIdentity(actual) !== C.financialTransactionIdentity(value))
      changed("Live stock, credit or document data differs from the issued snapshot.");
    await appendSyncLog(tx, {
      businessId: ctx.businessId,
      deviceId: ctx.deviceId,
      entity: "financial-issue",
      entityId: issued.id,
      op: "create",
      payload: issued,
    });
    return result;
  });
}
