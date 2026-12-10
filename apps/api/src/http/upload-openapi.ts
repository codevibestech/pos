import { z } from "zod";
import type { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import {
  apiRoutes,
  openApiPath,
  uploadBatchSchema,
  uploadBatchResponseSchema,
  commandLookupSchema,
  commandReceiptSchema,
  commandResponseValidators,
  localCommandSchema,
  localCommandValidators,
  uuidSchema,
  errorResponseSchema,
  financialIssueSchema,
  postedTransactionSchema,
  invoiceSettingsSchema,
  defaultInvoiceSettingsValues,
} from "@pos/contracts";
import { quotationExample, quotationExampleRequests } from "./quotations-openapi.ts";

const exampleCommand = localCommandSchema.parse({
  mutationId: "01900000-0000-7000-8000-000000000010",
  operation: "godown.create",
  resourceId: "01900000-0000-7000-8000-000000000011",
  payload: { mutationId: "01900000-0000-7000-8000-000000000010", name: "Back room", address: null },
});
const exampleReceipt = commandReceiptSchema.parse({
  command: exampleCommand,
  userId: "01900000-0000-7000-8000-000000000001",
  businessId: "01900000-0000-7000-8000-000000000002",
  deviceId: "01900000-0000-7000-8000-000000000003",
  status: "accepted",
  completedAt: "2026-12-08T00:00:00.000Z",
  appliedSeq: 12,
  error: null,
  response: {
    godown: {
      id: exampleCommand.resourceId,
      name: "Back room",
      address: null,
      version: 1,
      archived: false,
    },
  },
});

// Synthetic staff-v1 examples: an offline Add Staff and a day marked before upload.
const staffId = "01900000-0000-7000-8000-000000000031";
export const staffExampleCommands = [
  localCommandSchema.parse({
    mutationId: "01900000-0000-7000-8000-000000000030",
    operation: "staff.create",
    resourceId: staffId,
    payload: {
      id: staffId,
      mutationId: "01900000-0000-7000-8000-000000000030",
      name: "Ravi Kumar",
      staffType: "Salesman",
      phone: "+919000000001",
      pay: { payout: "Monthly", salaryPaise: 1500000, cycleDay: 1, openingBalancePaise: 0 },
      enrolledOn: "2026-12-06",
    },
  }),
  localCommandSchema.parse({
    mutationId: "01900000-0000-7000-8000-000000000032",
    operation: "staff.attendance",
    resourceId: staffId,
    payload: {
      mutationId: "01900000-0000-7000-8000-000000000032",
      date: "2026-12-06",
      baseVersion: 0,
      code: "P",
      checkIn: "09:30",
      checkOut: "18:30",
      overtimeMinutes: 0,
    },
    dependsOn: ["01900000-0000-7000-8000-000000000030"],
  }),
];
export const staffExampleReceipt = commandReceiptSchema.parse({
  command: staffExampleCommands[1],
  userId: "01900000-0000-7000-8000-000000000001",
  businessId: "01900000-0000-7000-8000-000000000002",
  deviceId: "01900000-0000-7000-8000-000000000003",
  status: "accepted",
  completedAt: "2026-12-08T00:00:00.000Z",
  appliedSeq: 14,
  error: null,
  response: {
    date: "2026-12-06",
    code: "P",
    checkIn: "09:30",
    checkOut: "18:30",
    overtimeMinutes: 0,
    overtime: null,
    version: 1,
  },
});
// Synthetic quotation-v1 examples: a quotation issued offline, then linked to the invoice issued from it.
export const quotationExampleCommands = [
  localCommandSchema.parse({
    mutationId: quotationExampleRequests.create.mutationId, operation: "quotation.create", resourceId: quotationExampleRequests.create.id,
    payload: { ...quotationExampleRequests.create, number: "QTN/C1/2627/0001" },
  }),
  localCommandSchema.parse({
    mutationId: quotationExampleRequests.convert.mutationId, operation: "quotation.convert", resourceId: quotationExampleRequests.create.id,
    payload: quotationExampleRequests.convert,
    dependsOn: [quotationExampleRequests.create.mutationId],
  }),
];
export const quotationExampleReceipt = commandReceiptSchema.parse({
  command: quotationExampleCommands[0], userId: "01900000-0000-7000-8000-000000000001", businessId: "01900000-0000-7000-8000-000000000002",
  deviceId: "01900000-0000-7000-8000-000000000003", status: "accepted", completedAt: "2026-12-10T00:00:00.000Z", appliedSeq: 21, error: null,
  response: quotationExample,
});
const quotationDescription =
  " Quotation-v1 (grants requested with quotationVersion:1, owners only) adds quotation.create, quotation.update, quotation.cancel and quotation.convert, using the /quotations request bodies with resourceId = quotation ID. quotation.create must carry the number the device issued from its own QTN/<counterCode>/<financial year>/<serial> series; the server never renumbers it. quotation.convert carries the invoice ID in its payload and depends on that invoice's transaction.create upload. A stale baseVersion, an already converted or cancelled quotation, an archived party, a deleted item or an invoice that is cancelled or linked elsewhere returns a retained conflict for owner review.";
const staffDescription =
  " Staff-v1 (grants requested with staffVersion:1, owners only) adds staff.create, staff.update, staff.attendance and staff.settings. They use the Staff API request bodies: staff.create adds enrolledOn, the India date the owner added the staff member offline, accepted from today back 7 days and never in the future (the Staff REST endpoint keeps the server date and rejects enrolledOn); staff.attendance adds the India date and targets resourceId = staff ID; staff.settings targets the selected business UUID; staff.update targets the staff ID. The server rechecks owner membership, versions, enrollment/inactive dates, linked Manage Users rules and overtime pricing. A stale baseVersion returns a retained conflict for owner review (Discard or Replace on the latest version); nothing is overwritten automatically.";

// Complete synthetic financial-v1 wire example. Values are examples, never runtime defaults.
export const financialExampleCommand = localCommandSchema.parse({
  operation: "transaction.payment",
  resourceId: "01900000-0000-7000-8000-000000000031",
  mutationId: "01900000-0000-7000-8000-000000000030",
  payload: {
    id: "01900000-0000-7000-8000-000000000031",
    mutationId: "01900000-0000-7000-8000-000000000030",
    partyId: "01900000-0000-7000-8000-000000000032",
    kind: "payment-in",
    number: "INV/F1/2627/0001",
    date: "2026-12-08",
    note: "Received advance",
    payments: [{ mode: "cash", bankAccountId: null, amountPaise: 50000 }],
    allocations: [],
    allocationIds: [],
    issued: financialIssueSchema.parse({
      id: "01900000-0000-7000-8000-000000000031",
      operation: "transaction.payment",
      issuedAt: "2026-12-08T10:00:00.000Z",
      deviceId: exampleReceipt.deviceId,
      counterCode: "F1",
      bankAccounts: [],
      business: {
        id: exampleReceipt.businessId,
        name: "Example business",
        phone: null,
        email: null,
        billingAddress: null,
        stateCode: 29,
        pincode: null,
        city: null,
        gstRegistered: false,
        gstin: null,
        panNumber: null,
        businessTypes: [],
        industryType: null,
        registrationType: null,
        customFields: [],
        version: 1,
        updatedAt: "2026-12-08T00:00:00.000Z",
        updatedByUserId: null,
      },
      invoiceSettings: invoiceSettingsSchema.parse({
        businessId: exampleReceipt.businessId,
        schemaVersion: 1,
        version: 0,
        updatedAt: null,
        updatedByUserId: null,
        values: defaultInvoiceSettingsValues(),
        bankAccountId: null,
        paymentQrBankAccountId: null,
        signatureAsset: null,
      }),
      transaction: postedTransactionSchema.parse({
        id: "01900000-0000-7000-8000-000000000031",
        businessId: exampleReceipt.businessId,
        createdByUserId: exampleReceipt.userId,
        deviceId: exampleReceipt.deviceId,
        kind: "payment-in",
        number: "INV/F1/2627/0001",
        date: "2026-12-08",
        partyId: "01900000-0000-7000-8000-000000000032",
        partyNameSnapshot: "Example buyer",
        partyGstinSnapshot: null,
        partyAddressSnapshot: null,
        dueDate: null,
        supplyType: null,
        sourceId: null,
        note: "Received advance",
        lines: [],
        payments: [{ mode: "cash", bankAccountId: null, amountPaise: 50000 }],
        totals: {
          taxablePaise: 0,
          cgstPaise: 0,
          sgstPaise: 0,
          igstPaise: 0,
          cessPaise: 0,
          subTotalPaise: 50000,
          roundOffPaise: 0,
          totalPaise: 50000,
        },
        balanceEffectPaise: -50000,
        createdAt: "2026-12-08T10:00:00.000Z",
      }),
    }),
  },
});
export const financialExampleReceipt = commandReceiptSchema.parse({
  ...exampleReceipt,
  command: financialExampleCommand,
  response: {
    transaction: (
      financialExampleCommand.payload as { issued: ReturnType<typeof financialIssueSchema.parse> }
    ).issued.transaction,
    cancellation: null,
    remainingPaise: 0,
    settledPaise: 0,
    unallocatedPaise: 50000,
    isOverdue: false,
    status: "posted",
  },
});

export function registerUploadPaths(registry: OpenAPIRegistry) {
  const commands = Object.entries(localCommandValidators).map(([operation, payload]) =>
    localCommandSchema.innerType().extend({ operation: z.literal(operation), payload }),
  );
  const command = z.discriminatedUnion("operation", [commands[0]!, ...commands.slice(1)]);
  const receipt = commandReceiptSchema.innerType().extend({
    command,
    response: z.union([
      z.null(),
      commandResponseValidators["party.create"],
      ...Object.values(commandResponseValidators),
    ]),
  });
  const failures = {
    400: {
      description:
        "validation_failed: malformed command, unsupported operation/version, identity mismatch, duplicate mutation IDs or more than 25 commands. Correct the draft before creating a new command.",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    401: {
      description:
        "unauthorized: refresh the online session before retrying the unchanged command.",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    403: {
      description:
        "forbidden, membership_revoked or sync_device_required: current owner and registered session device are required, including result reads and retries. Retain pending work for authorized recovery.",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    404: {
      description:
        "not_found: another actor/device owns this command identity. No result data is exposed.",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    409: {
      description:
        "conflict: mutation ID reused with different command content/dependencies or unavailable globally. Earlier commands in a batch may already be committed; preserve the original batch for recovery.",
      content: { "application/json": { schema: errorResponseSchema } },
    },
    503: {
      description:
        "database_unavailable: the result may be unconfirmed. Look up the original mutation ID or retry exactly the same commands. Each command and its replay/receipt/events commit atomically.",
      content: { "application/json": { schema: errorResponseSchema } },
    },
  };
  registry.registerPath({
    method: "post",
    path: openApiPath(apiRoutes.sync, "push"),
    tags: ["sync"],
    security: [{ bearerAuth: [] }],
    summary: "Upload up to 25 offline workspace commands with durable per-command results",
    description:
      "Current selected-business owner and registered device required. No tenant/actor overrides are accepted. Commands commit individually in input order. Persist the normalized formatVersion, mutationId, operation, resourceId, optional relatedId, payload and dependsOn before sending. The operation discriminator documents each existing module payload. resourceId identifies the target or client-generated create ID; business.patch, item-settings.patch and stock.transfer target the selected business UUID. relatedId is required only for item-pricing.put-party/delete-party and identifies the Party. dependsOn contains up to 512 earlier command UUIDs from this actor/device; unresolved dependencies return blocked and do not persist a terminal result. Accepted receipts contain the original operation response and appliedSeq watermark. Conflict/rejected receipts contain a code/message and no response/watermark. Retry with the same identity and exact normalized command to recover its original receipt. Local seven-day grant expiry does not delete existing commands; uploads require fresh online authorization. Receipts have no automatic expiry. Financial-v1 adds transaction.create, transaction.payment, transaction.return, transaction.allocate, transaction.cancel and invoice.revise, using their ordinary posting payloads plus an issued snapshot. Payment/allocate also carry allocationIds in allocation array order; these client IDs are retained exactly. Issued contains immutable event ID, operation, issuance time, registered device/counter code, exact transaction, business, invoice settings and exactly referenced bank snapshots. See docs/sync.md for the complete workflow and examples. Numbers are allocated atomically in local SQLite, never assigned or replaced by upload. Numbered financial commands use INV/counterCode/financialYear/serial for payments as well as invoices/returns. resourceId is the transaction ID, including for allocate/cancel/revise; correction payload.id is its separate immutable event ID. Live permissions, stock, credit, allocations, returns, base versions and metadata are rechecked. A mismatch rolls back posting/replay/effects/events and returns a retained conflict or rejected receipt. issued_snapshot_conflict preserves the original document for owner review; unchanged original commands may be explicitly retried with fresh mutation IDs, or an entirely unaccepted local branch may be explicitly voided while retaining its history. Accepted documents require normal append-only reversal. No automatic rebase, renumber or payload edit is supported." +
      staffDescription + quotationDescription,
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: uploadBatchSchema
              .innerType()
              .extend({ commands: z.array(command).min(1).max(25) }),
            examples: {
              masterData: {
                value: {
                  commands: [
                    {
                      formatVersion: 1,
                      mutationId: "01900000-0000-7000-8000-000000000010",
                      operation: "godown.create",
                      resourceId: "01900000-0000-7000-8000-000000000011",
                      payload: {
                        id: "01900000-0000-7000-8000-000000000011",
                        mutationId: "01900000-0000-7000-8000-000000000010",
                        name: "Back room",
                        address: null,
                      },
                      dependsOn: [],
                    },
                  ],
                },
              },
              financial: {
                summary: "Offline-issued cash advance, exact issued metadata and no allocations",
                value: { commands: [financialExampleCommand] },
              },
              staff: {
                summary: "Staff added offline two days ago and marked present that day",
                value: { commands: staffExampleCommands },
              },
              quotation: {
                summary: "Quotation issued offline, then linked to its invoice",
                value: { commands: quotationExampleCommands },
              },
            },
          },
        },
      },
    },
    responses: {
      200: {
        description:
          "results preserve input order. Each result is an accepted/conflict/rejected receipt or a nonterminal blocked dependency result. A 200 batch can contain failed commands.",
        content: {
          "application/json": {
            examples: {
              accepted: { value: { results: [exampleReceipt] } },
              financial: { value: { results: [financialExampleReceipt] } },
              staff: { value: { results: [staffExampleReceipt] } },
              quotation: { value: { results: [quotationExampleReceipt] } },
              staffConflict: {
                summary: "The same day was saved on another device first",
                value: {
                  results: [
                    {
                      ...staffExampleReceipt,
                      status: "conflict",
                      response: null,
                      appliedSeq: null,
                      error: {
                        code: "conflict",
                        message: "Reload the record before editing. Current version is 1.",
                      },
                    },
                  ],
                },
              },
              financialConflict: {
                value: {
                  results: [
                    {
                      ...financialExampleReceipt,
                      status: "conflict",
                      response: null,
                      appliedSeq: null,
                      error: {
                        code: "issued_snapshot_conflict",
                        message:
                          "Business or invoice settings changed. The issued document and number were retained for owner review.",
                      },
                    },
                  ],
                },
              },
              conflict: {
                value: {
                  results: [
                    {
                      ...exampleReceipt,
                      status: "conflict",
                      appliedSeq: null,
                      response: null,
                      error: {
                        code: "conflict",
                        message: "An active godown already has this name",
                      },
                    },
                  ],
                },
              },
              blocked: {
                value: {
                  results: [
                    {
                      mutationId: exampleCommand.mutationId,
                      status: "blocked",
                      error: {
                        code: "dependency_pending",
                        message: "Synchronize the parent command first.",
                      },
                    },
                  ],
                },
              },
            },
            schema: uploadBatchResponseSchema
              .extend({
                results: z.array(
                  z.union([receipt, uploadBatchResponseSchema.shape.results.element.options[1]]),
                ),
              })
              .describe(
                "Per-command results with canonical snapshots or actionable domain errors.",
              ),
          },
        },
      },
      ...failures,
    },
  });
  registry.registerPath({
    method: "get",
    path: openApiPath(apiRoutes.sync, "command"),
    tags: ["sync"],
    security: [{ bearerAuth: [] }],
    summary: "Recover a command result after an interrupted upload",
    description:
      "Requires the current business owner and the same account/device as the original upload. mutationId is the saved command UUID. receipt:null means no terminal upload receipt is recorded; retry the unchanged command. A result remains bound to the complete command and survives the offline window. Accepted appliedSeq is the server feed position covered by its effects; retire local pending effects only after publishing a download at or beyond this position.",
    request: { params: z.object({ mutationId: uuidSchema }) },
    responses: {
      200: {
        description: "receipt is null or the retained original receipt.",
        content: {
          "application/json": {
            schema: commandLookupSchema.extend({ receipt: receipt.nullable() }),
            examples: {
              found: { value: { receipt: exampleReceipt } },
              unknown: { value: { receipt: null } },
            },
          },
        },
      },
      ...failures,
    },
  });
}
