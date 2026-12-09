import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";
import {
  createApiClient,
  LocalWorkspaceModel,
  buildFinancialCommand,
  planLocalFinancialCommand,
  previewLocalResolution,
} from "@pos/api-client";
import * as C from "@pos/contracts";
import { createLegacyTestAccount } from "../auth/test-accounts.ts";
const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
test(
  "financial-v1 downloads and offline posting round trip, replay, stock conflicts and exact recovery",
  { skip: !databaseUrl },
  async (t) => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.NODE_ENV = "test";
    process.env.AUTH_METHOD = "password";
    process.env.JWT_SECRET ??= "financial-tests-at-least-32-characters";
    const { createApp } = await import("../../app.ts");
    const { closeDb } = await import("../../db/client.ts");
    const { withTenant } = await import("../../db/tenant.ts");
    const { devices } = await import("../../db/schema/businesses.ts");
    const { signAccessToken } = await import("../auth/tokens.ts");
    const server = createApp().listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
      await closeDb();
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const client = (token: string) =>
      createApiClient({
        baseUrl,
        tokens: {
          getAccessToken: async () => token,
          getRefreshToken: async () => null,
          saveTokens: async () => {},
          clearTokens: async () => {},
        },
      });
    const account = await createLegacyTestAccount(
      baseUrl,
      `+91${randomInt(6_000_000_000, 9_999_999_999)}`,
      "synthetic financial password",
    );
    const businessId = uuidv7(),
      deviceId = uuidv7();
    await client(account.accessToken).account.createBusiness({
      id: businessId,
      name: "Synthetic financial business",
      stateCode: 29,
    });
    await withTenant(businessId, (tx) =>
      tx
        .insert(devices)
        .values({ id: deviceId, businessId, counterCode: "F1", platform: "windows" })
        .then(() => {}),
    );
    const api = client(
      await signAccessToken({ sub: account.userId, biz: businessId, did: deviceId, role: "owner" }),
    );
    const partyId = uuidv7(),
      itemId = uuidv7();
    await api.parties.create({
      id: partyId,
      mutationId: uuidv7(),
      name: "Synthetic buyer",
      stateCode: 29,
    });
    await api.items.create({ id: itemId, name: "Synthetic stock", salePricePaise: 10001 });
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()),
      now = new Date().toISOString(),
      scope = { userId: account.userId, businessId };
    await api.inventory.openingStock({
      mutationId: uuidv7(),
      itemId,
      godownId: "main",
      date,
      qtyMilli: 10000,
    });
    async function capture(includeFinancials = true, cursor: string | null = null) {
      const manifest = await api.sync.startDownload({
        requestId: uuidv7(),
        cursor,
        formatVersion: 1,
        ...(includeFinancials ? { includeFinancials: true as const } : {}),
      });
      const entries: C.DownloadEntry[] = [];
      let offset: number | null = 0;
      do {
        const page = await api.sync.downloadPage(manifest.id, offset);
        entries.push(...page.entries);
        offset = page.nextOffset;
      } while (offset !== null);
      return {
        manifest,
        data: C.localWorkspaceDataSchema.parse({
          records: entries.flatMap((row) => (row.kind === "record" ? [row.record] : [])),
          stock: entries.flatMap((row) => (row.kind === "stock" ? [row.value] : [])),
          ledger: entries.flatMap((row) => (row.kind === "ledger" ? [row.value] : [])),
          commands: [],
        }),
      };
    }
    const legacy = await capture(false);
    assert.equal(legacy.manifest.includeFinancials, undefined);
    assert.ok(!legacy.data.records.some((row) => row.entity === "invoice-settings"));
    await assert.rejects(capture(true, legacy.manifest.id));
    const state = await capture();
    assert.equal(state.manifest.includeFinancials, true);
    assert.ok(state.data.records.some((row) => row.entity === "device-series"));
    let serial = 1;
    function save(intent: unknown) {
      const model = new LocalWorkspaceModel(state.data, scope, now, uuidv7),
        [y, m] = date.split("-").map(Number);
      const fy = String(m! >= 4 ? y! : y! - 1).slice(-2) + String(m! >= 4 ? y! + 1 : y!).slice(-2);
      const command = buildFinancialCommand(
        model,
        C.financialIntentSchema.parse(intent),
        { deviceId, counterCode: "F1" },
        `INV/F1/${fy}/${String(serial++).padStart(4, "0")}`,
      );
      const save = planLocalFinancialCommand(model, command);
      state.data.commands.push({ save, status: "pending", reconciled: false });
      return save;
    }
    async function push(save: C.LocalSave) {
      const result = (await api.sync.push({ commands: [save.command] })).results[0]!;
      assert.notEqual(result.status, "blocked");
      return C.commandReceiptSchema.parse(result);
    }
    const invoice = save({
      operation: "invoice.issue",
      input: {
        id: uuidv7(),
        mutationId: uuidv7(),
        kind: "sale",
        partyId,
        date,
        lines: [{ id: uuidv7(), itemId, qtyMilli: 2000 }],
      },
    });
    const receipt = await push(invoice);
    assert.equal(receipt.status, "accepted", receipt.error?.message);
    assert.deepEqual(await push(invoice), receipt);
    const document = C.transactionResponseSchema.parse(receipt.response).transaction;
    assert.equal(
      C.financialTransactionIdentity(document),
      C.financialTransactionIdentity(C.transactionResponseSchema.parse(invoice.result).transaction),
    );
    const returned = save({
      operation: "return.issue",
      input: {
        id: uuidv7(),
        mutationId: uuidv7(),
        sourceId: document.id,
        date,
        lines: [{ id: uuidv7(), sourceLineId: document.lines[0]!.id, qtyMilli: 1000 }],
      },
    });
    assert.equal((await push(returned)).status, "accepted");
    const payment = save({
      operation: "payment.issue",
      input: {
        id: uuidv7(),
        mutationId: uuidv7(),
        partyId,
        kind: "payment-in",
        date,
        payments: [{ mode: "cash", amountPaise: 5000 }],
        allocations: [],
      },
    });
    assert.equal((await push(payment)).status, "accepted");
    const paymentId = C.transactionResponseSchema.parse(payment.result).transaction.id;
    const allocation = save({
      operation: "payment.allocate",
      transactionId: paymentId,
      input: {
        mutationId: uuidv7(),
        date,
        allocations: [{ transactionId: document.id, amountPaise: 5000 }],
      },
    });
    assert.equal((await push(allocation)).status, "accepted");
    const refreshed = await capture();
    assert.equal(
      refreshed.data.records.filter((row) => row.entity === "financial-issue").length,
      4,
    );
    const localAllocation = allocation.records.find((row) => row.entity === "payment-allocation")!;
    assert.ok(
      refreshed.data.records.some(
        (row) => row.entity === "payment-allocation" && row.recordId === localAllocation.recordId,
      ),
    );
    const blockedCancel = save({
      operation: "transaction.cancel",
      transactionId: paymentId,
      input: { id: uuidv7(), mutationId: uuidv7(), date, reason: "synthetic reversal" },
    });
    assert.equal((await push(blockedCancel)).status, "accepted");
    const cancelReturn = save({
      operation: "transaction.cancel",
      transactionId: C.transactionResponseSchema.parse(returned.result).transaction.id,
      input: { id: uuidv7(), mutationId: uuidv7(), date, reason: "synthetic reversal" },
    });
    assert.equal((await push(cancelReturn)).status, "accepted");
    // Revisions with return history are deliberately not allowed; test an independent unpaid invoice.
    const revised = save({
      operation: "invoice.issue",
      input: {
        id: uuidv7(),
        mutationId: uuidv7(),
        kind: "sale",
        partyId,
        date,
        lines: [{ id: uuidv7(), itemId, qtyMilli: 1000 }],
      },
    });
    assert.equal((await push(revised)).status, "accepted");
    const original = C.transactionResponseSchema.parse(revised.result).transaction;
    const edit = save({
      operation: "invoice.revise",
      transactionId: original.id,
      input: {
        id: uuidv7(),
        mutationId: uuidv7(),
        baseVersion: 1,
        effectiveDate: date,
        reason: "synthetic correction",
        invoice: {
          supplyType: "intra",
          lines: original.lines.map((line) => ({
            id: line.id,
            itemId,
            qtyMilli: 1000,
            ratePaise: 20002,
            gstRateBp: 0,
            stockAllocations: line.stockAllocations,
          })),
        },
      },
    });
    const edited = await push(edit);
    assert.equal(edited.status, "accepted", edited.error?.message);
    const metadataSave = save({
      operation: "invoice.issue",
      input: {
        id: uuidv7(),
        mutationId: uuidv7(),
        kind: "sale",
        partyId,
        date,
        lines: [{ id: uuidv7(), itemId, qtyMilli: 1000 }],
      },
    });
    const oldBusiness = (await api.businesses.current()).business;
    const changedBusiness = (
      await api.businesses.patch({
        mutationId: uuidv7(),
        baseVersion: oldBusiness.version,
        changes: { name: "Changed after offline issuance" },
      })
    ).business;
    const metadataReceipt = await push(metadataSave);
    assert.equal(metadataReceipt.status, "conflict");
    assert.equal(metadataReceipt.error?.code, "issued_snapshot_conflict");
    await api.businesses.patch({
      mutationId: uuidv7(),
      baseVersion: changedBusiness.version,
      changes: { name: oldBusiness.name },
    });
    const failedRow = state.data.commands.find((row) => row.save === metadataSave)!;
    failedRow.status = "conflict";
    failedRow.receipt = metadataReceipt;
    const reviewed = previewLocalResolution({
      data: state.data,
      scope,
      rootId: metadataSave.command.mutationId,
      action: "replace",
      newRecords: false,
      now,
      newId: uuidv7,
    });
    const retry = reviewed.replacements[0]!;
    assert.deepEqual(
      (retry.command.payload as { issued: unknown }).issued,
      (metadataSave.command.payload as { issued: unknown }).issued,
    );
    const recovered = await push(retry);
    assert.equal(recovered.status, "accepted", recovered.error?.message);
    failedRow.resolutionId = reviewed.id;
    state.data.commands.push({ save: retry, status: "pending", reconciled: false });
    // Live party snapshots can differ only after posting preparation. The savepoint must undo all effects.
    const staleParty = save({
      operation: "invoice.issue",
      input: {
        id: uuidv7(),
        mutationId: uuidv7(),
        kind: "sale",
        partyId,
        date,
        lines: [{ id: uuidv7(), itemId, qtyMilli: 1000 }],
      },
    });
    const beforeParty = (await api.parties.get(partyId)).party;
    const changedParty = (
      await api.parties.patch(partyId, {
        mutationId: uuidv7(),
        baseVersion: beforeParty.version,
        changes: { name: "Renamed after issuing" },
      })
    ).party;
    const snapshotFailure = await push(staleParty);
    assert.equal(snapshotFailure.status, "conflict");
    assert.equal(snapshotFailure.error?.code, "issued_snapshot_conflict");
    const afterMismatch = await capture();
    assert.ok(
      !afterMismatch.data.records.some(
        (row) => row.entity === "transaction" && row.recordId === staleParty.command.resourceId,
      ),
    );
    assert.ok(
      !afterMismatch.data.ledger.some((row) => row.referenceId === staleParty.command.resourceId),
    );
    assert.ok(!afterMismatch.data.stock.some((row) => row.refId === staleParty.command.resourceId));
    await api.parties.patch(partyId, {
      mutationId: uuidv7(),
      baseVersion: changedParty.version,
      changes: { name: beforeParty.name },
    });
    const staleRow = state.data.commands.find((row) => row.save === staleParty)!;
    staleRow.status = "conflict";
    staleRow.receipt = snapshotFailure;
    const voidParty = previewLocalResolution({
      data: state.data,
      scope,
      rootId: staleParty.command.mutationId,
      action: "discard",
      newRecords: false,
      now,
      newId: uuidv7,
    });
    staleRow.resolutionId = voidParty.id;
    // A different online write consumes stock after offline issuance. Original local snapshot must survive.
    const stale = save({
      operation: "invoice.issue",
      input: {
        id: uuidv7(),
        mutationId: uuidv7(),
        kind: "sale",
        partyId,
        date,
        lines: [{ id: uuidv7(), itemId, qtyMilli: 1000 }],
      },
    });
    await api.inventory.adjustStock({
      mutationId: uuidv7(),
      itemId,
      godownId: "main",
      date,
      qtyMilli: -8000,
    });
    const failed = await push(stale);
    assert.equal(failed.status, "conflict");
    assert.deepEqual(await push(stale), failed);
    assert.equal((await api.sync.command(stale.command.mutationId)).receipt?.status, "conflict");
    const fresh = await capture();
    state.data.records = fresh.data.records;
    state.data.stock = fresh.data.stock;
    state.data.ledger = fresh.data.ledger;
    for (const row of state.data.commands) {
      row.reconciled = row.save.command.mutationId !== stale.command.mutationId;
      row.status = row.reconciled ? "accepted" : "conflict";
    }
    assert.throws(
      () =>
        previewLocalResolution({
          data: state.data,
          scope,
          rootId: stale.command.mutationId,
          action: "replace",
          newRecords: true,
          now,
          newId: uuidv7,
        }),
      /original resource IDs/,
    );
    const voided = previewLocalResolution({
      data: state.data,
      scope,
      rootId: stale.command.mutationId,
      action: "discard",
      newRecords: false,
      now,
      newId: uuidv7,
    });
    assert.equal(voided.replacements.length, 0);
    assert.ok(
      !fresh.data.records.some(
        (row) => row.entity === "transaction" && row.recordId === stale.command.resourceId,
      ),
    );
  },
);
