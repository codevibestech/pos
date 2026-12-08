import assert from "node:assert/strict";
import { test } from "node:test";
import { commandReceiptSchema, localCommandSchema } from "@pos/contracts";
import { uploadWorkspaceCommands } from "./workspace-upload.ts";

const id = "01900000-0000-7000-8000-000000000001";
const otherId = "01900000-0000-7000-8000-000000000002";
const command = localCommandSchema.parse({
  mutationId: id,
  operation: "stock.adjust",
  resourceId: otherId,
  payload: {
    mutationId: id,
    itemId: otherId,
    godownId: "main",
    qtyMilli: 1000,
    date: "2026-12-07",
  },
});
const receipt = commandReceiptSchema.parse({
  command,
  userId: id,
  businessId: otherId,
  deviceId: id,
  status: "accepted",
  completedAt: "2026-12-08T00:00:00.000Z",
  appliedSeq: 1,
  response: { movements: [] },
  error: null,
});

test("a prior uncertain attempt uses result lookup before resending, and persists attempt before transport", async () => {
  const order: string[] = [];
  await uploadWorkspaceCommands({
    now: () => 1,
    store: {
      readyCommands: () => [{ command, attempts: 1, nextAttemptAt: 0 }],
      beginAttempt: () => {
        order.push("attempt");
      },
      acknowledge: (value) => {
        assert.deepEqual(value, receipt);
        order.push("receipt");
      },
    },
    api: {
      command: async () => {
        order.push("lookup");
        return { receipt };
      },
      push: async () => {
        throw new Error("Should not resend");
      },
    },
  });
  assert.deepEqual(order, ["attempt", "lookup", "receipt"]);
});
test("a mismatched result cannot acknowledge another pending command", async () => {
  const wrong = {
    ...receipt,
    command: {
      ...command,
      mutationId: otherId,
      payload: { ...command.payload, mutationId: otherId },
    },
  };
  await assert.rejects(
    uploadWorkspaceCommands({
      now: () => 1,
      store: {
        readyCommands: () => [{ command, attempts: 1, nextAttemptAt: 0 }],
        beginAttempt: () => {},
        acknowledge: () => {
          throw new Error("Should not acknowledge");
        },
      },
      api: {
        command: async () => ({ receipt: wrong }),
        push: async () => {
          throw new Error("Should not resend");
        },
      },
    }),
    /did not match/,
  );
});
