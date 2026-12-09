import { test } from "node:test";
import assert from "node:assert/strict";
import { onlineManager } from "@tanstack/react-query";
import { createDesktopQueryClient } from "./queries.ts";

test(
  "native desktop reads and saves run when Chromium reports offline",
  { timeout: 2000 },
  async () => {
    const previous = onlineManager.isOnline();
    const client = createDesktopQueryClient();
    onlineManager.setOnline(false);
    try {
      const result = await client.fetchQuery({
        queryKey: ["local", "account", "business"],
        queryFn: async () => ({ name: "Saved offline item" }),
      });
      assert.equal(result.name, "Saved offline item");
      const mutation = client.getMutationCache().build(client, {
        mutationFn: async (name: string) => ({ name }),
      });
      assert.deepEqual(await mutation.execute("Saved locally"), { name: "Saved locally" });
      await assert.rejects(
        client.fetchQuery({
          queryKey: ["online-management"],
          retry: false,
          queryFn: async () => {
            throw new Error("Connection required");
          },
        }),
        /Connection required/,
      );
    } finally {
      client.clear();
      onlineManager.setOnline(previous);
    }
  },
);
