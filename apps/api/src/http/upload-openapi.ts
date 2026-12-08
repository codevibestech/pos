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
} from "@pos/contracts";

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
      "Current selected-business owner and registered device required. No tenant/actor overrides are accepted. Commands commit individually in input order. Persist the normalized formatVersion, mutationId, operation, resourceId, optional relatedId, payload and dependsOn before sending. The operation discriminator documents each existing module payload. resourceId identifies the target or client-generated create ID; business.patch, item-settings.patch and stock.transfer target the selected business UUID. relatedId is required only for item-pricing.put-party/delete-party and identifies the Party. dependsOn contains up to 512 earlier command UUIDs from this actor/device; unresolved dependencies return blocked and do not persist a terminal result. Accepted receipts contain the original operation response and appliedSeq watermark. Conflict/rejected receipts contain a code/message and no response/watermark. Retry with the same identity and exact normalized command to recover its original receipt. Local seven-day grant expiry does not delete existing commands; uploads require fresh online authorization. Receipts have no automatic expiry.",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: uploadBatchSchema
              .innerType()
              .extend({ commands: z.array(command).min(1).max(25) }),
            example: {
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
